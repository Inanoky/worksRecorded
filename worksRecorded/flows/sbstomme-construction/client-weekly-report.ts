import { z } from "zod";
import { inspectionWeek } from "./inspection-fields";
import { reportProjectFilenameSegment } from "./report-filename";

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

export function clientIsoWeek(week: ClientWeek) {
	const thursday = new Date(`${week.start}T00:00:00.000Z`);
	thursday.setUTCDate(thursday.getUTCDate() + 3);
	const year = thursday.getUTCFullYear();
	const first = new Date(thursday);
	first.setUTCMonth(0, 1);
	const number =
		Math.floor((thursday.getTime() - first.getTime()) / (7 * 86_400_000)) + 1;
	return {
		year,
		number,
		identifier: `${year}-W${String(number).padStart(2, "0")}`,
	};
}

export function clientWeeklyReportFilename(
	projectName: string,
	week: ClientWeek,
	language: ClientReportLanguage,
) {
	const project =
		reportProjectFilenameSegment(publicClientText(projectName)) ||
		(language === "sv" ? "projekt" : "project");
	const title = language === "sv" ? "veckorapport" : "weekly-site-report";
	return `${project}-${title}-${clientIsoWeek(week).identifier}-${week.start}_${week.through}-${language}.pdf`;
}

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

export function clientReportReferences(text: string) {
	return (
		text.match(/(?<![\p{L}\p{N}])(?:WR|N|PK|PD)-\d+(?![\p{L}\p{N}])/gu) ?? []
	).sort();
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
export type ClientWeeklyPhotoSource = {
	kind:
		| "work"
		| "additionalWork"
		| "delay"
		| "deviation"
		| "inspection"
		| "site";
	date: string;
	reference: string;
	reportReference?: string;
	positionCode?: string;
	label: string;
};
export type ClientWeeklyPhoto = ClientReportPhoto & {
	sources: ClientWeeklyPhotoSource[];
};

const photoSourceLabels = {
	lv: {
		work: "Darbs",
		additionalWork: "Papildu darbs",
		delay: "Kavējums",
		deviation: "Neatbilstība",
		inspection: "Pieņemšanas kontrole",
		site: "Objekta foto",
		record: "Ieraksts",
	},
	en: {
		work: "Work",
		additionalWork: "Additional work",
		delay: "Delay",
		deviation: "Deviation",
		inspection: "Acceptance inspection",
		site: "Site photo",
		record: "Record",
	},
	sv: {
		work: "Arbete",
		additionalWork: "ÄTA-arbete",
		delay: "Försening",
		deviation: "Avvikelse",
		inspection: "Mottagningskontroll",
		site: "Situationsbild",
		record: "Post",
	},
} as const;

export function clientWeeklyPhotoTag(
	source: ClientWeeklyPhotoSource,
	language: ClientReportLanguage | "lv",
) {
	const labels = photoSourceLabels[language];
	const reference = publicClientText(source.reference);
	const reportReference = publicClientText(source.reportReference) || reference;
	return [
		labels[source.kind],
		publicClientText(source.positionCode),
		reportReference,
		reportReference !== reference && reference
			? `${labels.record} ${reference}`
			: "",
		source.kind === "site" ? publicClientText(source.label) : "",
	]
		.filter(Boolean)
		.join(" · ");
}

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
	photos: ClientWeeklyPhoto[];
	canSave: boolean;
};
