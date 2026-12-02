import "server-only";

import { z } from "zod";
import fixture from "../client/fixture.json";
import sample from "../client/warehouse-sample.json";
import {
	type BisRow,
	type DemoBisClient,
	DemoBisError,
	demoBisEventDate,
	demoBisLoaders,
	demoBisRowId,
	matchesDemoBisRound,
	uploadDemoBisAsset,
	withProductionDemoBisSend,
} from "./bis";
import { demoBisSelectionId } from "./production-bis";

const documents = new Set([
	sample.fileUrl,
	...fixture.snapshot.forma2.data.clientCosts.sources.flatMap((source) =>
		"invoiceUrl" in source && source.invoiceUrl ? [source.invoiceUrl] : [],
	),
]);
const receiptLink = z
	.object({ id: demoBisRowId, BISId: demoBisSelectionId })
	.strict();
export const demoWarehouseBisInput = z.discriminatedUnion("operation", [
	z
		.object({
			operation: z.literal("send"),
			id: demoBisRowId,
			categoryId: demoBisSelectionId,
			eventDate: demoBisEventDate,
			quantity: z.number().finite().positive(),
			name: z.string().trim().min(1).max(200),
			document: z
				.string()
				.refine((value) => documents.has(value))
				.optional(),
		})
		.strict(),
	z
		.object({
			operation: z.literal("sync"),
			links: z.array(receiptLink).max(20),
		})
		.strict(),
]);

type WarehouseOperation = z.infer<typeof demoWarehouseBisInput>;
const marker = (id: string) => `[Ozolu:${id}] `;

function configurationsPath(client: DemoBisClient) {
	const path = `${client.logbook}construction_materials`;
	return client.round
		? `${path}?filter[case_construction_round_id_eq]=${client.round}`
		: path;
}

function validConfiguration(row: BisRow, round: DemoBisClient["round"]) {
	return (
		demoBisSelectionId.safeParse(String(row.id)).success &&
		(row.attributes?.case_construction_round_id == null ||
			matchesDemoBisRound(row, round))
	);
}

export async function loadDemoWarehouseBisOptions(client: DemoBisClient) {
	const [configurations, materialMeasures] = await Promise.all([
		client.list(configurationsPath(client)),
		demoBisLoaders.measurements(client),
	]);
	const units = new Map(materialMeasures.map((unit) => [unit.id, unit.name]));
	const materialConfigurations = configurations
		.flatMap((row) => {
			const name = String(
				row.attributes?.material_kind ?? row.attributes?.name ?? "",
			).trim();
			if (!name || !validConfiguration(row, client.round)) return [];
			const measurement =
				row.attributes?.measurement == null
					? null
					: String(row.attributes.measurement);
			return [
				{
					id: String(row.id),
					material_kind: name,
					measurement,
					measurement_unit:
						row.attributes?.measurement_unit ??
						units.get(measurement ?? "") ??
						null,
					source: "bis" as const,
				},
			];
		})
		.sort((a, b) => a.material_kind.localeCompare(b.material_kind, "lv"));
	return { materialConfigurations, materialMeasures, materialTypes: [] };
}

function receiptResult(row: BisRow | null) {
	const id = String(row?.id ?? "");
	if (!demoBisSelectionId.safeParse(id).success)
		throw new DemoBisError(
			"BIS neapstiprināja materiāla ieraksta numuru. Pārbaudiet BIS pirms atkārtošanas.",
			502,
		);
	return {
		data: {
			id,
			attributes: { status: String(row?.attributes?.status || "draft") },
		},
	};
}

async function matchesMaterialReceipt(
	client: DemoBisClient,
	row: BisRow,
	id: string,
) {
	if (
		!demoBisSelectionId.safeParse(String(row.id)).success ||
		!matchesDemoBisRound(row, client.round)
	)
		return false;
	const result = await client.request(
		`${client.logbook}received_construction_products/${row.id}/detail`,
	);
	const detail = result.data as BisRow | null;
	return String(detail?.attributes?.identification_number ?? "").startsWith(
		marker(id),
	);
}

async function sendMaterial(
	client: DemoBisClient,
	value: Extract<WarehouseOperation, { operation: "send" }>,
) {
	const endpoint = `${client.logbook}received_construction_products`;
	return withProductionDemoBisSend(
		client,
		`warehouse:${value.id}`,
		async () => {
			const recent = new URLSearchParams({
				"search[updated_at_gteq]": new Date(
					Date.now() - 7 * 86_400_000,
				).toISOString(),
			});
			const candidates = (await client.list(`${endpoint}?${recent}`)).filter(
				(row) =>
					matchesDemoBisRound(row, client.round) &&
					row.attributes?.event_date === value.eventDate,
			);
			for (let start = 0; start < candidates.length; start += 5) {
				const chunk = candidates.slice(start, start + 5);
				const matches = await Promise.all(
					chunk.map((row) => matchesMaterialReceipt(client, row, value.id)),
				);
				const found = matches.indexOf(true);
				if (found !== -1) return receiptResult(chunk[found]);
			}

			const configurations = await client.list(configurationsPath(client));
			if (
				!configurations.some(
					(row) =>
						String(row.id) === value.categoryId &&
						validConfiguration(row, client.round),
				)
			)
				throw new DemoBisError(
					"Izvēlētā materiāla konfigurācija nav pieejama piesaistītajā BIS žurnālā.",
				);
			const attachment = value.document
				? await uploadDemoBisAsset(
						client,
						value.document,
						"received_construction_product_attachments",
					)
				: null;
			const eventTime = new Intl.DateTimeFormat("lv", {
				timeZone: "Europe/Riga",
				hour: "2-digit",
				minute: "2-digit",
				hourCycle: "h23",
			}).format(new Date());
			const response = await client.request(endpoint, "POST", {
				data: {
					type: "received_construction_product",
					attributes: {
						case_construction_round_id: client.round
							? Number(client.round)
							: null,
						event_date: value.eventDate,
						event_time_from: eventTime,
					},
					relationships: {
						detail: {
							data: {
								type: "received_construction_product",
								attributes: {
									quantity: String(value.quantity),
									construction_material_id: value.categoryId,
									identification_number:
										`${marker(value.id)}${value.name}`.slice(0, 200),
									unknown_identification_number: false,
								},
							},
						},
						attachments: { data: attachment ? [attachment] : [] },
					},
				},
			});
			return receiptResult(response.data as BisRow | null);
		},
	);
}

export async function runDemoWarehouseBisOperation(
	client: DemoBisClient,
	input: WarehouseOperation,
) {
	if (input.operation === "send") return sendMaterial(client, input);
	const records = [];
	for (let start = 0; start < input.links.length; start += 5) {
		const batch = await Promise.all(
			input.links.slice(start, start + 5).map(async (link) => {
				try {
					const response = await client.request(
						`${client.logbook}received_construction_products/${link.BISId}`,
					);
					const row = response.data as BisRow | null;
					if (
						!row ||
						String(row.id) !== link.BISId ||
						!(await matchesMaterialReceipt(client, row, link.id))
					)
						throw new DemoBisError(
							"Materiāla ieraksts nepieder Ozolu noliktavai.",
							403,
						);
					return {
						...link,
						bisStatus: receiptResult(row).data.attributes.status,
					};
				} catch (error) {
					if (error instanceof DemoBisError && error.status === 404)
						return { id: link.id, BISId: null, bisStatus: null };
					throw error;
				}
			}),
		);
		records.push(...batch);
	}
	return { records };
}
