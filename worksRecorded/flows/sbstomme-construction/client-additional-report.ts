import { z } from "zod";
import { normalizeForma2QuantityUnit } from "@/flows/default-construction/lib/forma2-quantities";
import {
	type ClientReportLanguage,
	type ClientReportPhoto,
	clientReportLanguageSchema,
	clientWeek,
	containsInternalReportText,
	publicClientText,
} from "./client-weekly-report";
import { reportDateRange } from "./internal-report-query";

export const clientAdditionalPhotoLimit = 10;

const date = z.string().date();
export const clientAdditionalPeriodSchema = z
	.object({ from: date, through: date })
	.strict()
	.refine(({ from, through }) => from <= through, {
		message: "Perioda sākumam jābūt pirms beigu datuma.",
	});

export type ClientAdditionalPeriod = z.infer<
	typeof clientAdditionalPeriodSchema
>;

export const clientAdditionalPeriodChoiceSchema = z.discriminatedUnion("type", [
	z.object({ type: z.literal("week"), date }),
	z.object({
		type: z.literal("month"),
		month: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/),
	}),
	z.object({ type: z.literal("range"), from: date, through: date }),
]);
export type ClientAdditionalPeriodChoice = z.infer<
	typeof clientAdditionalPeriodChoiceSchema
>;

export function clientAdditionalPeriod(
	choice: ClientAdditionalPeriodChoice,
): ClientAdditionalPeriod {
	if (choice.type === "week") {
		const week = clientWeek(choice.date);
		return { from: week.start, through: week.through };
	}
	if (choice.type === "month") {
		const range = reportDateRange(choice);
		return clientAdditionalPeriodSchema.parse(range);
	}
	return clientAdditionalPeriodSchema.parse({
		from: choice.from,
		through: choice.through,
	});
}

export function publicClientAdditionalUnit(value: string | null | undefined) {
	const normalized = normalizeForma2QuantityUnit(value ?? "");
	if (
		/^(?:h|hr|hrs|hour|hours|tim|mh|manh|man-hour|cilvh|stunda|stundas|ч|чч|челч)$/iu.test(
			normalized,
		)
	)
		return "h";
	if (/^(?:mins?|minutes?|minūte|minūtes)$/iu.test(normalized)) return "min";
	return publicClientText(value);
}

const publicText = (limit: number) =>
	z
		.string()
		.trim()
		.max(limit)
		.refine(
			(value) => !containsInternalReportText(value),
			"Klienta tekstā nedrīkst iekļaut iekšējo darba laiku vai finanšu informāciju.",
		);
const identity = z.string().min(1).max(200);
const entrySchema = z
	.object({
		id: identity,
		date,
		location: publicText(600),
		quantity: z.number().finite().nonnegative().nullable(),
		description: publicText(6000),
	})
	.strict();
const workSchema = z
	.object({
		id: identity,
		code: publicText(180),
		name: publicText(600).refine((value) => value.length > 0),
		unit: publicText(40).refine(
			(unit) => publicClientAdditionalUnit(unit) === unit,
		),
		entries: z.array(entrySchema).min(1),
	})
	.strict()
	.refine(
		(work) =>
			Boolean(work.unit) ||
			work.entries.every((entry) => entry.quantity === null),
	);
export const clientAdditionalWorksSchema = z
	.array(workSchema)
	.min(1)
	.refine((works) => {
		const entryIds = works.flatMap((work) =>
			work.entries.map((entry) => entry.id),
		);
		return (
			new Set(works.map((work) => work.id)).size === works.length &&
			new Set(entryIds).size === entryIds.length
		);
	}, "Ieraksti nedrīkst atkārtoties.");

export type ClientAdditionalEntry = z.infer<typeof entrySchema>;
export type ClientAdditionalWork = z.infer<typeof workSchema>;
export type ClientAdditionalPhoto = ClientReportPhoto & { entryIds: string[] };
export type ClientAdditionalSource = {
	projectName: string;
	period: ClientAdditionalPeriod;
	works: ClientAdditionalWork[];
	photos: ClientAdditionalPhoto[];
	pendingCount: number;
};

const selection = {
	period: clientAdditionalPeriodSchema,
	language: clientReportLanguageSchema,
	works: clientAdditionalWorksSchema,
};
export const clientAdditionalTranslateSchema = z.object(selection).strict();
export const clientAdditionalExportSchema = z
	.object({
		...selection,
		format: z.enum(["pdf", "xlsx"]),
		photoKeys: z
			.array(z.string().min(1).max(128))
			.max(clientAdditionalPhotoLimit)
			.refine((keys) => new Set(keys).size === keys.length),
	})
	.strict();

export type ClientAdditionalImage = {
	reference: string;
	jpeg: Uint8Array;
	width: number;
	height: number;
};
export type ClientAdditionalFile = {
	projectName: string;
	period: ClientAdditionalPeriod;
	language: ClientReportLanguage;
	works: ClientAdditionalWork[];
	photos: ClientAdditionalImage[];
};

export function totalClientAdditionalQuantity(work: ClientAdditionalWork) {
	const quantities = work.entries.flatMap(({ quantity }) =>
		quantity === null ? [] : [quantity],
	);
	return quantities.length
		? Number(
				quantities.reduce((total, quantity) => total + quantity, 0).toFixed(6),
			)
		: null;
}

export const clientAdditionalLabels = {
	en: {
		title: "Additional work report",
		project: "Project",
		period: "Reporting period",
		summary: "Summary",
		records: "Work records",
		photos: "Photos",
		code: "Reference",
		work: "Additional work",
		unit: "Unit",
		quantity: "Quantity",
		total: "Total quantity",
		unmeasured: "Records without quantity",
		date: "Date",
		location: "Location",
		description: "Description",
		continued: "continued",
		locale: "en-GB",
	},
	sv: {
		title: "ÄTA-rapport",
		project: "Projekt",
		period: "Rapportperiod",
		summary: "Sammanställning",
		records: "Arbeten",
		photos: "Bilder",
		code: "Referens",
		work: "ÄTA-arbete",
		unit: "Enhet",
		quantity: "Mängd",
		total: "Total mängd",
		unmeasured: "Poster utan mängd",
		date: "Datum",
		location: "Plats",
		description: "Beskrivning",
		continued: "forts.",
		locale: "sv-SE",
	},
} as const;
