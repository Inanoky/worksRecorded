import { z } from "zod";
import {
	dateSchema,
	planMatchKey,
} from "@/flows/default-construction/planner/model";
import { isSimplePolygon, polygonArea, visualPolygonSchema } from "./model";
import {
	organizationContactReferenceSchema,
	planningContactReferenceSchema,
} from "./planning-contact-reference";
import { visualSectionSchema } from "./sections";

export const VISUAL_PLAN_TYPE = "visual_milestone";
export const VISUAL_PLAN_MAX_AREAS = 256;
export const VISUAL_PLAN_MAX_LINKED_WORKS = 20;

export const visualPlanAreaSchema = z
	.object({
		id: z.string().min(1).max(100),
		page: z.number().int().positive(),
		polygon: visualPolygonSchema,
	})
	.strict()
	.refine(
		(area) =>
			polygonArea(area.polygon) >= 0.00000001 && isSimplePolygon(area.polygon),
		"Plānotajai zonai jābūt derīgam, nekrustojošam daudzstūrim.",
	);

export const visualPlanAreasSchema = z
	.object({
		version: z.literal(1),
		areas: z.array(visualPlanAreaSchema).min(1).max(VISUAL_PLAN_MAX_AREAS),
		section: visualSectionSchema.nullable().optional(),
		organizationContact: organizationContactReferenceSchema.optional(),
		mutationId: z.string().uuid().optional(),
		quantitySource: z.enum(["area", "manual"]).optional(),
		sharedZoneId: z.string().uuid().optional(),
		predecessorIds: z.array(z.string().uuid()).max(200).optional(),
		copiedFrom: z
			.object({
				planId: z.string().uuid(),
				version: z.number().int().positive(),
				areaIds: z
					.array(z.string().min(1).max(100))
					.min(1)
					.max(VISUAL_PLAN_MAX_AREAS),
			})
			.strict()
			.optional(),
		notes: z.string().trim().max(1000).optional(),
	})
	.strict();

export const visualPlanInputSchema = z
	.object({
		siteId: z.string().uuid(),
		id: z.string().uuid().optional(),
		clientId: z.string().uuid().optional(),
		mutationId: z.string().uuid().optional(),
		version: z.number().int().positive().optional(),
		drawingId: z.string().uuid(),
		work: z.string().trim().min(1).max(200),
		location: z.string().trim().min(1).max(200),
		unit: z.string().trim().min(1).max(40),
		quantity: z.number().finite().positive().max(1e9),
		startDate: dateSchema,
		endDate: dateSchema,
		contactId: planningContactReferenceSchema.nullable().default(null),
		geometry: visualPlanAreasSchema,
		geometryMode: z.literal("independent").optional(),
		additionalWorks: z
			.array(
				z
					.object({
						clientId: z.string().uuid(),
						work: z.string().trim().min(1).max(200),
						unit: z.string().trim().min(1).max(40),
					})
					.strict(),
			)
			.min(1)
			.max(VISUAL_PLAN_MAX_LINKED_WORKS - 1)
			.optional(),
	})
	.strict()
	.refine((input) => !input.mutationId || !!(input.id ?? input.clientId), {
		message: "Trūkst saglabāšanas identifikatora.",
	})
	.refine((input) => !(input.id && input.clientId), {
		message: "Norādiet vienu plāna identifikatoru.",
	})
	.refine(
		(input) =>
			input.geometryMode !== "independent" || !input.geometry.sharedZoneId,
		{
			message: "Neatkarīgu poligona kopiju nevar piesaistīt kopīgai zonai.",
		},
	)
	.refine(
		(input) =>
			!input.additionalWorks ||
			(!!input.clientId &&
				!!input.mutationId &&
				(input.geometryMode === "independent"
					? !input.geometry.sharedZoneId &&
						input.geometry.quantitySource === "area"
					: input.geometry.sharedZoneId === input.clientId) &&
				new Set([
					input.clientId,
					...input.additionalWorks.map((work) => work.clientId),
				]).size ===
					input.additionalWorks.length + 1),
		{
			message:
				"Saistītos darbus var pievienot jaunam plānam ar atšķirīgiem identifikatoriem.",
		},
	)
	.refine((input) => input.startDate <= input.endDate, {
		message: "Beigu datumam jābūt vienādam ar sākuma datumu vai vēlākam.",
		path: ["endDate"],
	});

export type VisualPlanArea = z.infer<typeof visualPlanAreaSchema>;
export type VisualPlanInput = z.infer<typeof visualPlanInputSchema>;

export type VisualPlan = {
	id: string;
	version: number;
	drawingId: string | null;
	work: string;
	location: string;
	unit: string;
	quantity: number;
	startDate: string;
	endDate: string;
	contactId: string | null;
	geometry: z.infer<typeof visualPlanAreasSchema>;
	geometryReviewRequired: boolean;
	archivedAt: string | null;
};

export type VisualPlanActual = {
	id: string;
	date: string;
	work: string;
	location: string;
	unit: string;
	quantity: number | null;
};

export type VisualPlanProgress = {
	actualIds: string[];
	actualQuantity: number | null;
	progressPercent: number | null;
	variance: number | null;
	dataIncomplete: boolean;
	status: "scheduled" | "active" | "completed" | "overdue";
	actualStartDate?: string | null;
	journalStartedOn?: string;
	manualUpdate?: VisualPlanProgressEntry;
	manualStartedOn?: string;
	completedOn?: string;
};

export type VisualPlanProgressEntry = {
	id: string;
	date: string;
	percent: number;
	version: number;
};

export type VisualPlanProgressChange =
	| {
			date: string;
			percent: number;
			entry?: Pick<VisualPlanProgressEntry, "id" | "version">;
			actualStartDate?: string | null;
	  }
	| {
			date?: never;
			percent?: never;
			entry?: never;
			actualStartDate: string | null;
	  };

export function previewVisualPlanProgress(
	plan: Pick<VisualPlan, "startDate" | "endDate"> & {
		progress: VisualPlanProgress;
	},
	today: string,
	change: VisualPlanProgressChange,
	history?: readonly VisualPlanProgressEntry[],
) {
	const progress =
		change.actualStartDate === undefined
			? plan.progress
			: { ...plan.progress, actualStartDate: change.actualStartDate };
	if (change.date === undefined) return progress;
	const latest = progress.manualUpdate;
	const previousStart = progress.manualStartedOn;
	const startedOn =
		change.percent > 0 && (!previousStart || change.date < previousStart)
			? change.date
			: change.percent === 0 && change.date === previousStart
				? undefined
				: previousStart;
	if (!history && latest && change.date < latest.date)
		return { ...progress, manualStartedOn: startedOn };
	const entry = {
		date: change.date,
		percent: change.percent,
		id: change.entry?.id ?? "",
		version: change.entry?.version ?? 0,
	};
	const manual = history
		? summarizeVisualPlanProgress(
				[...history.filter((item) => item.id !== entry.id), entry].sort(
					(first, second) => second.date.localeCompare(first.date),
				),
			)
		: {
				entry,
				startedOn,
				completedOn:
					entry.percent === 100
						? ((latest?.percent === 100 ? progress.completedOn : undefined) ??
							entry.date)
						: undefined,
			};
	return applyVisualPlanProgressUpdate(plan, progress, today, manual);
}
export function summarizeVisualPlanProgress(
	newestFirst: readonly VisualPlanProgressEntry[],
) {
	const entry = newestFirst[0];
	if (!entry) return undefined;
	let completedOn: string | undefined;
	for (const item of newestFirst) {
		if (item.percent !== 100) break;
		completedOn = item.date;
	}
	let startedOn: string | undefined;
	for (let index = newestFirst.length - 1; index >= 0; index--) {
		const item = newestFirst[index];
		if (item.percent > 0) {
			startedOn = item.date;
			break;
		}
	}
	return { entry, startedOn, completedOn };
}

export function visualPlanDeadlineStatus(
	plan: Pick<VisualPlan, "endDate"> & { progress: VisualPlanProgress },
) {
	if (plan.progress.status === "scheduled" && plan.progress.actualStartDate)
		return "active";
	if (plan.progress.status !== "completed" || !plan.progress.completedOn)
		return plan.progress.status;
	return plan.progress.completedOn <= plan.endDate ? "onTime" : "late";
}

export const visualPlanStatusLabels = {
	scheduled: "Plānots",
	active: "Notiek",
	completed: "Izpildīts",
	overdue: "Nav pabeigts",
	onTime: "Laikā",
	late: "Kavējas",
} as const;

export function visualPlanDisplayPercent(value: number | null) {
	if (value === null || !Number.isFinite(value)) return null;
	return value >= 100 ? 100 : Math.min(99, Math.max(0, Math.round(value)));
}

export function applyVisualPlanProgressUpdate(
	plan: Pick<VisualPlan, "startDate" | "endDate">,
	progress: VisualPlanProgress,
	today: string,
	manual?: ReturnType<typeof summarizeVisualPlanProgress>,
): VisualPlanProgress {
	if (!manual) return progress;
	const { entry, startedOn, completedOn } = manual;
	return {
		...progress,
		manualUpdate: entry,
		manualStartedOn: startedOn,
		completedOn,
		progressPercent: entry.percent,
		status:
			entry.percent === 100
				? "completed"
				: today > plan.endDate
					? "overdue"
					: entry.percent > 0 || today >= plan.startDate
						? "active"
						: "scheduled",
	};
}

export function visualPlanIntervalsOverlap(
	left: Pick<VisualPlan, "startDate" | "endDate">,
	right: Pick<VisualPlan, "startDate" | "endDate">,
) {
	return left.startDate <= right.endDate && right.startDate <= left.endDate;
}

export function findVisualPlanConflict(
	candidate: Pick<
		VisualPlan,
		"id" | "work" | "location" | "unit" | "startDate" | "endDate"
	>,
	plans: VisualPlan[],
) {
	const key = visualPlanMatchKey(candidate);
	return plans.find(
		(plan) =>
			plan.id !== candidate.id &&
			!plan.archivedAt &&
			visualPlanMatchKey(plan) === key &&
			visualPlanIntervalsOverlap(candidate, plan),
	);
}

export function visualPlanMatchKey(
	plan: Pick<VisualPlan, "work" | "location" | "unit">,
) {
	return planMatchKey(plan.work, plan.location, plan.unit);
}

export function compareVisualPlanProgress(
	plan: Pick<
		VisualPlan,
		"work" | "location" | "unit" | "quantity" | "startDate" | "endDate"
	>,
	actuals: VisualPlanActual[],
	today: string,
): VisualPlanProgress {
	const matchKey = visualPlanMatchKey(plan);
	const matching = actuals.filter(
		(actual) =>
			actual.date >= plan.startDate &&
			actual.date <= today &&
			visualPlanMatchKey(actual) === matchKey,
	);
	const dataIncomplete = matching.some(
		(actual) => actual.quantity === null || !Number.isFinite(actual.quantity),
	);
	const knownQuantity = matching.reduce(
		(sum, actual) => sum + (actual.quantity ?? 0),
		0,
	);
	const actualQuantity = dataIncomplete ? null : knownQuantity;
	const progressPercent =
		actualQuantity === null ? null : (actualQuantity / plan.quantity) * 100;
	const variance =
		actualQuantity === null ? null : actualQuantity - plan.quantity;
	let journalStartedOn: string | undefined;
	for (const actual of matching) {
		if (
			actual.quantity !== null &&
			Number.isFinite(actual.quantity) &&
			actual.quantity > 0 &&
			(!journalStartedOn || actual.date < journalStartedOn)
		)
			journalStartedOn = actual.date;
	}
	let completedOn: string | undefined;
	if (actualQuantity !== null && actualQuantity >= plan.quantity) {
		const byDay = new Map<string, number>();
		for (const actual of matching) {
			byDay.set(
				actual.date,
				(byDay.get(actual.date) ?? 0) + (actual.quantity ?? 0),
			);
		}
		let total = 0;
		for (const date of [...byDay.keys()].sort()) {
			total += byDay.get(date) ?? 0;
			completedOn = total >= plan.quantity ? (completedOn ?? date) : undefined;
		}
	}
	const status =
		actualQuantity !== null && actualQuantity >= plan.quantity
			? "completed"
			: today < plan.startDate
				? "scheduled"
				: today > plan.endDate
					? "overdue"
					: "active";
	return {
		actualIds: matching.map((actual) => actual.id),
		actualQuantity,
		progressPercent,
		variance,
		dataIncomplete,
		status,
		...(journalStartedOn ? { journalStartedOn } : {}),
		...(completedOn ? { completedOn } : {}),
	};
}
