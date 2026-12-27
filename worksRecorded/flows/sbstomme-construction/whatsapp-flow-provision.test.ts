import { generateKeyPairSync } from "node:crypto";
import {
	decryptMetaFlowRequest,
	encryptMetaFlowResponse,
	hasValidMetaSignature,
} from "@/lib/utils/whatsapp-helpers/meta/flow-crypto";
import { buildDarbinieksFlow } from "./darbinieks-flow";
import {
	provisionSbStommeWhatsAppFlow,
	SBSTOMME_WHATSAPP_FLOW_NAME,
	senderKeyId,
} from "./whatsapp-flow-provision";
import workReport from "./work-report.lv.json";

const configuration = {
	wabaId: "123456789",
	phoneNumberId: "234567890",
	accessToken: "test-meta-token",
};

function response(data: unknown, status = 200): Response {
	return { ok: status < 300, status, json: async () => data } as Response;
}

const fetchMeta = jest.fn(
	async (_url: URL, _request: RequestInit): Promise<Response> => {
		throw new Error("Unexpected Meta request");
	},
);

beforeEach(() => fetchMeta.mockReset());

it("marks mandatory Darbinieks fields as required only when they apply", () => {
	const { screens } = buildDarbinieksFlow();
	const form = (id: string) =>
		screens
			.find((screen) => screen.id === id)
			?.layout.children.find((component) => component.type === "Form");
	expect(form("WORK_REPORT")).toMatchObject({
		children: expect.arrayContaining([
			expect.objectContaining({ name: "start_time", required: true }),
			expect.objectContaining({ name: "end_time", required: true }),
			expect.objectContaining({ name: "comments", required: false }),
		]),
	});
	expect(form("DEVIATION_FORM")).toMatchObject({
		children: expect.arrayContaining([
			...["description", "proposed_fix", "cost_kind"].map((name) =>
				expect.objectContaining({ name, required: true }),
			),
			expect.objectContaining({
				name: "amount",
				required: "`${form.cost_kind} == 'amount'`",
			}),
		]),
	});
	expect(form("INSPECTION_FORM")).toMatchObject({
		children: expect.arrayContaining([
			...["supplier", "inspection_date", "inspection_outcome"].map((name) =>
				expect.objectContaining({ name, required: true }),
			),
			expect.objectContaining({
				name: "problems",
				required: "`${form.inspection_outcome} == 'defects'`",
			}),
			expect.objectContaining({
				name: "photos",
				visible: "`${form.inspection_outcome} == 'none'`",
				"min-uploaded-photos": 0,
			}),
		]),
	});
	expect(form("INSPECTION_DEFECT_PHOTOS")).toMatchObject({
		children: expect.arrayContaining([
			expect.objectContaining({
				name: "photos",
				"min-uploaded-photos": 1,
			}),
		]),
	});
	expect(form("TOOL_PHOTO")).toMatchObject({
		children: [
			expect.objectContaining({
				type: "PhotoPicker",
				name: "instrument_photo",
				"max-uploaded-photos": 1,
			}),
			expect.objectContaining({
				"on-click-action": expect.objectContaining({
					name: "navigate",
					next: { type: "screen", name: "TOOL_ADD" },
					payload: { state: "${data.state}", message: expect.any(String) },
				}),
			}),
		],
	});
	expect(form("TOOL_ADD")).toMatchObject({
		children: expect.arrayContaining([
			expect.objectContaining({
				type: "PhotoPicker",
				name: "photos",
				"max-uploaded-photos": 1,
			}),
			expect.objectContaining({
				"on-click-action": {
					name: "data_exchange",
					payload: {
						choice: "read-label",
						state: "${data.state}",
						photos: "${form.photos}",
					},
				},
			}),
		]),
	});
	expect(form("TOOL_REGISTER")).toMatchObject({
		children: expect.arrayContaining([
			expect.objectContaining({ name: "serial", required: true }),
			expect.objectContaining({
				"on-click-action": expect.objectContaining({
					payload: expect.objectContaining({
						choice: "register",
						instrument_photo: "${screen.TOOL_PHOTO.form.instrument_photo}",
					}),
				}),
			}),
			expect.objectContaining({ name: "destination", required: true }),
		]),
	});
});

it("checks the configured account and reports a missing flow without creating one", async () => {
	fetchMeta
		.mockResolvedValueOnce(
			response({ data: [{ id: configuration.phoneNumberId }] }),
		)
		.mockResolvedValueOnce(response({ data: [] }));

	await expect(
		provisionSbStommeWhatsAppFlow(configuration, fetchMeta),
	).resolves.toMatchObject({ action: "missing", flow: null });
	expect(
		fetchMeta.mock.calls.map(([url, request]) => [
			url.pathname,
			request.method,
		]),
	).toEqual([
		[`/v25.0/${configuration.wabaId}/phone_numbers`, "GET"],
		[`/v25.0/${configuration.wabaId}/flows`, "GET"],
	]);
});

it("requires the configured sender to belong to the requested WhatsApp business account", async () => {
	fetchMeta.mockResolvedValueOnce(response({ data: [{ id: "345678901" }] }));

	await expect(
		provisionSbStommeWhatsAppFlow(
			{ ...configuration, createDraft: true },
			fetchMeta,
		),
	).rejects.toThrow("does not belong");
	expect(fetchMeta).toHaveBeenCalledTimes(1);
});

it("creates the SB Stomme form as a draft and reads back its status", async () => {
	const flow = {
		id: "456789012",
		name: SBSTOMME_WHATSAPP_FLOW_NAME,
		status: "DRAFT",
		validation_errors: [],
	};
	const endpointUri = "https://preview.example/api/webhook/meta/flow/sbstomme";
	fetchMeta
		.mockResolvedValueOnce(
			response({ data: [{ id: configuration.phoneNumberId }] }),
		)
		.mockResolvedValueOnce(response({ data: [] }))
		.mockResolvedValueOnce(response({ id: flow.id }))
		.mockResolvedValueOnce(response(flow));

	await expect(
		provisionSbStommeWhatsAppFlow(
			{ ...configuration, endpointUri, createDraft: true },
			fetchMeta,
		),
	).resolves.toMatchObject({ action: "created", flow });

	const [[checkUrl], , [createUrl, createRequest], [detailUrl, detailRequest]] =
		fetchMeta.mock.calls;
	expect(checkUrl.origin).toBe("https://graph.facebook.com");
	expect(createUrl.pathname).toBe(`/v25.0/${configuration.wabaId}/flows`);
	expect(createRequest.method).toBe("POST");
	expect(JSON.parse(String(createRequest.body))).toEqual({
		name: SBSTOMME_WHATSAPP_FLOW_NAME,
		categories: ["OTHER"],
		flow_json: JSON.stringify(workReport),
		publish: false,
		endpoint_uri: endpointUri,
	});
	expect(detailUrl.pathname).toBe(`/v25.0/${flow.id}`);
	expect(detailRequest.method).toBe("GET");
});

it("creates Darbinieks separately and never connects or publishes it on creation", async () => {
	const draft = {
		id: "987654321",
		name: "SB Stomme Darbinieks 6",
		status: "DRAFT",
	};
	const options = { ...configuration, darbinieks: true, createDraft: true };
	fetchMeta
		.mockResolvedValueOnce(
			response({ data: [{ id: configuration.phoneNumberId }] }),
		)
		.mockResolvedValueOnce(
			response({
				data: [
					{ id: "42", name: SBSTOMME_WHATSAPP_FLOW_NAME, status: "DRAFT" },
				],
			}),
		)
		.mockResolvedValueOnce(response({ id: draft.id }))
		.mockResolvedValueOnce(response(draft));
	await expect(
		provisionSbStommeWhatsAppFlow(options, fetchMeta),
	).resolves.toMatchObject({ action: "created", flow: draft });
	const body = JSON.parse(String(fetchMeta.mock.calls[2][1].body));
	expect(body).toMatchObject({ name: draft.name, publish: false });
	expect(body).not.toHaveProperty("endpoint_uri");
	expect(JSON.parse(body.flow_json).screens[0].id).toBe("DARBINIEKS");
	await expect(
		provisionSbStommeWhatsAppFlow(
			{
				...options,
				endpointUri:
					"https://preview.example/api/webhook/meta/flow/sbstomme/darbinieks",
			},
			fetchMeta,
		),
	).rejects.toThrow("separately");
	await expect(
		provisionSbStommeWhatsAppFlow(
			{
				...options,
				inspection: true,
			},
			fetchMeta,
		),
	).rejects.toThrow("Choose one");
	expect(fetchMeta).toHaveBeenCalledTimes(4);
});

it("returns the exact existing flow from a later page without modifying it", async () => {
	const flow = {
		id: "456789012",
		name: SBSTOMME_WHATSAPP_FLOW_NAME,
		status: "PUBLISHED",
		validation_errors: [],
	};
	fetchMeta
		.mockResolvedValueOnce(
			response({ data: [{ id: configuration.phoneNumberId }] }),
		)
		.mockResolvedValueOnce(
			response({
				data: [{ id: "567890123", name: "Another flow", status: "DRAFT" }],
				paging: {
					next: "https://graph.facebook.com/next",
					cursors: { after: "next-page" },
				},
			}),
		)
		.mockResolvedValueOnce(response({ data: [flow] }))
		.mockResolvedValueOnce(response(flow));

	await expect(
		provisionSbStommeWhatsAppFlow(
			{ ...configuration, createDraft: true },
			fetchMeta,
		),
	).resolves.toMatchObject({ action: "existing", flow });
	expect(fetchMeta.mock.calls[2][0].searchParams.get("after")).toBe(
		"next-page",
	);
	expect(
		fetchMeta.mock.calls.every(([, request]) => request.method === "GET"),
	).toBe(true);
});

it("rejects an endpoint path for a different flow before contacting Meta", async () => {
	await expect(
		provisionSbStommeWhatsAppFlow(
			{
				...configuration,
				createDraft: true,
				endpointUri: "https://preview.example/api/webhook/meta/flow",
			},
			fetchMeta,
		),
	).rejects.toThrow("sbstomme");
	expect(fetchMeta).not.toHaveBeenCalled();
});

describe("connecting a draft endpoint", () => {
	const draft = {
		id: "456789012",
		name: SBSTOMME_WHATSAPP_FLOW_NAME,
		status: "DRAFT",
	};
	const endpointUri = "https://preview.example/api/webhook/meta/flow/sbstomme";
	const appSecret = "test-app-secret";
	const options = {
		...configuration,
		endpointUri,
		connectDraft: { id: draft.id, appSecret },
	};
	const { publicKey, privateKey } = generateKeyPairSync("rsa", {
		modulusLength: 2048,
		publicKeyEncoding: { type: "spki", format: "pem" },
		privateKeyEncoding: { type: "pkcs8", format: "pem" },
	});

	function metaDraft(flow: typeof draft & { endpoint_uri?: string } = draft) {
		fetchMeta
			.mockResolvedValueOnce(
				response({ data: [{ id: configuration.phoneNumberId }] }),
			)
			.mockResolvedValueOnce(response({ data: [flow] }))
			.mockResolvedValueOnce(response(flow));
	}
	const encryption = {
		data: [
			{
				business_public_key: publicKey,
				business_public_key_signature_status: "VALID",
			},
		],
	};

	it.each(["matching", "mismatched"])(
		"checks the deployed Darbinieks sender key before connecting (%s)",
		async (state) => {
			const target = { ...draft, name: "SB Stomme Darbinieks 6" };
			const uri =
				"https://www.worksrecorded.com/api/webhook/meta/flow/sbstomme/darbinieks";
			metaDraft(target);
			fetchMeta
				.mockResolvedValueOnce(response(encryption))
				.mockResolvedValueOnce(
					response({
						status: "active",
						flowId: target.id,
						senderKey: state === "matching" ? senderKeyId(publicKey) : "wrong",
					}),
				)
				.mockResolvedValueOnce(response({ success: true }))
				.mockResolvedValueOnce(response({ ...target, endpoint_uri: uri }));
			const result = provisionSbStommeWhatsAppFlow(
				{
					...configuration,
					darbinieks: true,
					endpointUri: uri,
					connectDraft: { id: target.id, appSecret: "" },
				},
				fetchMeta,
			);
			if (state === "matching")
				await expect(result).resolves.toMatchObject({ action: "connected" });
			else {
				await expect(result).rejects.toThrow("sender key");
				expect(
					fetchMeta.mock.calls.every(([, req]) => req.method === "GET"),
				).toBe(true);
			}
			expect(fetchMeta.mock.calls[4][1].headers).toBeUndefined();
		},
	);

	it("connects only after the endpoint returns a valid signed and encrypted ping response", async () => {
		metaDraft();
		fetchMeta
			.mockResolvedValueOnce(response(encryption))
			.mockImplementationOnce(async (url, request) => {
				expect(url.href).toBe(endpointUri);
				expect(request.method).toBe("POST");
				const headers = request.headers as Record<string, string>;
				const body = Buffer.from(String(request.body));
				expect(headers.Authorization).toBeUndefined();
				expect(
					hasValidMetaSignature(
						body,
						headers["x-hub-signature-256"] ?? null,
						appSecret,
					),
				).toBe(true);
				const ping = decryptMetaFlowRequest(
					JSON.parse(body.toString()),
					privateKey,
					"",
				);
				expect(ping.decryptedBody).toMatchObject({ action: "ping" });
				const encrypted = encryptMetaFlowResponse(
					{ data: { status: "active" } },
					ping.aesKeyBuffer,
					ping.initialVectorBuffer,
				);
				return {
					ok: true,
					status: 200,
					text: async () => encrypted,
				} as Response;
			})
			.mockResolvedValueOnce(response({ success: true }))
			.mockResolvedValueOnce(response({ ...draft, endpoint_uri: endpointUri }));

		await expect(
			provisionSbStommeWhatsAppFlow(options, fetchMeta),
		).resolves.toMatchObject({
			action: "connected",
			flow: { ...draft, endpoint_uri: endpointUri },
		});
		const [updateUrl, update] = fetchMeta.mock.calls[5];
		expect(updateUrl.href).toBe(`https://graph.facebook.com/v25.0/${draft.id}`);
		expect(update.method).toBe("POST");
		expect(update.body).toBeInstanceOf(FormData);
		expect(Object.fromEntries((update.body as FormData).entries())).toEqual({
			endpoint_uri: endpointUri,
		});
	});

	it("keeps Meta unchanged when the public endpoint is unavailable", async () => {
		metaDraft();
		fetchMeta
			.mockResolvedValueOnce(response(encryption))
			.mockResolvedValueOnce(response({}, 404));

		await expect(
			provisionSbStommeWhatsAppFlow(options, fetchMeta),
		).rejects.toThrow("HTTP 404");
		expect(
			fetchMeta.mock.calls.filter(
				([url, request]) =>
					url.hostname === "graph.facebook.com" && request.method === "POST",
			),
		).toHaveLength(0);
	});

	it("cannot connect an endpoint to a non-draft or a different flow ID", async () => {
		metaDraft({ ...draft, status: "PUBLISHED" });
		await expect(
			provisionSbStommeWhatsAppFlow(options, fetchMeta),
		).rejects.toThrow("DRAFT");
		expect(
			fetchMeta.mock.calls.every(([, request]) => request.method === "GET"),
		).toBe(true);
		fetchMeta.mockReset();
		metaDraft();
		await expect(
			provisionSbStommeWhatsAppFlow(
				{ ...options, connectDraft: { id: "567890123", appSecret } },
				fetchMeta,
			),
		).rejects.toThrow("DRAFT");
		expect(
			fetchMeta.mock.calls.every(([, request]) => request.method === "GET"),
		).toBe(true);
	});

	it("does not change Meta when the endpoint responds with unencrypted content", async () => {
		metaDraft();
		fetchMeta
			.mockResolvedValueOnce(response(encryption))
			.mockResolvedValueOnce({
				status: 200,
				text: async () => '{"data":{"status":"active"}}',
			} as Response);

		await expect(
			provisionSbStommeWhatsAppFlow(options, fetchMeta),
		).rejects.toThrow("valid encrypted ping response");
		expect(fetchMeta).toHaveBeenCalledTimes(5);
	});

	it("leaves a different endpoint on the draft unchanged", async () => {
		metaDraft({
			...draft,
			endpoint_uri: "https://another.example/api/webhook/meta/flow/sbstomme",
		});

		await expect(
			provisionSbStommeWhatsAppFlow(options, fetchMeta),
		).rejects.toThrow("already has a different endpoint");
		expect(fetchMeta).toHaveBeenCalledTimes(3);
	});
});
