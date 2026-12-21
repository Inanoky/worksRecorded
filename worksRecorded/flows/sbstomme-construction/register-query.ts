import { inspectionWeek } from "./inspection-fields";

export const registerPageSize = 25;

export const deviationFilters = [
	{ key: "all", label: "Visas" },
	{ key: "open", label: "Atvērtas" },
	{ key: "resolved", label: "Atrisinātas" },
] as const;

export const inspectionFilters = [
	{ key: "all", label: "Visas" },
	{ key: "pending", label: "Gaida apstiprinājumu" },
	{ key: "approved", label: "Apstiprinātas" },
] as const;

export type RegisterSearch = {
	status?: unknown;
	page?: unknown;
	week?: unknown;
};

function requestedPage(value: unknown) {
	const text = typeof value === "number" ? String(value) : value;
	return typeof text === "string" && /^\d{1,5}$/.test(text)
		? Math.max(1, Number(text))
		: 1;
}

export function deviationQuery(query: RegisterSearch) {
	return {
		status:
			deviationFilters.find(({ key }) => key === query.status)?.key ?? "all",
		page: requestedPage(query.page),
	};
}

export function inspectionQuery(query: RegisterSearch) {
	return {
		status:
			inspectionFilters.find(({ key }) => key === query.status)?.key ?? "all",
		week: inspectionWeek(query.week).start.toISOString().slice(0, 10),
		page: requestedPage(query.page),
	};
}
