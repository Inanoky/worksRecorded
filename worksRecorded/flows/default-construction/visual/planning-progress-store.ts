import type { Prisma } from "@prisma/client";
import { z } from "zod";
import {
	dateSchema,
	plannerToday,
} from "@/flows/default-construction/planner/model";
import { prisma } from "@/lib/utils/db";
import {
	summarizeVisualPlanProgress,
	VISUAL_PLAN_TYPE,
	type VisualPlanProgressEntry,
} from "./planning-model";
import { requireVisualAccess } from "./store";

const scopeSchema = z.object({
	siteId: z.string().uuid(),
	planId: z.string().uuid(),
});

const updateSchema = z.union([
	scopeSchema.extend({
		date: dateSchema,
		percent: z.number().int().min(0).max(100),
		entry: z
			.object({ id: z.string().uuid(), version: z.number().int().positive() })
			.optional(),
		actualStartDate: dateSchema.nullable().optional(),
	}),
	scopeSchema.extend({
		date: z.undefined(),
		percent: z.undefined(),
		entry: z.undefined(),
		actualStartDate: dateSchema.nullable(),
	}),
]);

export const progressEntrySelect = {
	id: true,
	date: true,
	percent: true,
	version: true,
} satisfies Prisma.ConstructionPlanProgressSelect;

export function serializePlanProgressEntry(
	row: Prisma.ConstructionPlanProgressGetPayload<{
		select: typeof progressEntrySelect;
	}>,
): VisualPlanProgressEntry {
	return { ...row, date: row.date.toISOString().slice(0, 10) };
}

function readProgress(
	db: Pick<typeof prisma, "constructionPlanProgress">,
	planId: string,
) {
	return db.constructionPlanProgress.findMany({
		where: { planId },
		orderBy: { date: "desc" },
		select: progressEntrySelect,
	});
}

export class PlanProgressChangedError extends Error {}

export async function listPlanProgress(userId: string, rawInput: unknown) {
	const { siteId, planId } = scopeSchema.parse(rawInput);
	await requireVisualAccess(userId, siteId);
	const plan = await prisma.constructionPlan.findFirst({
		where: { id: planId, siteId, planType: VISUAL_PLAN_TYPE },
		select: { id: true },
	});
	if (!plan) throw new Error("Uzdevums nav atrasts.");
	return (await readProgress(prisma, plan.id)).map(serializePlanProgressEntry);
}

export async function persistPlanProgress(userId: string, rawInput: unknown) {
	const { siteId, planId, date, percent, entry, actualStartDate } =
		updateSchema.parse(rawInput);
	const today = plannerToday();
	if ((date && date > today) || (actualStartDate && actualStartDate > today))
		throw new PlanProgressChangedError(
			"Izvēlieties šodienu vai agrāku datumu.",
		);
	await requireVisualAccess(userId, siteId);
	return prisma.$transaction(
		async (tx) => {
			const plan = await tx.constructionPlan.findFirst({
				where: {
					id: planId,
					siteId,
					planType: VISUAL_PLAN_TYPE,
					archivedAt: null,
				},
				select: { id: true, actualStartDate: true },
			});
			if (!plan)
				throw new PlanProgressChangedError("Uzdevums vairs nav pieejams.");
			const startedOn =
				actualStartDate === undefined
					? (plan.actualStartDate?.toISOString().slice(0, 10) ?? null)
					: actualStartDate;
			if (date !== undefined && percent !== undefined) {
				if (startedOn && percent > 0 && date < startedOn)
					throw new PlanProgressChangedError(
						"Izpildes datums ir pirms faktiskā sākuma.",
					);
				const data = { date: new Date(date), percent, updatedBy: userId };
				if (entry) {
					const result = await tx.constructionPlanProgress.updateMany({
						where: { id: entry.id, planId, version: entry.version },
						data: { ...data, version: { increment: 1 } },
					});
					if (result.count !== 1)
						throw new PlanProgressChangedError(
							"Ieraksts ir mainīts. Atjaunojiet vēsturi.",
						);
				} else {
					await tx.constructionPlanProgress.create({
						data: { ...data, planId },
					});
				}
			}
			const entries = (await readProgress(tx, planId)).map(
				serializePlanProgressEntry,
			);
			const completedOn = summarizeVisualPlanProgress(entries)?.completedOn;
			if (startedOn && completedOn && startedOn > completedOn)
				throw new PlanProgressChangedError(
					"Faktiskais sākums ir pēc pabeigšanas datuma.",
				);
			await tx.constructionPlan.update({
				where: { id: plan.id },
				data: {
					updatedAt: new Date(),
					...(actualStartDate === undefined
						? {}
						: { actualStartDate: startedOn ? new Date(startedOn) : null }),
				},
				select: { id: true },
			});
			return { entries, today, actualStartDate: startedOn };
		},
		{ isolationLevel: "Serializable" },
	);
}
