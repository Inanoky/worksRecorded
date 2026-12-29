import "server-only";

import type { Prisma } from "@prisma/client";
import { formatInTimeZone, fromZonedTime } from "date-fns-tz";
import {
	DEFAULT_CONSTRUCTION_FORMA2_ANALYTICS_KEY,
	normalizeDefaultConstructionForma2State,
} from "@/flows/default-construction/lib/forma2-analytics";
import {
	getForma2DiaryQuantity,
	normalizeForma2QuantityUnit,
} from "@/flows/default-construction/lib/forma2-quantities";
import {
	addDays,
	normalizePlanText,
	planMatchKey,
} from "@/flows/default-construction/planner/model";
import {
	readSbPlan,
	sbPlannedQuantity,
} from "@/flows/default-construction/sb-stomme-inline-plan/model";
import type {
	ClientProgressRange,
	ClientProgressReport,
	ClientProgressRow,
} from "./client-progress-report";
import { publicClientText } from "./client-weekly-report";
import { deviationNumber, deviationTimeZone } from "./deviation-copy";
import { diaryPerson } from "./diary-person";
import { createSbStommeDiaryPositionLookup } from "./diary-position-codes";
import {
	diaryMetadata,
	diaryRecordScope,
	diaryReviewFields,
	isDiaryApprovalCurrent,
	isSubmittedDiaryWork,
} from "./diary-record";
import { inspectionNumber, inspectionProblemNames } from "./inspection-fields";
import { workerWorkMeasurement, workOccurrenceKey } from "./shared-work";

const progressDiarySelect = {
	...diaryReviewFields,
	Works_Custom_1: true,
	Works_Custom_2: true,
	Comments_Custom_2: true,
	Worker: { select: { name: true, surname: true } },
	User: { select: { firstName: true, lastName: true } },
} satisfies Prisma.sitediaryrecordsSelect;

export type ProgressDiaryRecord = Parameters<
	typeof isDiaryApprovalCurrent
>[0] & {
	Works_Custom_1?: string | null;
	Works_Custom_2?: string | null;
	Comments_Custom_2?: string | null;
	Worker?: { name: string | null; surname: string | null } | null;
	User?: { firstName: string | null; lastName: string | null } | null;
};

type PlanLine = {
	id: string;
	date: Date;
	work: string;
	location: string;
	unit: string;
	quantity: number | null;
};
type Issue = { date: string; label: string; description: string };
type ProgressSite = {
	id: string;
	organizationId: string;
	name: string;
	organization: { name: string } | null;
	siteDiaryRecordsMap: unknown;
};
type ActualWork = {
	id: string;
	work: string;
	location: string;
	unit: string;
	additional: boolean;
	quantity: number | null;
	minutes: number | null;
	aliases: Set<string>;
	comments: Set<string>;
	legacyPlans: Set<string>;
	legacyQuantities: Set<number>;
};

function safeText(value: string | null | undefined, names: RegExp | null) {
	const text = publicClientText(value)
		.replace(
			/https?:\/\/\S+|[\w.+-]+@[\w.-]+\.[a-z]{2,}|\+\d[\d ()-]{6,}\d/giu,
			"",
		)
		.replace(/^[\s,;]+|[\s,;]+$/gu, "");
	return (names ? text.replace(names, "$1") : text)
		.replace(/\s{2,}/gu, " ")
		.trim();
}

function diaryNamePattern(records: ProgressDiaryRecord[]) {
	const names = new Set<string>();
	for (const record of records) {
		for (const [first, last] of [
			[record.Worker?.name, record.Worker?.surname],
			[record.User?.firstName, record.User?.lastName],
		]) {
			const surname = last?.trim();
			if (surname && surname.length >= 3) {
				if (first?.trim()) names.add(`${first.trim()} ${surname}`);
				names.add(surname);
			}
		}
	}
	const alternatives = [...names]
		.sort((a, b) => b.length - a.length)
		.map((name) =>
			name.replace(/[.*+?^${}()|[\]\\]/gu, "\\$&").replace(/\s+/gu, "\\s+"),
		);
	return alternatives.length
		? new RegExp(
				`(^|[^\\p{L}\\p{N}])(?:${alternatives.join("|")})(?=$|[^\\p{L}\\p{N}])`,
				"giu",
			)
		: null;
}

function displayWork(work: string, location: string, unit: string) {
	return `${[work, location].filter(Boolean).join(" / ")}${unit ? ` (${unit})` : ""}`;
}

function validQuantity(quantity: number | null) {
	return quantity !== null && Number.isFinite(quantity) && quantity >= 0
		? quantity
		: null;
}

function progressUnit(unit: string) {
	if (
		/^(?:hours?|hrs?|stund(?:a|as)|timm(?:e|ar)|man[- ]?hours?)$/iu.test(unit)
	)
		return "h";
	return publicClientText(unit);
}

function planAliases(work: string, location: string, unit: string) {
	return planMatchKey(work, location, normalizeForma2QuantityUnit(unit));
}

export function buildClientProgressReport({
	project,
	range,
	plans,
	records,
	analytics,
	config,
	issues = [],
	additionalWorks = [],
}: {
	project: ClientProgressReport["project"];
	range: ClientProgressRange;
	plans: PlanLine[];
	records: ProgressDiaryRecord[];
	analytics?: unknown;
	config?: unknown;
	issues?: Issue[];
	additionalWorks?: string[];
}): ClientProgressReport {
	const state = normalizeDefaultConstructionForma2State(
		(analytics as Record<string, unknown> | null)?.[
			DEFAULT_CONSTRUCTION_FORMA2_ANALYTICS_KEY
		],
	);
	const diaryConfig =
		config && typeof config === "object" && !Array.isArray(config)
			? config
			: null;
	const resolvePosition = createSbStommeDiaryPositionLookup(state, diaryConfig);
	const additional = new Set(additionalWorks.map(normalizePlanText));
	const names = diaryNamePattern(records);
	const approved = records.filter(
		(row) => isSubmittedDiaryWork(row) && isDiaryApprovalCurrent(row),
	);
	const days: ClientProgressReport["days"] = [];
	for (let date = range.from; date <= range.through; date = addDays(date, 1)) {
		const people = new Set<string>();
		const weather = new Set<string>();
		const work = new Map<string, ActualWork>();
		const occurrences = new Set<string>();
		for (const record of approved.filter(
			(row) => row.Date?.toISOString().slice(0, 10) === date,
		)) {
			const person = diaryPerson(record)?.key;
			if (person) people.add(person);
			const legacy = readSbPlan(record);
			const { form, management } = diaryMetadata(record);
			const recordedWeather = safeText(
				management?.weather || legacy.weather,
				names,
			);
			if (recordedWeather) weather.add(recordedWeather);
			const position = resolvePosition(record);
			const recordedPosition =
				management?.position === undefined ? form : management.position;
			const reportedWork = record.Works?.trim() ?? "";
			const location = record.Location?.trim() ?? "";
			const sourceUnit = record.Units?.trim() ?? "";
			const unit = progressUnit(sourceUnit);
			const comments = safeText(record.Comments, names);
			const isGenericAdditional =
				/^(?:papildu darb[si]|additional works?|extra works?|tilläggsarbeten|äta)$/iu.test(
					reportedWork,
				);
			const key = planAliases(
				position
					? `forma2:${position.id}`
					: recordedPosition
						? `forma2:${recordedPosition.documentId}:${recordedPosition.positionId}`
						: `${reportedWork}${isGenericAdditional ? ` ${comments}` : ""}`,
				location,
				unit,
			);
			let line = work.get(key);
			if (!line) {
				line = {
					id: record.id,
					work: safeText(reportedWork, names),
					location: safeText(location, names),
					unit,
					additional:
						Boolean(position?.additionalWork) ||
						isGenericAdditional ||
						additional.has(normalizePlanText(reportedWork)),
					quantity: null,
					minutes: null,
					aliases: new Set(),
					comments: new Set(),
					legacyPlans: new Set(),
					legacyQuantities: new Set(),
				};
				work.set(key, line);
			}
			line.aliases.add(planAliases(reportedWork, location, unit));
			if (position) {
				line.aliases.add(planAliases(`forma2:${position.id}`, location, unit));
				line.aliases.add(planAliases(position.name, location, unit));
				if (position.code)
					line.aliases.add(
						planAliases(`${position.code} — ${position.name}`, location, unit),
					);
			}
			if (comments) line.comments.add(comments);
			const legacyWork = safeText(legacy.plannedWork, names);
			if (legacyWork) line.legacyPlans.add(legacyWork);
			const legacyQuantity = sbPlannedQuantity(legacy.plannedAmount);
			if (legacyQuantity !== null) line.legacyQuantities.add(legacyQuantity);
			if (
				record.TimeInvolved != null &&
				Number.isFinite(record.TimeInvolved) &&
				record.TimeInvolved >= 0
			)
				line.minutes =
					(line.minutes ?? 0) + Math.round(record.TimeInvolved * 60);
			if (sourceUnit && !unit) continue;
			const quantity = validQuantity(
				form || management
					? record.Amounts
					: getForma2DiaryQuantity(record, diaryConfig),
			);
			if (quantity === null) continue;
			const measurement = workerWorkMeasurement(record);
			if (measurement && location) {
				const occurrence = workOccurrenceKey(measurement);
				if (occurrences.has(occurrence)) continue;
				occurrences.add(occurrence);
			}
			line.quantity = (line.quantity ?? 0) + quantity;
		}
		const planned = new Map<string, PlanLine>();
		for (const plan of plans.filter(
			(line) => line.date.toISOString().slice(0, 10) === date,
		)) {
			const unit = progressUnit(plan.unit.trim());
			const position = resolvePosition({ id: plan.id, Works: plan.work });
			const key = planAliases(
				position ? `forma2:${position.id}` : plan.work,
				plan.location,
				unit,
			);
			const previous = planned.get(key);
			const quantity =
				plan.unit.trim() && !unit ? null : validQuantity(plan.quantity);
			planned.set(key, {
				...plan,
				unit,
				quantity:
					quantity === null
						? (previous?.quantity ?? null)
						: (previous?.quantity ?? 0) + quantity,
			});
		}
		const candidates = new Map<string, Set<ActualWork>>();
		for (const line of work.values()) {
			for (const alias of line.aliases) {
				const matches = candidates.get(alias) ?? new Set();
				matches.add(line);
				candidates.set(alias, matches);
			}
		}
		const matched = new Map<ActualWork, string[]>();
		const ambiguous = new Set<ActualWork>();
		for (const key of planned.keys()) {
			const matches = candidates.get(key);
			if (matches?.size !== 1) {
				for (const line of matches ?? []) ambiguous.add(line);
				continue;
			}
			for (const line of matches)
				matched.set(line, [...(matched.get(line) ?? []), key]);
		}
		const rows: ClientProgressRow[] = [];
		for (const line of work.values()) {
			const keys = matched.get(line) ?? [];
			const key =
				keys.length === 1 && !ambiguous.has(line) ? keys[0] : undefined;
			const plan = key === undefined ? undefined : planned.get(key);
			if (key !== undefined) planned.delete(key);
			const legacyWork = [...line.legacyPlans].join(" / ");
			const hasLegacy = Boolean(legacyWork || line.legacyQuantities.size);
			const plannedQuantity = plan
				? plan.quantity
				: hasLegacy
					? line.legacyQuantities.size === 1
						? ([...line.legacyQuantities][0] ?? null)
						: null
					: keys.length || ambiguous.has(line) || line.quantity === null
						? null
						: 0;
			rows.push({
				id: `work:${line.id}`,
				plannedWork: plan
					? displayWork(
							safeText(plan.work, names),
							safeText(plan.location, names),
							plan.unit,
						)
					: legacyWork,
				actualWork: displayWork(line.work, line.location, line.unit),
				unit: plan?.unit || line.unit,
				plannedQuantity,
				actualQuantity: line.quantity,
				hours: line.minutes === null ? null : line.minutes / 60,
				comments: [...line.comments][0] ?? "",
				notesLv: [...line.comments].join("\n"),
				additional: line.additional,
			});
		}
		const planOnly: ClientProgressRow[] = [];
		for (const plan of planned.values()) {
			planOnly.push({
				id: `plan:${plan.id}`,
				plannedWork: displayWork(
					safeText(plan.work, names),
					safeText(plan.location, names),
					plan.unit,
				),
				actualWork: "",
				unit: plan.unit,
				plannedQuantity: plan.quantity,
				actualQuantity: null,
				hours: null,
				comments: "",
				notesLv: "",
				additional: false,
			});
		}
		rows.unshift(...planOnly);
		for (const issue of issues.filter((item) => item.date === date)) {
			const notes = safeText(issue.description, names);
			rows.push({
				id: `issue:${issue.label}`,
				plannedWork: "",
				actualWork: issue.label,
				unit: "",
				plannedQuantity: null,
				actualQuantity: null,
				hours: null,
				comments: notes,
				notesLv: notes,
				additional: false,
			});
		}
		if (rows.length || range.mode === "day")
			days.push({
				date,
				rows,
				weather: [...weather].join(" / "),
				employed: people.size || null,
			});
	}
	return { project, range, days };
}

export async function readClientProgressReport(
	tx: Prisma.TransactionClient,
	site: ProgressSite,
	userId: string,
	range: ClientProgressRange,
): Promise<ClientProgressReport> {
	const { id: siteId, organizationId } = site;
	const end = addDays(range.through, 1);
	const rangeDates = {
		gte: new Date(range.from),
		lt: new Date(end),
	};
	const createdAt = {
		gte: fromZonedTime(`${range.from}T00:00:00`, deviationTimeZone),
		lt: fromZonedTime(`${end}T00:00:00`, deviationTimeZone),
	};
	const [plans, records, analytics, project, author, deviations, inspections] =
		await Promise.all([
			tx.constructionPlan.findMany({
				where: {
					siteId,
					planType: "daily",
					archivedAt: null,
					date: rangeDates,
				},
				select: {
					id: true,
					date: true,
					work: true,
					location: true,
					unit: true,
					quantity: true,
				},
				orderBy: [{ date: "asc" }, { createdAt: "asc" }, { id: "asc" }],
			}),
			tx.sitediaryrecords.findMany({
				where: {
					...diaryRecordScope(siteId, organizationId),
					Date: rangeDates,
					sbStommeApprovedAt: { not: null },
				},
				select: progressDiarySelect,
				orderBy: [{ Date: "asc" }, { diaryNumber: "asc" }],
			}),
			tx.analytics.findUnique({
				where: { siteId },
				select: { currentWeekProgress: true },
			}),
			tx.site.findFirst({
				where: { id: siteId, organizationId },
				select: { sbStommeDeviationAddress: true },
			}),
			tx.user.findUnique({
				where: { id: userId },
				select: { firstName: true, lastName: true },
			}),
			tx.sbStommeDeviation.findMany({
				where: { siteId, organizationId, createdAt },
				select: { number: true, description: true, createdAt: true },
				orderBy: { number: "asc" },
			}),
			tx.sbStommeInspection.findMany({
				where: {
					siteId,
					organizationId,
					inspectionDate: rangeDates,
					approvedAt: { not: null },
					NOT: { problems: { isEmpty: true } },
				},
				select: {
					number: true,
					problems: true,
					description: true,
					inspectionDate: true,
				},
				orderBy: { number: "asc" },
			}),
		]);
	return buildClientProgressReport({
		project: {
			name: site.name,
			contractor: site.organization?.name ?? "",
			address: project?.sbStommeDeviationAddress ?? "",
			preparedBy: [author?.firstName, author?.lastName]
				.filter(Boolean)
				.join(" "),
		},
		range,
		plans,
		records,
		analytics: analytics?.currentWeekProgress,
		config: site.siteDiaryRecordsMap,
		issues: [
			...deviations.map(({ number, description, createdAt }) => ({
				date: formatInTimeZone(createdAt, deviationTimeZone, "yyyy-MM-dd"),
				label: `Issue ${deviationNumber(number)}`,
				description,
			})),
			...inspections.map(
				({ number, problems, description, inspectionDate }) => ({
					date: inspectionDate.toISOString().slice(0, 10),
					label: `Inspection ${inspectionNumber(number)}`,
					description: [inspectionProblemNames(problems, "en"), description]
						.filter(Boolean)
						.join(". "),
				}),
			),
		],
	});
}
