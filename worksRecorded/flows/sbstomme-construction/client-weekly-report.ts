import { z } from "zod";
import { inspectionWeek } from "./inspection-fields";

export const clientReportSections = [
	"deviations",
	"additionalWorks",
	"delays",
	"defects",
	"nonconformities",
] as const;
export type ClientReportSection = (typeof clientReportSections)[number];
export type ClientReportLanguage = "en" | "sv";

export class ClientWeeklyError extends Error {
	constructor(
		public readonly status: number,
		message: string,
	) {
		super(message);
		this.name = "ClientWeeklyError";
	}
}

export function clientWeek(value?: string) {
	const { start, end } = inspectionWeek(value);
	const date = (offset: number) =>
		new Date(start.getTime() + offset * 86_400_000).toISOString().slice(0, 10);
	return {
		start: date(0),
		through: date(6),
		end: end.toISOString().slice(0, 10),
		days: Array.from({ length: 7 }, (_, index) => date(index)),
	};
}
export type ClientWeek = ReturnType<typeof clientWeek>;

const privateTerms = [
	/(?<![\p{L}\p{N}])(?:sek|eur|usd|gbp|nok|dkk|pln|rub|uah|kronor|euro|kosten)(?![\p{L}\p{N}])/iu,
	/(?<![\p{L}\p{N}])(?:costs?|pricing|prices?|budgets?|wages?|salar(?:y|ies)|financ(?:e|es|ial)|payments?|invoices?|hours?|hrs?|hourly|man[- ]?hours?|person[- ]?hours?)(?![\p{L}\p{N}])/iu,
	/(?<![\p{L}\p{N}])(?:izmaks\p{L}*|cen(?:a|as|u|ām)|budžet\p{L}*|stund\p{L}*|normstund\p{L}*|finans\p{L}*|rēķin\p{L}*)(?![\p{L}\p{N}])/iu,
	/(?<![\p{L}\p{N}])(?:kostnad\p{L}*|kostar|faktur\p{L}*|timpris\p{L}*|timkostnad\p{L}*|timm(?:e|ar|en|arna)|arbetstimm\p{L}*|lön\p{L}*|pris(?:et|er)?)(?![\p{L}\p{N}])/iu,
	/(?<![\p{L}\p{N}])(?:час(?:а|ов|ами|ах)?|человеко[- ]час\p{L}*|затрат\p{L}*|расход\p{L}*|стоимост\p{L}*|цен(?:а|ы|у|е)|бюджет\p{L}*|зарплат\p{L}*|финанс\p{L}*|рубл\p{L}*|доллар\p{L}*|евро)(?![\p{L}\p{N}])/iu,
];

export function containsInternalReportText(text: string) {
	return (
		privateTerms.some((pattern) => pattern.test(text)) ||
		/[€$£¥₽₴]|\d[\d.,]*\s*(?:h|hr|hrs|tim|kr|ч|руб)(?![\p{L}\p{N}])|\d[\d.,\s]*:-/iu.test(
			text,
		)
	);
}

export function publicClientText(value: string | null | undefined) {
	return (value ?? "")
		.split(/\r?\n|;|(?<=[.!?])\s+/u)
		.map((part) => part.trim())
		.filter((part) => part && !containsInternalReportText(part))
		.join(" ");
}

const text = z
	.string()
	.trim()
	.max(6000)
	.refine(
		(value) => !containsInternalReportText(value),
		"Klienta atskaitē nedrīkst iekļaut stundas vai finanšu informāciju.",
	);
export const clientWeeklyContentSchema = z
	.object({
		days: z.array(text).length(7),
		deviations: text,
		additionalWorks: text,
		delays: text,
		defects: text,
		nonconformities: text,
	})
	.strict();
export type ClientWeeklyContent = z.infer<typeof clientWeeklyContentSchema>;

export function emptyClientWeeklyContent(): ClientWeeklyContent {
	return {
		days: Array.from({ length: 7 }, () => ""),
		deviations: "",
		additionalWorks: "",
		delays: "",
		defects: "",
		nonconformities: "",
	};
}

const weekDate = z.string().date();
export const clientReportLanguageSchema = z.enum(["en", "sv"]);
const photoKeys = z
	.array(z.string().min(1).max(128))
	.max(2)
	.refine(
		(keys) => new Set(keys).size === keys.length,
		"Izvēlieties atšķirīgus foto.",
	);
export const clientWeeklyTranslationSchema = z
	.object({
		content: clientWeeklyContentSchema,
		sourceFingerprint: z.string().regex(/^[a-f0-9]{64}$/),
	})
	.strict();
export type ClientWeeklyTranslation = z.infer<
	typeof clientWeeklyTranslationSchema
>;
export const clientWeeklySaveSchema = z
	.object({
		week: weekDate,
		revision: z.number().int().nonnegative(),
		english: clientWeeklyContentSchema,
		swedish: clientWeeklyTranslationSchema.nullable(),
		photoKeys,
	})
	.strict();
export const clientWeeklyTranslateSchema = z
	.object({
		week: weekDate,
		language: clientReportLanguageSchema,
		content: clientWeeklyContentSchema,
	})
	.strict();
export const clientWeeklyPdfSchema = z
	.object({
		week: weekDate,
		language: clientReportLanguageSchema,
		content: clientWeeklyContentSchema,
		photoKeys,
	})
	.strict();

export type ClientReportPhoto = {
	key: string;
	url: string;
	date: string;
	label: string;
};
export type ClientWeeklyDraft = {
	revision: number;
	english: ClientWeeklyContent;
	swedish: ClientWeeklyTranslation | null;
	photoKeys: string[];
};
export type ClientWeeklyEditorData = {
	projectName: string;
	week: ClientWeek;
	draft: ClientWeeklyDraft;
	generated: ClientWeeklyContent;
	photos: ClientReportPhoto[];
	canSave: boolean;
};
