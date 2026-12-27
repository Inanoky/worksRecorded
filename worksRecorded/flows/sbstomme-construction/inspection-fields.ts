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
const problemIds = [
	"none",
	"damage",
	"quantity",
	"specification",
	"quality",
	"documents",
	"other",
] as const;

export const SB_STOMME_INSPECTION_PROBLEMS_KEY = "sbStommeInspectionProblems";
export const MAX_INSPECTION_PROBLEM_OPTIONS = 20;
export const MAX_CUSTOM_INSPECTION_PROBLEMS =
	MAX_INSPECTION_PROBLEM_OPTIONS - problemIds.length;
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
const standardTitles = new Set(
	Object.values(problems).flat().map(normalizeTitle),
);

export const inspectionProblemSettingsSchema = z
	.array(problemTitle)
	.max(MAX_CUSTOM_INSPECTION_PROBLEMS)
	.refine((titles) => {
		const normalized = titles.map(normalizeTitle);
		return (
			new Set(normalized).size === titles.length &&
			normalized.every((title) => !standardTitles.has(title))
		);
	});

export function readSbStommeInspectionProblems(config: unknown) {
	const options = (config as { otherSettings?: Record<string, unknown> } | null)
		?.otherSettings?.[SB_STOMME_INSPECTION_PROBLEMS_KEY];
	return inspectionProblemSettingsSchema.safeParse(options).data ?? [];
}

export function inspectionProblemOptions(
	language: WorkerLanguage = "lv",
	customTitles: readonly string[] = [],
) {
	const position = language === "en" ? 1 : language === "ru" ? 2 : 0;
	const [noDefects, ...defects] = problemIds.map((id) => ({
		id,
		title: problems[id][position],
	}));
	return [
		noDefects,
		...customTitles.map((title) => ({
			id: `${customProblemPrefix}${title}`,
			title,
		})),
		...defects,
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
