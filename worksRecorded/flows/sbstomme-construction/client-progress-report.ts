import { z } from "zod";
import { clientIsoWeek, clientWeek } from "./client-weekly-report";

export const clientProgressSelection = z.object({
	mode: z.enum(["day", "week"]),
	date: z.string().date(),
});

type ProgressSelection = z.infer<typeof clientProgressSelection>;

export function clientProgressRange({ mode, date }: ProgressSelection) {
	const period = clientWeek(date);
	const week = clientIsoWeek(period);
	return {
		mode,
		from: mode === "day" ? date : period.start,
		through: mode === "day" ? date : period.through,
		week: week.number,
		isoWeek: week.identifier,
	};
}

export function clientProgressHref(
	siteId: string,
	selection: ProgressSelection,
) {
	return `/api/sites/${encodeURIComponent(siteId)}/sbstomme/reports/client-progress?${new URLSearchParams(selection)}`;
}

export type ClientProgressRange = ReturnType<typeof clientProgressRange>;

export type ClientProgressRow = {
	plannedWork: string;
	actualWork: string;
	unit: string;
	plannedQuantity: number | null;
	actualQuantity: number | null;
	hours: number | null;
	comments: string;
	notesLv: string;
	additional: boolean;
};

export type ClientProgressReport = {
	project: {
		name: string;
		contractor: string;
		address: string;
		preparedBy: string;
	};
	range: ClientProgressRange;
	days: {
		date: string;
		weather: string;
		employed: number | null;
		rows: ClientProgressRow[];
	}[];
};
