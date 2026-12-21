import {
	constants,
	createCipheriv,
	createDecipheriv,
	createHash,
	createHmac,
	createPublicKey,
	publicEncrypt,
	randomBytes,
} from "node:crypto";
import { z } from "zod";
import { buildDarbinieksFlow, darbinieksFlowName } from "./darbinieks-flow";
import deviationReport from "./deviation-report.json";
import inspectionFlow from "./inspection-flow.json";
import workReport from "./work-report.lv.json";

export const SBSTOMME_WHATSAPP_FLOW_NAME =
	"SB Stomme Construction Work Report LV";

const graphId = z.string().regex(/^\d+$/);
const itemId = z.object({ id: graphId });
const flowSummary = itemId.extend({ name: z.string(), status: z.string() });
const flowDetails = flowSummary.extend({
	json_version: z.string().nullish(),
	data_api_version: z.string().nullish(),
	endpoint_uri: z.string().nullish(),
	validation_errors: z.array(z.unknown()).default([]),
});
const phoneEncryption = z.object({
	data: z.array(
		z.object({
			business_public_key: z.string(),
			business_public_key_signature_status: z.string(),
		}),
	),
});
const activePing = z.object({
	data: z.object({ status: z.literal("active") }),
});

type ProvisionOptions = {
	darbinieks?: boolean;
	deviation?: boolean;
	inspection?: boolean;
	wabaId: string;
	phoneNumberId: string;
	accessToken: string;
	graphVersion?: string;
	createDraft?: boolean;
	endpointUri?: string;
	connectDraft?: { id: string; appSecret: string };
};

type GraphFetch = (url: URL, init: RequestInit) => Promise<Response>;

function checkedEndpoint(value: string | undefined, path: string) {
	if (!value) return undefined;
	const url = new URL(value);
	if (
		url.protocol !== "https:" ||
		url.pathname !== path ||
		url.username ||
		url.password ||
		url.search ||
		url.hash
	) {
		throw new Error(`Use an HTTPS endpoint at ${path}.`);
	}
	return url.href;
}

function graphClient(
	accessToken: string,
	version: string,
	fetchMeta: GraphFetch,
) {
	async function request(
		path: string,
		query: Record<string, string>,
		body?: object,
	): Promise<unknown> {
		const url = new URL(`https://graph.facebook.com/${version}/${path}`);
		url.search = new URLSearchParams(query).toString();
		const multipart = body instanceof FormData;
		const response = await fetchMeta(url, {
			method: body ? "POST" : "GET",
			headers: {
				Authorization: `Bearer ${accessToken}`,
				...(body && !multipart ? { "Content-Type": "application/json" } : {}),
			},
			body: multipart ? body : JSON.stringify(body),
			redirect: "error",
			signal: AbortSignal.timeout(15000),
		});
		const result = await response.json().catch(() => null);
		if (!response.ok) {
			const { error } =
				z
					.object({
						error: z
							.object({
								message: z.string().optional(),
								error_user_msg: z.string().optional(),
								code: z.number().optional(),
							})
							.optional(),
					})
					.safeParse(result).data ?? {};
			const detail = (error?.error_user_msg ?? error?.message ?? "")
				.replaceAll(accessToken, "[redacted]")
				.slice(0, 500);
			throw new Error(
				`Meta rejected ${path} (${response.status}${error?.code ? `, code ${error.code}` : ""})${detail ? ` ${detail}` : ""}`,
			);
		}
		return result;
	}

	async function list<T>(path: string, fields: string, record: z.ZodType<T>) {
		const page = z.object({
			data: z.array(record),
			paging: z
				.object({
					next: z.string().optional(),
					cursors: z.object({ after: z.string().optional() }).optional(),
				})
				.optional(),
		});
		const items: T[] = [];
		const seen = new Set<string>();
		let after: string | undefined;
		do {
			const { data, paging } = page.parse(
				await request(path, {
					fields,
					limit: "100",
					...(after ? { after } : {}),
				}),
			);
			items.push(...data);
			after = paging?.next ? paging.cursors?.after : undefined;
			if (paging?.next && (!after || seen.has(after)))
				throw new Error(`Meta returned an invalid cursor for ${path}.`);
			if (after) seen.add(after);
		} while (after);
		return items;
	}

	return { request, list };
}

export function senderKeyId(publicKey: string) {
	return createHash("sha256")
		.update(createPublicKey(publicKey).export({ type: "spki", format: "der" }))
		.digest("hex");
}

export async function checkEncryptedPing(
	endpointUri: string,
	publicKey: string,
	appSecret: string,
	fetchEndpoint: GraphFetch,
) {
	const aesKey = randomBytes(16);
	const iv = randomBytes(16);
	const cipher = createCipheriv("aes-128-gcm", aesKey, iv);
	const encryptedData = Buffer.concat([
		cipher.update(
			JSON.stringify({ version: workReport.data_api_version, action: "ping" }),
			"utf8",
		),
		cipher.final(),
		cipher.getAuthTag(),
	]);
	const body = JSON.stringify({
		encrypted_aes_key: publicEncrypt(
			{
				key: publicKey,
				padding: constants.RSA_PKCS1_OAEP_PADDING,
				oaepHash: "sha256",
			},
			aesKey,
		).toString("base64"),
		encrypted_flow_data: encryptedData.toString("base64"),
		initial_vector: iv.toString("base64"),
	});
	const signature = createHmac("sha256", appSecret).update(body).digest("hex");
	const response = await fetchEndpoint(new URL(endpointUri), {
		method: "POST",
		headers: {
			"Content-Type": "application/json",
			"x-hub-signature-256": `sha256=${signature}`,
		},
		body,
		redirect: "error",
		signal: AbortSignal.timeout(10000),
	});
	if (response.status !== 200) {
		throw new Error(
			`The SB Stomme endpoint returned HTTP ${response.status} for its encrypted ping.`,
		);
	}
	try {
		const encrypted = Buffer.from(await response.text(), "base64");
		const decipher = createDecipheriv(
			"aes-128-gcm",
			aesKey,
			iv.map((byte) => byte ^ 0xff),
			{ authTagLength: 16 },
		);
		decipher.setAuthTag(encrypted.subarray(-16));
		const reply = Buffer.concat([
			decipher.update(encrypted.subarray(0, -16)),
			decipher.final(),
		]);
		activePing.parse(JSON.parse(reply.toString("utf8")));
	} catch {
		throw new Error(
			"The SB Stomme endpoint did not return a valid encrypted ping response.",
		);
	}
}

export async function provisionSbStommeWhatsAppFlow(
	options: ProvisionOptions,
	fetchMeta: GraphFetch = fetch,
) {
	const wabaId = graphId.parse(options.wabaId);
	const phoneNumberId = graphId.parse(options.phoneNumberId);
	if (
		[options.deviation, options.inspection, options.darbinieks].filter(Boolean)
			.length > 1
	)
		throw new Error("Choose one SB Stomme form.");
	if (options.darbinieks && options.endpointUri && !options.connectDraft)
		throw new Error(
			"Connect the Darbinieks draft separately after verifying the endpoint.",
		);
	const name = options.darbinieks
		? darbinieksFlowName
		: options.inspection
			? "SB Stomme Acceptance Inspection"
			: options.deviation
				? "SB Stomme Deviation Report"
				: SBSTOMME_WHATSAPP_FLOW_NAME;
	const flowJson = options.darbinieks
		? buildDarbinieksFlow()
		: options.inspection
			? inspectionFlow
			: options.deviation
				? deviationReport
				: workReport;
	const endpointUri = checkedEndpoint(
		options.endpointUri,
		`/api/webhook/meta/flow/sbstomme${options.darbinieks ? "/darbinieks" : options.inspection ? "/inspection" : options.deviation ? "/deviation" : ""}`,
	);
	const draft = options.connectDraft;
	const deployedPing =
		options.darbinieks &&
		endpointUri ===
			"https://www.worksrecorded.com/api/webhook/meta/flow/sbstomme/darbinieks" &&
		!draft?.appSecret.trim();
	if (
		draft &&
		(options.createDraft ||
			!endpointUri ||
			(!draft.appSecret.trim() && !deployedPing))
	) {
		throw new Error(
			"Connecting a draft requires its ID, an HTTPS endpoint and META_APP_SECRET. Omit --create-draft.",
		);
	}
	if (draft) graphId.parse(draft.id);
	const version = z
		.string()
		.regex(/^v\d+\.\d+$/)
		.parse(options.graphVersion ?? "v25.0");
	const accessToken = z.string().trim().min(1).parse(options.accessToken);
	const graph = graphClient(accessToken, version, fetchMeta);
	async function readFlow(id: string) {
		const flow = flowDetails.parse(
			await graph.request(id, {
				fields:
					"id,name,status,json_version,data_api_version,endpoint_uri,validation_errors",
			}),
		);
		if (flow.id !== id || flow.name !== name) {
			throw new Error(`Meta returned unexpected details for flow ${id}.`);
		}
		return flow;
	}

	const phones = await graph.list(`${wabaId}/phone_numbers`, "id", itemId);
	if (!phones.some(({ id }) => id === phoneNumberId)) {
		throw new Error(
			"The configured sender does not belong to this WhatsApp Business Account.",
		);
	}

	const flows = await graph.list(
		`${wabaId}/flows`,
		"id,name,status",
		flowSummary,
	);
	const matches = flows.filter((flow) => flow.name === name);
	if (matches.length > 1)
		throw new Error("More than one Meta flow has the SB Stomme name.");
	const existing = matches[0];
	if (draft && endpointUri) {
		if (existing?.id !== draft.id || existing.status !== "DRAFT") {
			throw new Error(
				"The requested ID must match the SB Stomme flow in DRAFT status.",
			);
		}
		const flow = await readFlow(draft.id);
		if (flow.status !== "DRAFT" || flow.validation_errors.length > 0) {
			throw new Error(
				"The SB Stomme flow must be in DRAFT status with no validation errors.",
			);
		}
		if (flow.endpoint_uri && flow.endpoint_uri !== endpointUri) {
			throw new Error("The SB Stomme draft already has a different endpoint.");
		}
		const { data: keys } = phoneEncryption.parse(
			await graph.request(`${phoneNumberId}/whatsapp_business_encryption`, {}),
		);
		const key = keys.find(
			({ business_public_key_signature_status }) =>
				business_public_key_signature_status === "VALID",
		);
		if (!key)
			throw new Error("The Meta sender needs a valid public encryption key.");
		if (deployedPing) {
			const health = await fetchMeta(new URL(endpointUri), {
				method: "GET",
				cache: "no-store",
				redirect: "error",
				signal: AbortSignal.timeout(15000),
			});
			const ready = z.object({
				status: z.literal("active"),
				flowId: z.literal(draft.id),
				senderKey: z.literal(senderKeyId(key.business_public_key)),
			});
			if (
				health.status !== 200 ||
				!ready.safeParse(await health.json()).success
			)
				throw new Error(
					"The deployed Darbinieks ping did not confirm the requested draft and sender key.",
				);
		} else {
			await checkEncryptedPing(
				endpointUri,
				key.business_public_key,
				draft.appSecret.trim(),
				fetchMeta,
			);
		}
		if (flow.endpoint_uri === endpointUri)
			return { action: "existing" as const, flow };
		const metadata = new FormData();
		metadata.set("endpoint_uri", endpointUri);
		z.object({ success: z.literal(true) }).parse(
			await graph.request(draft.id, {}, metadata),
		);
		const connected = await readFlow(draft.id);
		if (
			connected.status !== "DRAFT" ||
			connected.endpoint_uri !== endpointUri
		) {
			throw new Error(
				"Meta did not confirm the requested endpoint on the SB Stomme draft.",
			);
		}
		return { action: "connected" as const, flow: connected };
	}
	if (!existing && !options.createDraft)
		return { action: "missing" as const, flow: null };

	const { id } =
		existing ??
		itemId.parse(
			await graph.request(
				`${wabaId}/flows`,
				{},
				{
					name,
					categories: ["OTHER"],
					flow_json: JSON.stringify(flowJson),
					publish: false,
					...(endpointUri ? { endpoint_uri: endpointUri } : {}),
				},
			),
		);
	const flow = await readFlow(id);
	if (!existing && flow.status !== "DRAFT") {
		throw new Error(`Meta returned unexpected details for flow ${id}.`);
	}
	return {
		action: existing ? ("existing" as const) : ("created" as const),
		flow,
	};
}
