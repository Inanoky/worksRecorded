import { formatInTimeZone } from "date-fns-tz";
import { z } from "zod";
import type { WorkerLanguage } from "./whatsapp-language";

export const inspectionTimeZone = "Europe/Stockholm";
const problems = {
	none: ["Bez defektiem", "No defects", "Без дефектов"],
	damage: ["Bojājumi", "Damage", "Повреждения"],
	quantity: ["Trūkst vienību", "Quantity mismatch", "Недостача"],
	specification: [
		"Specifikācijas neatbilstība",
		"Specification mismatch",
		"Несоответствие спецификации",
	],
	quality: ["Kvalitātes neatbilstība", "Quality issue", "Проблема качества"],
	documents: ["Trūkst dokumentu", "Missing documents", "Нет документов"],
	other: ["Cits defekts", "Other defect", "Другой дефект"],
} as const;
const initialDefectIds = [
	"damage",
	"quantity",
	"specification",
	"quality",
	"documents",
	"other",
] as const;
const problemIds = ["none", ...initialDefectIds] as const;

const legacyInspectionProblemsKey = "sbStommeInspectionProblems";
export const SB_STOMME_DARBINIEKS_INSPECTION_PROBLEMS_KEY =
	"sbStommeDarbinieksInspectionProblems";
export const MAX_INSPECTION_PROBLEM_OPTIONS = 20;
export const MAX_PROJECT_INSPECTION_PROBLEMS =
	MAX_INSPECTION_PROBLEM_OPTIONS - 1;
export const MAX_INSPECTION_PROBLEM_TITLE_LENGTH = 30;
const customProblemPrefix = "custom:";
const problemTitle = z
	.string()
	.trim()
	.min(1)
	.max(MAX_INSPECTION_PROBLEM_TITLE_LENGTH)
	.regex(/^[^\p{Cc}\p{Cs}\p{Zl}\p{Zp}]+$/u)
	.transform((title) => title.normalize("NFC"));
const normalizeTitle = (title: string) => title.toLocaleLowerCase("lv");
const noDefectsTitles = problems.none.map(normalizeTitle);

export const inspectionProblemSettingsSchema = z
	.array(problemTitle)
	.min(1)
	.max(MAX_PROJECT_INSPECTION_PROBLEMS)
	.refine((titles) => {
		const normalized = titles.map(normalizeTitle);
		return (
			new Set(normalized).size === titles.length &&
			normalized.every((title) => !noDefectsTitles.includes(title))
		);
	});

const previousProjectProblems = z.object({
	version: z.literal(2),
	titles: inspectionProblemSettingsSchema,
});
const legacyProblemAdditions = z
	.array(problemTitle)
	.max(MAX_PROJECT_INSPECTION_PROBLEMS - initialDefectIds.length);

function inspectionSettings(config: unknown) {
	return (config as { otherSettings?: Record<string, unknown> } | null)
		?.otherSettings;
}

export function readSbStommeInspectionProblems(config: unknown) {
	const settings = inspectionSettings(config);
	const saved = inspectionProblemSettingsSchema.safeParse(
		settings?.[SB_STOMME_DARBINIEKS_INSPECTION_PROBLEMS_KEY],
	);
	if (saved.success) return saved.data;
	const legacy = settings?.[legacyInspectionProblemsKey];
	const previous = previousProjectProblems.safeParse(legacy);
	if (previous.success) return previous.data.titles;
	const additions = legacyProblemAdditions.safeParse(legacy).data ?? [];
	return [
		...new Set([
			...additions,
			...initialDefectIds.map((id) => problems[id][0]),
		]),
	];
}

function localizedProblemOption(
	id: (typeof problemIds)[number],
	language: WorkerLanguage,
) {
	const position = language === "en" ? 1 : language === "ru" ? 2 : 0;
	return { id, title: problems[id][position] };
}

function customProblemOption(title: string) {
	return { id: `${customProblemPrefix}${title}`, title };
}

export function inspectionNoDefectsOption(language: WorkerLanguage) {
	return localizedProblemOption("none", language);
}

export function darbinieksInspectionProblemOptions(
	config: unknown,
	language: WorkerLanguage,
) {
	const choices = readSbStommeInspectionProblems(config).map((title) => {
		const id = initialDefectIds.find((id) => problems[id][0] === title);
		return id
			? localizedProblemOption(id, language)
			: customProblemOption(title);
	});
	return [inspectionNoDefectsOption(language), ...choices];
}

export function standaloneInspectionProblemOptions(
	config: unknown,
	language: WorkerLanguage,
) {
	const legacy = inspectionSettings(config)?.[legacyInspectionProblemsKey];
	const additions = legacyProblemAdditions.safeParse(legacy).data ?? [];
	return inspectionProblemOptions(language, additions);
}

export function inspectionProblemOptions(
	language: WorkerLanguage = "lv",
	customTitles: readonly string[] = [],
) {
	return [
		inspectionNoDefectsOption(language),
		...customTitles.map(customProblemOption),
		...initialDefectIds.map((id) => localizedProblemOption(id, language)),
	];
}

function isCustomProblem(id: string) {
	if (!id.startsWith(customProblemPrefix)) return false;
	const title = id.slice(customProblemPrefix.length);
	return problemTitle.safeParse(title).data === title;
}

export function inspectionReviewProblemOptions(
	selected: readonly string[],
	language: WorkerLanguage = "lv",
) {
	return inspectionProblemOptions(
		language,
		selected
			.filter(isCustomProblem)
			.map((id) => id.slice(customProblemPrefix.length)),
	);
}

export function inspectionProblemNames(
	selected: readonly string[],
	language: WorkerLanguage = "lv",
) {
	return inspectionReviewProblemOptions(selected, language)
		.filter(({ id }) =>
			selected.length ? selected.includes(id) : id === "none",
		)
		.map(({ title }) => title)
		.join(", ");
}

export function inspectionToday() {
	return formatInTimeZone(new Date(), inspectionTimeZone, "yyyy-MM-dd");
}

const dateString = z
	.string()
	.regex(/^\d{4}-\d{2}-\d{2}$/)
	.refine((value) => {
		const date = new Date(`${value}T00:00:00.000Z`);
		return (
			Number.isFinite(date.getTime()) &&
			date.toISOString().slice(0, 10) === value
		);
	});

export function inspectionFields(allowedOptions?: readonly { id: string }[]) {
	const ids = allowedOptions && new Set(allowedOptions.map(({ id }) => id));
	const allowedProblem = (id: string) =>
		ids?.has(id) ??
		(problemIds.some((key) => key === id) || isCustomProblem(id));
	return z
		.object({
			supplier: z.string().trim().min(1).max(100),
			inspection_date: dateString.refine((value) => value <= inspectionToday()),
			problems: z
				.array(z.string().refine(allowedProblem))
				.min(1)
				.max(MAX_INSPECTION_PROBLEM_OPTIONS)
				.refine((items) => !items.includes("none") || items.length === 1),
			description: z.string().trim().max(1000).nullish(),
		})
		.transform(({ inspection_date, problems, description, supplier }) => ({
			supplier,
			inspectionDate: new Date(`${inspection_date}T00:00:00.000Z`),
			problems: [...new Set(problems.filter((item) => item !== "none"))],
			description: description ?? "",
		}));
}

export function inspectionWeek(value: unknown) {
	const parsed = dateString.safeParse(value);
	const start = new Date(
		`${parsed.success ? parsed.data : inspectionToday()}T00:00:00.000Z`,
	);
	start.setUTCDate(start.getUTCDate() - ((start.getUTCDay() + 6) % 7));
	const end = new Date(start);
	end.setUTCDate(end.getUTCDate() + 7);
	return { start, end };
}

export function inspectionNumber(number: number) {
	return `PK-${String(number).padStart(4, "0")}`;
}

export function parseInspectionNumber(value: string) {
	const match = /^PK-(\d{1,10})$/i.exec(value.trim());
	const number = Number(match?.[1]);
	return Number.isInteger(number) && number > 0 && number <= 2_147_483_647
		? number
		: null;
}
