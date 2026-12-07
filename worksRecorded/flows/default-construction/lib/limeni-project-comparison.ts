import {
	normalizeVisualWork,
	readVisualLayerSettings,
	resolveVisualWorkLayer,
} from "../visual/layer-settings";
import { visualLayers, workLayer } from "../visual/model";
import { getForma2CostShares } from "./forma2-analytics";
import type { Forma2ClientCosts } from "./forma2-client-costs";
import type { Forma2DrawingQuantity } from "./forma2-drawing-quantities";
import { normalizeForma2QuantityUnit } from "./forma2-quantities";

export const limeniComparisonGroups = {
	sand: visualLayers.sand,
	xps: visualLayers.xps,
	estrich: visualLayers.estrich,
	film: visualLayers.film,
	thermowhite: visualLayers.thermowhite,
	pepi: { label: "PEPI Trafo", color: "#15803d" },
};

export type LimeniComparisonGroup = keyof typeof limeniComparisonGroups;
export const limeniComparisonGroupIds = Object.keys(
	limeniComparisonGroups,
) as LimeniComparisonGroup[];

type WorkTotals = {
	area: number;
	laborCents: number;
	materialCents: number;
	machineCents: number;
	pricedRecords: number;
	missingArea: number;
	missingCost: number;
};

export type LimeniProjectComparisonData = {
	projects: {
		id: string;
		name: string;
		works: Partial<Record<LimeniComparisonGroup, WorkTotals>>;
		unassignedCostCents: number;
	}[];
	projectsWithoutEstimate: number;
};

function comparisonGroup(name: string) {
	const normalized = normalizeVisualWork(name);
	if (/\bpepi\b|\btrafo\b/.test(normalized)) return "pepi";
	if (
		/\bpe\s*5\s*\/\s*300\b|tvaika (izolāc|barjer)|plēve,? atbilstoši thermo/.test(
			normalized,
		)
	)
		return "film";
	if (/wd\s*\d|themrowhite/.test(normalized)) return "thermowhite";
	const layer = workLayer(name);
	return layer === "other" &&
		/ekstrud\p{L}* putu(?:plasta|polistirol)/u.test(normalized)
		? "xps"
		: layer;
}

function isComparisonGroup(layer: string): layer is LimeniComparisonGroup {
	return Object.hasOwn(limeniComparisonGroups, layer);
}

export function limeniWorkCostPerSquareMetre(work: WorkTotals | undefined) {
	return work && work.area > 0 && work.pricedRecords > 0
		? (work.laborCents + work.materialCents + work.machineCents) /
				100 /
				work.area
		: null;
}

export function summarizeLimeniProjectComparison(
	data: Forma2ClientCosts,
	measured: ReadonlyMap<string, Forma2DrawingQuantity>,
	config: Record<string, unknown>,
) {
	const settings = readVisualLayerSettings(config);
	const categories = [
		...settings.categories,
		{ id: "pepi", ...limeniComparisonGroups.pepi },
	];
	const positions = new Map(
		data.positions.map((position) => [position.id, position]),
	);
	const groups = new Map(
		data.positions.map((position) => {
			const layer = resolveVisualWorkLayer(
				position.name,
				{ ...settings, categories },
				{
					[normalizeVisualWork(position.name)]: position.id,
				},
				comparisonGroup(position.name),
			);
			const group = isComparisonGroup(layer)
				? layer
				: comparisonGroup(
						categories.find(({ id }) => id === layer)?.label ?? "",
					);
			return [position.id, isComparisonGroup(group) ? group : null] as const;
		}),
	);
	for (const position of data.positions) {
		if (groups.get(position.id)) continue;
		const visited = new Set([position.id]);
		let parentId = position.parentId;
		while (parentId && !visited.has(parentId)) {
			const group = groups.get(parentId);
			if (group) {
				groups.set(position.id, group);
				break;
			}
			visited.add(parentId);
			parentId = positions.get(parentId)?.parentId ?? null;
		}
	}
	const allocations = new Map(
		data.allocations.map((allocation) => [
			`${allocation.sourceType}:${allocation.sourceId}`,
			allocation,
		]),
	);
	const works: Partial<Record<LimeniComparisonGroup, WorkTotals>> = {};
	let unassignedCostCents = 0;
	for (const source of data.sources) {
		const allocation = allocations.get(`${source.type}:${source.id}`);
		const shares = getForma2CostShares(source, allocation, positions);
		let assignedCents = 0;
		for (const share of shares) {
			const cents =
				share.actualCost == null ? null : Math.round(share.actualCost * 100);
			assignedCents += cents ?? 0;
			const group = groups.get(share.positionId);
			if (!group) continue;
			works[group] ??= {
				area: 0,
				laborCents: 0,
				materialCents: 0,
				machineCents: 0,
				pricedRecords: 0,
				missingArea: 0,
				missingCost: 0,
			};
			const total = works[group];
			if (cents === null) total.missingCost++;
			else {
				total.pricedRecords++;
				if (source.type === "work") total.laborCents += cents;
				else if (allocation?.costKind === "mechanism")
					total.machineCents += cents;
				else total.materialCents += cents;
			}
			if (
				source.type !== "work" ||
				normalizeForma2QuantityUnit(source.unit) !== "m2"
			)
				continue;
			const area = measured.get(source.id)?.quantity;
			const position = positions.get(share.positionId);
			if (
				position &&
				normalizeForma2QuantityUnit(position.unit) === "m2" &&
				area != null &&
				Number.isFinite(area) &&
				area > 0
			)
				total.area += area;
			else total.missingArea++;
		}
		if (source.actualCost !== null)
			unassignedCostCents +=
				Math.round(source.actualCost * 100) - assignedCents;
	}
	return { works, unassignedCostCents };
}
