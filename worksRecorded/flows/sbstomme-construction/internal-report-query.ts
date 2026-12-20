import { z } from "zod";

export const internalReportSheets = [
	{
		id: "timesheet",
		name: "Mēneša tabele",
		description: "Katra darbinieka stundas pa kalendārajām dienām.",
	},
	{
		id: "project",
		name: "Projekta stundas un budžets",
		description: "Stundu budžets un izpilde pa mēnešiem.",
	},
	{
		id: "workers",
		name: "Darbinieku efektivitāte",
		description: "Faktiskās stundas, norma un atšķirība stundās un procentos.",
	},
	{
		id: "daily",
		name: "Darbi pa dienām",
		description: "Darbinieku paveiktais apjoms un stundas katram darbam.",
	},
	{
		id: "records",
		name: "Darbu dati",
		description:
			"Detalizētie žurnāla ieraksti, apjomi un apstiprinājumu statusi.",
	},
] as const;

const sheetSchema = z.enum([
	"timesheet",
	"project",
	"workers",
	"daily",
	"records",
]);
const periodSchema = z.discriminatedUnion("type", [
	z.object({
		type: z.literal("month"),
		month: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/),
	}),
	z.object({
		type: z.literal("range"),
		from: z.string().date(),
		through: z.string().date(),
	}),
	z.object({ type: z.literal("all") }),
]);

export const internalReportRequestSchema = z
	.object({
		period: periodSchema,
		sheets: z
			.array(sheetSchema)
			.min(1)
			.transform((sheets) => [...new Set(sheets)]),
		people: z
			.array(
				z
					.string()
					.max(200)
					.regex(/^(worker|user):[^:]+$/),
			)
			.min(1)
			.transform((people) => [...new Set(people)])
			.optional(),
	})
	.refine(
		({ period }) => period.type !== "range" || period.from <= period.through,
		{
			path: ["period"],
			message: "Perioda sākumam jābūt pirms beigu datuma.",
		},
	);

export type InternalReportRequest = z.infer<typeof internalReportRequestSchema>;
export type InternalReportPeriod = InternalReportRequest["period"];
export type InternalReportSheet = InternalReportRequest["sheets"][number];
export type ReportDateRange = { from: string | null; through: string | null };

export type ReportPerson = {
	key: string;
	name: string;
	kind: "worker" | "manager";
};

export function reportDateRange(period: InternalReportPeriod): ReportDateRange {
	if (period.type === "range")
		return { from: period.from, through: period.through };
	if (period.type === "all") return { from: null, through: null };
	const first = `${period.month}-01`;
	const last = new Date(`${first}T00:00:00.000Z`);
	last.setUTCMonth(last.getUTCMonth() + 1, 0);
	return { from: first, through: last.toISOString().slice(0, 10) };
}

export function reportIncludesDate(date: string, period: ReportDateRange) {
	return (
		(!period.from || date >= period.from) &&
		(!period.through || date <= period.through)
	);
}

export function reportPeriodLabel(period: ReportDateRange) {
	return period.from && period.through
		? `${period.from} – ${period.through}`
		: "Viss periods";
}
