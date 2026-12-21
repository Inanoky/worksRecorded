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

export function inspectionProblemOptions(language: WorkerLanguage = "lv") {
	const position = language === "en" ? 1 : language === "ru" ? 2 : 0;
	return problemIds.map((id) => ({ id, title: problems[id][position] }));
}

export function inspectionProblemNames(
	selected: readonly string[],
	language: WorkerLanguage = "lv",
) {
	return inspectionProblemOptions(language)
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

export const inspectionFields = z
	.object({
		supplier: z.string().trim().min(1).max(100),
		inspection_date: dateString.refine((value) => value <= inspectionToday()),
		problems: z
			.array(z.enum(problemIds))
			.min(1)
			.max(problemIds.length)
			.refine((items) => !items.includes("none") || items.length === 1),
		description: z.string().trim().max(1000).nullish(),
	})
	.transform(({ inspection_date, problems, description, supplier }) => ({
		supplier,
		inspectionDate: new Date(`${inspection_date}T00:00:00.000Z`),
		problems: problems
			.filter((item) => item !== "none")
			.filter((item, index, list) => list.indexOf(item) === index),
		description: description ?? "",
	}));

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
