import {
	normalizeVisualWork,
	readVisualLayerSettings,
	resolveVisualWorkLayer,
} from "../visual/layer-settings";
import { visualLayers, workLayer } from "../visual/model";
import { getForma2CostShares } from "./forma2-analytics";
import type { Forma2ClientCosts } from "./forma2-client-costs";
import type { Forma2DrawingQuantity } from "./forma2-drawing-quantities";
import {
	getForma2DiaryQuantity,
	normalizeForma2QuantityUnit,
} from "./forma2-quantities";
import { readDefaultConstructionRecordedCost } from "./site-diary-productivity-settings";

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
	incompleteRecords: LimeniComparisonRecord[];
};

export type LimeniComparisonRecord = {
	id: string;
	date: string | null;
	work: string;
	position: string | null;
	location: string;
	missingArea: boolean;
	missingCost: boolean;
};

export type LimeniProjectComparisonData = {
	projects: {
		id: string;
		name: string;
		source: "forma2" | "journal";
		works: Partial<Record<LimeniComparisonGroup, WorkTotals>>;
	}[];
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

function emptyWorkTotals(): WorkTotals {
	return {
		area: 0,
		laborCents: 0,
		materialCents: 0,
		machineCents: 0,
		pricedRecords: 0,
		missingArea: 0,
		missingCost: 0,
		incompleteRecords: [],
	};
}

function trackIncompleteRecord(
	total: WorkTotals,
	record: LimeniComparisonRecord,
) {
	if (record.missingArea) total.missingArea++;
	if (record.missingCost) total.missingCost++;
	if (record.missingArea || record.missingCost)
		total.incompleteRecords.push(record);
}

const journalWorkKeywords: Record<LimeniComparisonGroup, RegExp> = {
	sand: /\bsmilt|\bsand\b/,
	xps: /\bxps\b|\bekstrud\p{L}* putu(?:plasta|polistirol)/u,
	estrich: /\bestr(?:ich|ick|ih|ik)|\bbeton|\bklona/,
	film: /\b(?:pl[eē]v|hidroizol|tvaika (?:izolāc|barjer))|\bpe\s*5\s*\/\s*300\b/,
	thermowhite:
		/\b(?:thermo\s*white|themrowhite|thermo\s*\d|wd\s*\d|(?:putupolistirola|putoplisterola)\s+gran)/,
	pepi: /\bpepi\b|\btrafo\b/,
};

function journalWorkGroups(text: string): LimeniComparisonGroup[] {
	const normalized = normalizeVisualWork(text);
	const matches = limeniComparisonGroupIds.filter((group) =>
		journalWorkKeywords[group].test(normalized),
	);
	if (
		matches.length === 2 &&
		matches.includes("pepi") &&
		matches.includes("film") &&
		/\b(?:pepi(?:\s+trafo)?|trafo)\s+(?:7\s+putu\s+polietilēna\s+)?pl[eē]v/.test(
			normalized,
		)
	)
		return ["pepi"];
	return matches;
}

function journalComparisonGroup(work: string, note: string) {
	const namedGroups = journalWorkGroups(work);
	if (namedGroups.length === 1) return namedGroups[0];
	if (namedGroups.length > 1) return null;
	const notedGroups = journalWorkGroups(note);
	return notedGroups.length === 1 ? notedGroups[0] : null;
}

function isJournalFloorWork(note: string, unit: string, area: number | null) {
	const summary = normalizeVisualWork(note).split(/[.!?\n]/, 1)[0];
	if (/^pieslīpēšana pirms /.test(summary)) return false;
	return (
		area !== null ||
		(unit !== "gab" && !/(?:^|[^\p{L}])(?:sliekšņ|slieksn|šaht)/u.test(summary))
	);
}

type LimeniJournalComparisonRow = {
	id: string;
	Date: Date | null;
	Works: string | null;
	Location: string | null;
	Units: string | null;
	Amounts: number | null;
	Comments_Custom_1: string | null;
	Comments: string | null;
	evalMetadata: unknown;
};

export function summarizeLimeniJournalComparison(
	rows: readonly LimeniJournalComparisonRow[],
	measured: ReadonlyMap<string, Forma2DrawingQuantity>,
	config: Record<string, unknown>,
) {
	const works: LimeniProjectComparisonData["projects"][number]["works"] = {};
	for (const row of rows) {
		const work = row.Works?.trim() ?? "";
		const group = journalComparisonGroup(work, row.Comments ?? "");
		if (!group) continue;

		const unit = normalizeForma2QuantityUnit(row.Units ?? "");
		const area =
			measured.get(row.id)?.quantity ??
			(unit === "m2" ? getForma2DiaryQuantity(row, config) : null);
		const cost = readDefaultConstructionRecordedCost(config, row) ?? null;
		const validArea =
			area !== null && Number.isFinite(area) && area > 0 ? area : null;
		if (!isJournalFloorWork(row.Comments ?? "", unit, validArea)) continue;
		works[group] ??= emptyWorkTotals();
		const total = works[group];
		if (validArea !== null && cost !== null) {
			total.area += validArea;
			total.laborCents += Math.round(cost * 100);
			total.pricedRecords++;
		}
		trackIncompleteRecord(total, {
			id: row.id,
			date: row.Date?.toISOString() ?? null,
			work: work || limeniComparisonGroups[group].label,
			position: null,
			location: row.Location?.trim() ?? "",
			missingArea: validArea === null,
			missingCost: cost === null,
		});
	}
	return { works };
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
	for (const source of data.sources) {
		const allocation = allocations.get(`${source.type}:${source.id}`);
		const shares = getForma2CostShares(source, allocation, positions);
		for (const share of shares) {
			const cents =
				share.actualCost == null ? null : Math.round(share.actualCost * 100);
			const group = groups.get(share.positionId);
			if (!group) continue;
			works[group] ??= emptyWorkTotals();
			const total = works[group];
			if (cents !== null) {
				total.pricedRecords++;
				if (source.type === "work") total.laborCents += cents;
				else if (allocation?.costKind === "mechanism")
					total.machineCents += cents;
				else total.materialCents += cents;
			}
			const requiresArea =
				source.type === "work" &&
				normalizeForma2QuantityUnit(source.unit) === "m2";
			const area = measured.get(source.id)?.quantity;
			const position = positions.get(share.positionId);
			const hasMeasuredArea =
				requiresArea &&
				position &&
				normalizeForma2QuantityUnit(position.unit) === "m2" &&
				area != null &&
				Number.isFinite(area) &&
				area > 0;
			if (hasMeasuredArea) total.area += area;
			trackIncompleteRecord(total, {
				id: `${source.type}:${source.id}:${share.positionId}`,
				date: source.date,
				work: source.type === "work" && position ? position.name : source.label,
				position: position?.code || null,
				location: source.secondaryLabel,
				missingArea: requiresArea && !hasMeasuredArea,
				missingCost: cents === null,
			});
		}
	}
	return { works };
}
