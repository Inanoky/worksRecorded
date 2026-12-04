import type { buildZtcScopeSummary } from "@/flows/ztc-production/lib/ztc-scope-summary";

export const ZTC_PROJECT_COMPARISON_PATH = "/dashboard/project-comparison";
export const ZTC_PROJECT_COMPARISON_VERSION = 2;

export type ZtcComparisonSummary = Pick<
	NonNullable<ReturnType<typeof buildZtcScopeSummary>>,
	| "elementM2"
	| "technicalHours"
	| "hours"
	| "money"
	| "costPerM2"
	| "laborNormTotal"
>;

export type ZtcComparisonTotals = {
	hours: number;
	comparedHours: number;
	plannedHours: number;
	pay: number;
	quantity: number;
	records: number;
	comparedRecords: number;
	quantityRecords: number;
	unpricedRecords: number;
};

export type ZtcComparisonTask = ZtcComparisonTotals & {
	key: string;
	name: string;
	unit: string;
	summary: ZtcComparisonSummary;
};

export type ZtcComparisonProject = {
	key: string;
	name: string;
	tasks: ZtcComparisonTask[];
	summary: ZtcComparisonSummary;
	additionalHours: number;
	additionalPay: number;
};

export type ZtcComparisonSite = {
	siteId: string;
	name: string;
	revision: string;
	projects: ZtcComparisonProject[];
	unassignedAdditionalHours: number;
};

export type ZtcComparisonData = {
	version: typeof ZTC_PROJECT_COMPARISON_VERSION;
	scope: string;
	sites: ZtcComparisonSite[];
	checkedAt: string;
};

export type ZtcComparisonResult =
	| {
			status: "ok";
			scope: string;
			changedSites: ZtcComparisonSite[];
			siteIds: string[];
			checkedAt: string;
	  }
	| { status: "denied" };

export function emptyZtcComparisonTotals(): ZtcComparisonTotals {
	return {
		hours: 0,
		comparedHours: 0,
		plannedHours: 0,
		pay: 0,
		quantity: 0,
		records: 0,
		comparedRecords: 0,
		quantityRecords: 0,
		unpricedRecords: 0,
	};
}

export function sumZtcComparisonTasks(tasks: ZtcComparisonTask[]) {
	return tasks.reduce((total, task) => {
		for (const key of Object.keys(total) as (keyof ZtcComparisonTotals)[])
			total[key] += task[key];
		return total;
	}, emptyZtcComparisonTotals());
}

export function getZtcComparisonMetrics(total: ZtcComparisonTotals) {
	return {
		variance:
			total.plannedHours > 0
				? ((total.comparedHours - total.plannedHours) / total.plannedHours) *
					100
				: null,
		difference:
			total.comparedRecords > 0
				? total.comparedHours - total.plannedHours
				: null,
		coverage:
			total.hours > 0 ? (total.comparedHours / total.hours) * 100 : null,
		payPerUnit:
			total.quantity > 0 &&
			total.unpricedRecords === 0 &&
			total.quantityRecords === total.records
				? total.pay / total.quantity
				: null,
	};
}

export function mergeZtcComparisonResult(
	base: ZtcComparisonData | null,
	result: Exclude<ZtcComparisonResult, { status: "denied" }>,
): ZtcComparisonData {
	const sites = new Map(
		base?.scope === result.scope
			? base.sites.map((site) => [site.siteId, site])
			: [],
	);
	for (const site of result.changedSites) sites.set(site.siteId, site);
	return {
		version: ZTC_PROJECT_COMPARISON_VERSION,
		scope: result.scope,
		checkedAt: result.checkedAt,
		sites: result.siteIds.map((id) => {
			const site = sites.get(id);
			if (!site)
				throw new Error("Nepilnīgs projektu salīdzinājuma atjauninājums.");
			return site;
		}),
	};
}
