import { formatDiaryRecordId } from "@/lib/site-diary/record-id";

export type WorkDiaryDimension = "floor" | "work" | "worker";
export type WorkDiaryStatus = "pending" | "approved" | "historical";
export type WorkDiaryLabel = { key: string; label: string };

export type WorkDiaryRecord = {
	id: string;
	number: number;
	date: string | null;
	floor: WorkDiaryLabel;
	work: WorkDiaryLabel;
	worker: WorkDiaryLabel;
	recordedWork: string;
	status: WorkDiaryStatus;
	revision: string | null;
	hours: number | null;
	quantity: number | null;
	sharedReportedQuantity?: number;
	unit: string;
	forma2Quantity: number | null;
	forma2PositionId: string | null;
	costPositionId: string | null;
	costOrder: [root: number, position: number] | null;
	actualCost: number | null;
};

export type WorkDiaryAnalysisSnapshot = {
	records: WorkDiaryRecord[];
	hasForma2: boolean;
	canManageTeam: boolean;
};

export type WorkDiaryFilters = Partial<
	Record<WorkDiaryDimension, string[]> & {
		status: WorkDiaryStatus[];
		from: string;
		through: string;
		search: string;
	}
>;

type Direction = "asc" | "desc";
export type WorkDiarySort = {
	by:
		| WorkDiaryDimension
		| "date"
		| "number"
		| "hours"
		| "quantity"
		| "cost"
		| "unassignedCost"
		| "status";
	direction: Direction;
};
export type WorkDiaryGroupSort = {
	by: "label" | "hours" | "cost" | "unassignedCost" | "count";
	direction: Direction;
};

type Quantity = { unit: string; amount: number };
export type WorkDiarySummary = {
	count: number;
	hours: number;
	missingHoursCount: number;
	actualWorkCost: number;
	unassignedCost: number;
	unassignedCount: number;
	unpricedCount: number;
	quantities: Quantity[];
	otherQuantities: Quantity[];
	excludedQuantityCount: number;
};

export type WorkDiaryGroup = WorkDiaryLabel & {
	dimension: WorkDiaryDimension;
	summary: WorkDiarySummary;
	children: WorkDiaryGroup[];
};

const collator = new Intl.Collator("lv", {
	numeric: true,
	sensitivity: "base",
});
const normalized = (value: string) =>
	value.trim().replace(/\s+/gu, " ").toLocaleLowerCase("lv");
const round = (value: number, precision: number) =>
	Number(value.toFixed(precision));

export function workDiaryLocationKey(location: string) {
	return `location:${normalized(location)}`;
}

export function filterWorkDiaryRecords(
	records: WorkDiaryRecord[],
	filters: WorkDiaryFilters,
) {
	const search = normalized(filters.search ?? "");
	const dimensions = ["floor", "work", "worker"] as const;
	const selected = dimensions.map((dimension) => ({
		dimension,
		keys: new Set(filters[dimension] ?? []),
	}));
	const statuses = new Set(filters.status ?? []);
	return records.filter(
		(record) =>
			selected.every(
				({ dimension, keys }) => !keys.size || keys.has(record[dimension].key),
			) &&
			(!statuses.size || statuses.has(record.status)) &&
			(!filters.from ||
				(record.date !== null && record.date >= filters.from)) &&
			(!filters.through ||
				(record.date !== null && record.date <= filters.through)) &&
			(!search ||
				[
					formatDiaryRecordId(record.number),
					String(record.number),
					record.date ?? "",
					record.work.label,
					record.recordedWork,
					record.floor.label,
					record.worker.label,
				].some((value) => normalized(value).includes(search))),
	);
}

export function workDiaryFilterOptions(
	records: WorkDiaryRecord[],
	dimension: WorkDiaryDimension,
) {
	return workDiaryLabelOptions(records.map((record) => record[dimension]));
}

export function workDiaryLabelOptions(labels: WorkDiaryLabel[]) {
	const values = Array.from(
		new Map(
			labels.map(({ key, label }) => [key, label]),
		).entries(),
	);
	const counts = new Map<string, number>();
	for (const [, label] of values)
		counts.set(label, (counts.get(label) ?? 0) + 1);
	return values
		.map(([value, label]) => ({
			value,
			label:
				(counts.get(label) ?? 0) > 1
					? `${label} · ${value.split(":").at(-1)?.slice(-8)}`
					: label,
		}))
		.sort(
			(a, b) =>
				collator.compare(a.label, b.label) ||
				collator.compare(a.value, b.value),
		);
}

export function workDiaryFacetCounts(
	records: WorkDiaryRecord[],
	filters: WorkDiaryFilters,
	dimension: WorkDiaryDimension | "status",
) {
	const matching = filterWorkDiaryRecords(records, {
		...filters,
		[dimension]: [],
	});
	const counts = new Map<string, number>();
	for (const record of matching) {
		const value =
			dimension === "status" ? record.status : record[dimension].key;
		counts.set(value, (counts.get(value) ?? 0) + 1);
	}
	return counts;
}

function sumQuantities(quantities: Iterable<Quantity>) {
	const byUnit = new Map<string, number>();
	for (const { unit, amount } of quantities) {
		byUnit.set(unit, (byUnit.get(unit) ?? 0) + amount);
	}
	return Array.from(byUnit, ([unit, amount]) => ({
		unit,
		amount: round(amount, 6),
	})).sort((a, b) => collator.compare(a.unit, b.unit));
}

export function summarizeWorkDiaryRecords(
	records: WorkDiaryRecord[],
): WorkDiarySummary {
	const directCosts = new Map<
		string,
		{ rootId: string; order: [number, number]; amount: number }
	>();
	const quantityByPosition = new Map<string, Quantity>();
	const otherQuantities: Quantity[] = [];
	let hours = 0;
	let missingHoursCount = 0;
	let factualCost = 0;
	let assignedCost = 0;
	let unassignedCount = 0;
	let unpricedCount = 0;
	let excludedQuantityCount = 0;

	for (const record of records) {
		if (record.hours === null) missingHoursCount += 1;
		else hours += record.hours;
		if (record.actualCost === null) unpricedCount += 1;
		const cost = record.actualCost ?? 0;
		factualCost += cost;
		if (record.costPositionId && record.forma2PositionId && record.costOrder) {
			assignedCost += cost;
			directCosts.set(record.forma2PositionId, {
				rootId: record.costPositionId,
				order: record.costOrder,
				amount: (directCosts.get(record.forma2PositionId)?.amount ?? 0) + cost,
			});
		} else {
			unassignedCount += 1;
		}
		if (record.forma2PositionId && record.forma2Quantity !== null) {
			quantityByPosition.set(record.forma2PositionId, {
				unit: record.unit,
				amount:
					(quantityByPosition.get(record.forma2PositionId)?.amount ?? 0) +
					record.forma2Quantity,
			});
		} else {
			excludedQuantityCount += 1;
			if (record.quantity !== null)
				otherQuantities.push({ unit: record.unit, amount: record.quantity });
		}
	}
	const costByRootPosition = new Map<string, number>();
	const orderedCosts = [...directCosts.values()].sort(
		(a, b) => a.order[0] - b.order[0] || a.order[1] - b.order[1],
	);
	for (const { rootId, amount } of orderedCosts)
		costByRootPosition.set(
			rootId,
			(costByRootPosition.get(rootId) ?? 0) + amount,
		);
	const actualWorkCost = Array.from(costByRootPosition.values()).reduce(
		(total, cost) => total + round(cost, 2),
		0,
	);
	return {
		count: records.length,
		hours: round(hours, 6),
		missingHoursCount,
		actualWorkCost: round(actualWorkCost, 2),
		unassignedCost: round(factualCost - assignedCost, 2),
		unassignedCount,
		unpricedCount,
		quantities: sumQuantities(
			Array.from(quantityByPosition.values(), ({ unit, amount }) => ({
				unit,
				amount: round(amount, 6),
			})),
		),
		otherQuantities: sumQuantities(otherQuantities),
		excludedQuantityCount,
	};
}

function compareValues(
	a: string | number | null,
	b: string | number | null,
	direction: Direction,
) {
	if (a === null) return b === null ? 0 : 1;
	if (b === null) return -1;
	const result =
		typeof a === "number" && typeof b === "number"
			? a - b
			: collator.compare(String(a), String(b));
	return direction === "asc" ? result : -result;
}

function sortValue(record: WorkDiaryRecord, by: WorkDiarySort["by"]) {
	switch (by) {
		case "floor":
		case "work":
		case "worker":
			return record[by].label;
		case "cost":
			return record.costPositionId ? record.actualCost : null;
		case "unassignedCost":
			return record.costPositionId ? null : record.actualCost;
		default:
			return record[by];
	}
}

export function sortWorkDiaryRecords(
	records: WorkDiaryRecord[],
	sort: WorkDiarySort,
) {
	return [...records].sort(
		(a, b) =>
			(sort.by === "quantity" && a.quantity !== null && b.quantity !== null
				? collator.compare(a.unit, b.unit)
				: 0) ||
			compareValues(
				sortValue(a, sort.by),
				sortValue(b, sort.by),
				sort.direction,
			) ||
			compareValues(a.date, b.date, "desc") ||
			b.number - a.number ||
			collator.compare(a.id, b.id),
	);
}

export function groupWorkDiaryRecords(
	records: WorkDiaryRecord[],
	dimensions: WorkDiaryDimension[],
	sort: WorkDiaryGroupSort,
): WorkDiaryGroup[] {
	const [dimension, ...rest] = dimensions;
	if (!dimension) return [];
	const buckets = new Map<
		string,
		{ label: string; records: WorkDiaryRecord[] }
	>();
	for (const record of records) {
		const { key, label } = record[dimension];
		const bucket = buckets.get(key) ?? { label, records: [] };
		bucket.records.push(record);
		buckets.set(key, bucket);
	}
	const value = (group: WorkDiaryGroup) => {
		if (sort.by === "label") return group.label;
		if (sort.by === "cost") return group.summary.actualWorkCost;
		return group.summary[sort.by];
	};
	return Array.from(buckets, ([key, bucket]) => ({
		key,
		label: bucket.label,
		dimension,
		summary: summarizeWorkDiaryRecords(bucket.records),
		children: groupWorkDiaryRecords(bucket.records, rest, sort),
	})).sort(
		(a, b) =>
			compareValues(value(a), value(b), sort.direction) ||
			collator.compare(a.label, b.label) ||
			collator.compare(a.key, b.key),
	);
}
