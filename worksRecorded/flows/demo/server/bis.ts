import { readFile } from "node:fs/promises";
import { basename, join } from "node:path";
import { z } from "zod";
import { reconcileDiaryQuantityUnit } from "@/flows/default-construction/lib/diary-quantity-units";
import { parseDefaultConstructionQuantity } from "@/flows/default-construction/lib/quantity-plan-actual";
import {
	bisNumericId,
	mapBisDiaryReferences,
	performedWorkReferences,
} from "@/lib/bis/diary-references";
import type {
	BisDiaryLink,
	BisMaterialOption,
	BisResponsiblePersonOption,
} from "@/lib/bis/diary-send-options";
import { prisma } from "@/lib/utils/db";
import {
	DEMO_BIS_PRODUCTION_ORIGIN as PRODUCTION_BIS_ORIGIN,
	DEMO_BIS_TEST_ORIGIN as TEST_BIS_ORIGIN,
} from "../bis-settings";
import fixture from "../client/fixture.json";
import { fetchDemoBis } from "./bis-transport";
import { getProductionDemoBisConnection } from "./production-bis";

const cases = "/bisp/api/portal/bis_cases";
const measures =
	"/bisp/api/portal/classifiers?filter[typ_eq]=character_measures";
const fixturePhotos = new Set(fixture.photos.map((photo) => photo.fileUrl));
const numericId = z.string().regex(/^[1-9]\d{0,14}$/);
export const demoBisEventDate = z
	.string()
	.regex(/^\d{4}-\d{2}-\d{2}$/)
	.refine((value) => {
		const parsed = new Date(value);
		return (
			Number.isFinite(+parsed) && parsed.toISOString().slice(0, 10) === value
		);
	});
export const demoBisRowId = z.string().regex(/^[a-zA-Z0-9-]{1,80}$/);
const link = z.object({ id: demoBisRowId, BISId: numericId }).strict();
const approver = z
	.object({
		memberId: numericId,
		memberType: z.string().max(80),
		level: z.number().int().nonnegative(),
	})
	.strict();
export const demoBisOperation = z.discriminatedUnion("operation", [
	z
		.object({
			operation: z.literal("send"),
			id: demoBisRowId,
			eventDate: demoBisEventDate,
			eventDateTo: demoBisEventDate.nullish(),
			description: z.string().trim().min(1).max(2000),
			employees: z.number().int().positive().max(1000),
			amount: z.number().finite().positive(),
			measurement: numericId,
			quantityUnit: z.string().max(50),
			responsiblePersonId: z.number().int().positive(),
			responsiblePersonType: z.string().min(1).max(80),
			projectDocumentIds: z.array(numericId).max(20),
			estimatePositionId: numericId.nullish(),
			materials: z
				.array(
					z
						.object({
							constructionMaterialId: numericId,
							quantity: z.number().finite().positive(),
						})
						.strict(),
				)
				.max(30),
			attachments: z
				.array(z.string().refine((path) => fixturePhotos.has(path)))
				.max(10),
		})
		.strict(),
	z
		.object({ operation: z.literal("sync"), links: z.array(link).max(20) })
		.strict(),
	z.object({ operation: z.literal("approvers"), link }).strict(),
	z
		.object({
			operation: z.literal("approve"),
			link,
			approvers: z.array(approver).min(1).max(20),
		})
		.strict(),
]);

export class DemoBisError extends Error {
	constructor(
		message: string,
		public status = 422,
	) {
		super(message);
	}
}

export type BisRow = {
	id: string;
	attributes?: Record<string, any>;
	relationships?: Record<string, any>;
};
type BisResponse = { data: unknown; links?: { next?: string } };
type BisOrigin = typeof TEST_BIS_ORIGIN | typeof PRODUCTION_BIS_ORIGIN;
type SendWork = Extract<
	z.infer<typeof demoBisOperation>,
	{ operation: "send" }
>;

function demoBisPortal(token: string, origin: BisOrigin, signal?: AbortSignal) {
	async function request(
		path: string,
		method = "GET",
		data?: unknown,
	): Promise<BisResponse> {
		const target = new URL(path, origin);
		if (
			target.origin !== origin ||
			target.username ||
			target.password ||
			!target.pathname.startsWith("/bisp/api/portal/")
		)
			throw new DemoBisError("Nederīga BIS adrese.", 502);
		const options: RequestInit = {
			method,
			headers: {
				Authorization: `Bearer ${token}`,
				Accept: "application/vnd.api+json",
				...(data instanceof FormData || data === undefined
					? {}
					: { "Content-Type": "application/vnd.api+json" }),
			},
			body:
				data instanceof FormData
					? data
					: data === undefined
						? undefined
						: JSON.stringify(data),
		};
		const timeout = AbortSignal.timeout(15_000);
		const response =
			origin === TEST_BIS_ORIGIN
				? await fetchDemoBis(target, options)
				: await fetch(target, {
						...options,
						cache: "no-store",
						redirect: "error",
						signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
					});
		if (!response.ok)
			throw new DemoBisError(
				`BIS pieprasījums neizdevās (${response.status}).`,
				response.status,
			);
		if (response.status === 204) return { data: null };
		return response.json().catch(() => {
			throw new DemoBisError(
				"BIS neatgrieza derīgu atbildi. Pirms darbības atkārtošanas pārbaudiet BIS žurnālu.",
				502,
			);
		});
	}
	async function list(path: string) {
		const rows: BisRow[] = [];
		const seen = new Set<string>();
		const first = new URL(path, origin);
		let next: URL | null = first;
		while (next) {
			if (
				next.origin !== first.origin ||
				next.pathname !== first.pathname ||
				seen.has(next.href) ||
				seen.size >= 25
			)
				throw new DemoBisError("BIS saraksta lapošana neizdevās.", 502);
			seen.add(next.href);
			const page = await request(next.href);
			if (!Array.isArray(page.data))
				throw new DemoBisError("Nederīga BIS saraksta atbilde.", 502);
			rows.push(...page.data);
			next = page.links?.next ? new URL(page.links.next, first) : null;
		}
		return rows;
	}
	return { request, list };
}

export function testBisPortal(token: string) {
	return demoBisPortal(token, TEST_BIS_ORIGIN);
}

export async function listTestHouseCases(
	transport: ReturnType<typeof testBisPortal>,
) {
	const configuredId = process.env.OZOLU_BIS_CASE_ID?.trim();
	const rows = await transport.list(
		`${cases}?filter[bis_case_name_cont]=Test%20House`,
	);
	return rows.flatMap((row) => {
		const id = String(row.id);
		const attrs = row.attributes;
		const name = String(attrs?.bis_case_name ?? "").trim();
		if (
			!numericId.safeParse(id).success ||
			name.toLowerCase() !== "test house" ||
			(configuredId && id !== configuredId)
		)
			return [];
		return [
			{
				id,
				caseNumber:
					attrs?.bis_case_number == null ? null : String(attrs.bis_case_number),
				constructionName: name,
				stageName: attrs?.stage_name == null ? null : String(attrs.stage_name),
			},
		];
	});
}

export async function listTestHouseRounds(
	transport: ReturnType<typeof testBisPortal>,
	caseId: string,
) {
	const id = numericId.parse(caseId);
	const rows = await transport.list(`${cases}/${id}/construction_rounds`);
	return rows.flatMap((row) => {
		const id = String(row.id);
		if (!numericId.safeParse(id).success) return [];
		const attrs = row.attributes;
		const name = attrs?.name == null ? null : String(attrs.name);
		const status = attrs?.status == null ? null : String(attrs.status);
		const number =
			attrs?.round_number == null ? NaN : Number(attrs.round_number);
		const roundNumber = Number.isFinite(number) ? number : null;
		const label = `${roundNumber === null ? "" : `${roundNumber}. `}${name || `Kārta ${id}`}${status ? ` (${status})` : ""}`;
		return [{ id, name, status, roundNumber, label }];
	});
}

export async function configuredDemoBis(configuration?: {
	accessToken: string;
	caseId?: string;
	roundId?: string;
}) {
	const caseId = numericId.safeParse(
		configuration ? configuration.caseId : process.env.OZOLU_BIS_CASE_ID,
	);
	const round = numericId.safeParse(
		configuration ? configuration.roundId : process.env.OZOLU_BIS_ROUND_ID,
	);
	const token = configuration
		? configuration.accessToken
		: process.env.OZOLU_BIS_ACCESS_TOKEN?.trim();
	if (!caseId.success || !round.success || !token) return null;
	const transport = testBisPortal(token);
	const available = await listTestHouseCases(transport);
	if (!available.some((item) => item.id === caseId.data))
		throw new DemoBisError("Testa BIS lieta Test House nav pieejama.", 403);
	const rounds = await listTestHouseRounds(transport, caseId.data);
	if (!rounds.some((item) => item.id === round.data))
		throw new DemoBisError("Test House būvdarbu kārta nav pieejama.", 403);
	return {
		origin: TEST_BIS_ORIGIN as BisOrigin,
		caseId: caseId.data,
		round: round.data,
		logbook: `${cases}/${caseId.data}/logbook/`,
		...transport,
	};
}

export type DemoBisClient = Omit<
	NonNullable<Awaited<ReturnType<typeof configuredDemoBis>>>,
	"round"
> & { round: string | null };
type Client = DemoBisClient;

export async function configuredProductionDemoBis(
	request: Request,
	userId: string,
	signal?: AbortSignal,
) {
	const connection = await getProductionDemoBisConnection(request, userId);
	if (!connection?.caseId) return null;
	const { accessToken, caseId, roundId } = connection;
	const [available, rounds] = await Promise.all([
		connection.listCases(),
		connection.listRounds(caseId),
	]);
	const selected = available.find((item) => item.id === caseId);
	const round = rounds.find((item) => item.id === roundId);
	if (!selected || (roundId && !round))
		throw new DemoBisError(
			"BIS lieta vai būvdarbu kārta vairs nav pieejama.",
			403,
		);
	if (!roundId && rounds.length > 0) return null;
	return {
		origin: PRODUCTION_BIS_ORIGIN as BisOrigin,
		caseId,
		round: roundId ?? null,
		logbook: `${cases}/${caseId}/logbook/`,
		destination: [
			selected.caseNumber ?? caseId,
			selected.constructionName,
			round?.label ?? "Kopējais žurnāls",
		]
			.filter(Boolean)
			.join(" · "),
		...demoBisPortal(accessToken, PRODUCTION_BIS_ORIGIN, signal),
	};
}

export function demoDiaryScope(client: Client) {
	const scope = `${client.caseId}:${client.round ?? "case"}`;
	return client.origin === PRODUCTION_BIS_ORIGIN
		? `production:${scope}`
		: scope;
}

export function matchesDemoBisRound(row: BisRow, round: Client["round"]) {
	const id = row.attributes?.case_construction_round_id;
	return (id == null ? null : String(id)) === round;
}

async function referenceOptions(client: Client) {
	const [drawings, estimates, measurements] = await Promise.all([
		client.list(`${client.logbook}project`),
		client.list(`${client.logbook}estimate_positions`),
		client.list(measures),
	]);
	return mapBisDiaryReferences(
		`ozolu:${demoDiaryScope(client)}`,
		client.round,
		drawings,
		estimates,
		measurements,
	);
}

async function peopleOptions(
	client: Client,
): Promise<BisResponsiblePersonOption[]> {
	const rows = await client.list(
		`${client.logbook}available_responsible_persons`,
	);
	return rows
		.filter(
			(row) =>
				row.attributes?.responsible_person_id &&
				row.attributes?.responsible_person_type,
		)
		.map((row) => ({
			id: String(row.id),
			personId:
				row.attributes?.person_id == null
					? null
					: Number(row.attributes.person_id),
			fullName: row.attributes?.person_full_name ?? null,
			role: row.attributes?.role ?? null,
			responsiblePersonId: Number(row.attributes?.responsible_person_id),
			responsiblePersonType: row.attributes?.responsible_person_type,
		}));
}

async function materialOptions(client: Client): Promise<BisMaterialOption[]> {
	const deliveredPath = `${client.logbook}available_received_construction_products`;
	const [delivered, used, classifiers] = await Promise.all([
		client.list(
			client.round
				? `${deliveredPath}?filter[case_construction_round_id_eq]=${client.round}`
				: deliveredPath,
		),
		client.list(`${client.logbook}available_used_materials`),
		client.list(measures),
	]);
	const unitNames = new Map(
		classifiers.map((row) => [
			String(row.attributes?.code),
			row.attributes?.name,
		]),
	);
	const usedById = new Map<string, number>();
	const byId = new Map<string, BisMaterialOption>();
	for (const row of used) {
		const attrs = row.attributes;
		const id = String(attrs?.construction_material_id ?? "");
		const quantity = Number(attrs?.quantity ?? 0);
		if (id && Number.isFinite(quantity))
			usedById.set(id, (usedById.get(id) ?? 0) + quantity);
	}
	for (let start = 0; start < delivered.length; start += 5) {
		const batch = await Promise.all(
			delivered.slice(start, start + 5).map(async (row) => {
				const attrs = row.attributes ?? {};
				const detailLink = row.relationships?.detail?.links?.related;
				const detailUrl =
					typeof detailLink === "string"
						? new URL(detailLink, client.origin)
						: null;
				const detail =
					(attrs.quantity == null || attrs.construction_material_id == null) &&
					detailUrl?.origin === client.origin &&
					detailUrl.pathname.startsWith(client.logbook) &&
					detailUrl.pathname.endsWith("/detail")
						? ((await client.request(detailUrl.href)).data as BisRow | null)
						: null;
				const materialLink =
					row.relationships?.construction_material?.links?.related;
				const id = String(
					attrs.construction_material_id ??
						detail?.attributes?.construction_material_id ??
						(typeof materialLink === "string"
							? materialLink.match(
									/\/construction_materials\/([1-9]\d*)(?:[/?#]|$)/,
								)?.[1]
							: "") ??
						"",
				);
				const quantity = Number(
					attrs.quantity ?? detail?.attributes?.quantity ?? 0,
				);
				const code = String(
					attrs.measurement_unit ??
						attrs.measurement ??
						detail?.attributes?.measurement ??
						"",
				);
				return {
					id,
					quantity,
					code,
					label: attrs.material_name ?? attrs.material_kind,
				};
			}),
		);
		for (const { id, quantity, code, label } of batch) {
			if (
				!numericId.safeParse(id).success ||
				!Number.isFinite(quantity) ||
				quantity <= 0
			)
				continue;
			const deliveredQuantity =
				(byId.get(id)?.deliveredQuantity ?? 0) + quantity;
			const usedQuantity = usedById.get(id) ?? 0;
			byId.set(id, {
				id,
				label: label ?? `Materiāls #${id}`,
				measurementUnit: unitNames.get(code) ?? (code || null),
				deliveredQuantity,
				usedQuantity,
				availableQuantity: Math.max(0, deliveredQuantity - usedQuantity),
			});
		}
	}
	return [...byId.values()]
		.filter((item) => item.availableQuantity > 0)
		.sort((a, b) => a.label.localeCompare(b.label, "lv"));
}

export const demoBisLoaders = {
	references: referenceOptions,
	materials: materialOptions,
	responsiblePeople: peopleOptions,
	measurements: async (client: Client) =>
		(await client.list(measures))
			.map((row) => ({
				id: String(row.attributes?.code ?? ""),
				name: String(row.attributes?.name ?? ""),
			}))
			.filter((row) => row.name && numericId.safeParse(row.id).success),
};
const marker = (id: string) => `[Ozolu:${id}] `;
const remoteStatus = (row: BisRow | null) =>
	String(row?.attributes?.status || "sent");

async function ownWork(client: Client, value: z.infer<typeof link>) {
	const row = (
		await client.request(`${client.logbook}performed_works/${value.BISId}`)
	).data as BisRow | null;
	if (
		!row ||
		String(row.id) !== value.BISId ||
		!String(row.attributes?.description ?? "").startsWith(marker(value.id)) ||
		!matchesDemoBisRound(row, client.round)
	)
		throw new DemoBisError("Ieraksts nepieder Ozolu žurnālam.", 403);
	return row;
}

export async function uploadDemoBisAsset(
	client: Client,
	path: string,
	attachmentPath:
		| "performed_work_attachments"
		| "received_construction_product_attachments",
) {
	const fileName = basename(path);
	const content = await readFile(
		join(process.cwd(), "public", "demo", fileName),
	);
	const form = new FormData();
	form.append(
		"upload[file]",
		new Blob([new Uint8Array(content)], {
			type: fileName.endsWith(".pdf")
				? "application/pdf"
				: fileName.endsWith(".webp")
					? "image/webp"
					: "image/jpeg",
		}),
		fileName,
	);
	form.append("upload[obj_id]", crypto.randomUUID());
	const upload = (
		await client.request(`${client.logbook}${attachmentPath}`, "POST", form)
	).data as BisRow | null;
	const uuid = upload?.attributes?.temp_uuid;
	if (typeof uuid !== "string" || !uuid)
		throw new DemoBisError("BIS neapstiprināja pielikuma augšupielādi.", 502);
	return { type: "shared_attachments", uuid };
}

async function sendWork(client: Client, value: SendWork) {
	if (value.eventDateTo && value.eventDateTo <= value.eventDate)
		throw new DemoBisError("Beigu datumam jābūt pēc sākuma datuma.");
	const [people, references, available] = await Promise.all([
		peopleOptions(client),
		value.projectDocumentIds.length || value.estimatePositionId
			? referenceOptions(client)
			: null,
		value.materials.length ? materialOptions(client) : [],
	]);
	if (
		!people.some(
			(person) =>
				person.responsiblePersonId === value.responsiblePersonId &&
				person.responsiblePersonType === value.responsiblePersonType,
		)
	)
		throw new DemoBisError(
			"Atbildīgā persona nav pieejama izvēlētajā BIS lietā.",
		);
	if (
		new Set(value.materials.map((item) => item.constructionMaterialId)).size !==
			value.materials.length ||
		value.materials.some(
			(item) =>
				item.quantity >
				(available.find(
					(material) => material.id === item.constructionMaterialId,
				)?.availableQuantity ?? 0),
		)
	)
		throw new DemoBisError("Pārbaudiet pieejamo BIS materiālu daudzumu.");
	const selected = references
		? performedWorkReferences(references, value)
		: null;
	if (selected?.measurementId && !selected.measurementUnit)
		throw new DemoBisError("BIS tāmes pozīcijai trūkst mērvienības.");
	const patch = selected?.measurementUnit
		? reconcileDiaryQuantityUnit(
				{
					Units: value.quantityUnit,
					Amounts: value.amount,
				},
				selected.measurementUnit,
			)
		: {};
	const quantity = parseDefaultConstructionQuantity(
		Object.hasOwn(patch, "Amounts") ? patch.Amounts : value.amount,
	);
	if (quantity === null || quantity <= 0)
		throw new DemoBisError("Norādiet daudzumu izvēlētajā BIS mērvienībā.");
	const attachments = [];
	for (const path of new Set(value.attachments))
		attachments.push(
			await uploadDemoBisAsset(client, path, "performed_work_attachments"),
		);
	const eventTime = new Intl.DateTimeFormat("lv", {
		timeZone: "Europe/Riga",
		hour: "2-digit",
		minute: "2-digit",
		hourCycle: "h23",
	}).format(new Date());
	const response = await client.request(
		`${client.logbook}performed_works`,
		"POST",
		{
			data: {
				type: "performed_work",
				attributes: {
					...selected?.attributes,
					event_date: value.eventDate,
					...(value.eventDateTo ? { event_date_to: value.eventDateTo } : {}),
					event_time_from: eventTime,
					case_construction_round_id: client.round
						? bisNumericId(client.round)
						: null,
					responsible_person_id: value.responsiblePersonId,
					responsible_person_type: value.responsiblePersonType,
					description: `${marker(value.id)}${value.description}`.slice(0, 200),
				},
				relationships: {
					...selected?.relationships,
					detail: {
						data: {
							type: "performed_work",
							attributes: {
								multi_day_work: Boolean(value.eventDateTo),
								employees: value.employees,
								quantity,
								measurement: bisNumericId(
									selected?.measurementId ?? value.measurement,
								),
							},
						},
					},
					logbook_used_construction_materials: {
						data: value.materials.map((item) => ({
							type: "construction_materials_join",
							attributes: {
								construction_material_id: item.constructionMaterialId,
								quantity: String(item.quantity),
							},
						})),
					},
					...(attachments.length ? { attachments: { data: attachments } } : {}),
				},
			},
		},
	);
	const row = response.data as BisRow | null;
	return sentWork(row);
}

function sentWork(row: BisRow | null) {
	const id = String(row?.id ?? "");
	if (!numericId.safeParse(id).success)
		throw new DemoBisError(
			"BIS neapstiprināja ieraksta numuru. Pirms atkārtotas sūtīšanas pārbaudiet BIS žurnālu.",
			502,
		);
	return {
		success: true,
		bisId: id,
		response: { data: { id, attributes: { status: remoteStatus(row) } } },
	};
}

export function withProductionDemoBisSend<T>(
	client: Client,
	key: string,
	send: () => Promise<T>,
) {
	return prisma.$transaction(
		async (transaction) => {
			const [lock] = await transaction.$queryRaw<{ locked: boolean }[]>`
				SELECT pg_try_advisory_xact_lock(hashtext(${`ozolu-bis:${demoDiaryScope(client)}`}), hashtext(${key})) AS locked
		`;
			if (!lock?.locked)
				throw new DemoBisError("Šis ieraksts jau tiek sūtīts uz BIS.", 409);
			return send();
		},
		{ maxWait: 2000, timeout: 45_000 },
	);
}

async function sendProductionWork(client: Client, value: SendWork) {
	return withProductionDemoBisSend(client, value.id, async () => {
		const search = new URLSearchParams({
			"search[description]": marker(value.id).trim(),
		});
		if (client.round)
			search.set("search[case_construction_round_id]", client.round);
		const registered = await client.list(
			`${client.logbook}performed_works?${search}`,
		);
		const existing = registered.find(
			(row) =>
				matchesDemoBisRound(row, client.round) &&
				String(row.attributes?.description ?? "").startsWith(marker(value.id)),
		);
		return existing ? sentWork(existing) : sendWork(client, value);
	});
}

async function approverOptions(client: Client, bisId: string) {
	return (
		await client.list(
			`${client.logbook}performed_works/${bisId}/possible_approvers`,
		)
	).map((row) => ({
		memberId: String(row.attributes?.member_id ?? row.id),
		memberType: row.attributes?.member_type ?? null,
		level: row.attributes?.level == null ? null : Number(row.attributes.level),
		name:
			row.attributes?.member_name ??
			row.attributes?.name ??
			row.attributes?.full_name ??
			row.attributes?.approver_name ??
			null,
		status: row.attributes?.status ?? null,
	}));
}

export async function runDemoBisOperation(
	client: Client,
	value: z.infer<typeof demoBisOperation>,
) {
	if (value.operation === "send")
		return client.origin === PRODUCTION_BIS_ORIGIN
			? sendProductionWork(client, value)
			: sendWork(client, value);
	if (value.operation === "sync") {
		const records: BisDiaryLink[] = [];
		for (let start = 0; start < value.links.length; start += 5) {
			const batch = await Promise.all(
				value.links.slice(start, start + 5).map(async (item) => {
					try {
						const row = await ownWork(client, item);
						return { ...item, bisStatus: remoteStatus(row) };
					} catch (error) {
						if (error instanceof DemoBisError && error.status === 404)
							return { id: item.id, BISId: null, bisStatus: null };
						throw error;
					}
				}),
			);
			records.push(...batch);
		}
		return { records };
	}
	const row = await ownWork(client, value.link);
	const approvers = await approverOptions(client, value.link.BISId);
	if (value.operation === "approvers") return approvers;
	if (
		["approved", "submitted_to_approve", "in_approval"].includes(
			remoteStatus(row),
		)
	)
		throw new DemoBisError("Ieraksts jau nodots apstiprināšanai.");
	if (
		value.approvers.some(
			(item) =>
				!approvers.some(
					(option) =>
						option.memberId === item.memberId &&
						option.memberType === item.memberType &&
						option.level === item.level,
				),
		)
	)
		throw new DemoBisError("Izvēlētais apstiprinātājs nav pieejams.");
	const response = await client.request(
		`${client.logbook}performed_works/${value.link.BISId}/submit_to_approve`,
		"PATCH",
		{
			data: {
				type: "performed_work",
				relationships: {
					approvers: {
						data: value.approvers.map((item) => ({
							type: "approver",
							attributes: {
								member_id: bisNumericId(item.memberId),
								member_type: item.memberType,
								level: item.level,
							},
						})),
					},
				},
			},
		},
	);
	const confirmed = response.data as BisRow | null;
	return {
		status: remoteStatus(confirmed ?? (await ownWork(client, value.link))),
	};
}
