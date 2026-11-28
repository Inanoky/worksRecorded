"use server";

import { getKindeServerSession } from "@kinde-oss/kinde-auth-nextjs/server";
import type { Prisma } from "@prisma/client";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import defaultConfig from "@/components/sitediary/configs/defaultConfig.json";
import { LIMENI_ORGANIZATION_ID } from "@/flows/default-construction/lib/diary-photos";
import { getDefaultConstructionQuantityComparison } from "@/flows/default-construction/lib/quantity-plan-actual";
import {
	createDefaultConstructionRecordCostCalculator,
	DEFAULT_CONSTRUCTION_PRODUCTIVITY_SETTINGS_KEY,
	getDefaultConstructionOptionValues,
	setDefaultConstructionWorkDropdownOptions,
} from "@/flows/default-construction/lib/site-diary-productivity-settings";
import { calculateDefaultConstructionManHours } from "@/flows/default-construction/lib/site-diary-summary";
import {
	addDays,
	assertFuture,
	comparePlans,
	dateSchema,
	normalizePlanText,
	type Plan,
	planMatchKey,
	plannerToday,
	planSchema,
	weekStart,
} from "@/flows/default-construction/planner/model";
import {
	applyVisualPlanProgressUpdate,
	compareVisualPlanProgress,
	summarizeVisualPlanProgress,
	VISUAL_PLAN_TYPE,
	type VisualPlanActual,
} from "@/flows/default-construction/visual/planning-model";
import {
	progressEntrySelect,
	serializePlanProgressEntry,
} from "@/flows/default-construction/visual/planning-progress-store";
import { resolveFlowModuleKeyForRuntime } from "@/lib/flows/resolve-flow-module-server";
import { prisma } from "@/lib/utils/db";

async function authorize(siteId: string) {
	z.string().uuid().parse(siteId);
	const session = await getKindeServerSession().getUser();
	if (!session) throw new Error("Nav piekļuves.");
	const user = await prisma.user.findUnique({
		where: { id: session.id },
		select: { organizationId: true, status: true },
	});
	if (
		!user?.organizationId ||
		(user.status !== null && user.status !== "active")
	)
		throw new Error("Nav piekļuves.");
	const site = await prisma.site.findFirst({
		where: { id: siteId, organizationId: user.organizationId },
		select: {
			id: true,
			name: true,
			organizationId: true,
			siteDiaryRecordsMap: true,
			updatedAt: true,
		},
	});
	if (
		!site ||
		(await resolveFlowModuleKeyForRuntime({
			organizationId: site.organizationId,
			siteId,
		})) !== "default-construction"
	)
		throw new Error("Nav piekļuves.");
	return { site, userId: session.id };
}

function configMap(value: unknown) {
	return structuredClone(
		value && typeof value === "object" ? value : defaultConfig,
	) as Prisma.JsonObject;
}
function serialize(plan: {
	id: string;
	date: Date;
	work: string;
	location: string;
	unit: string;
	quantity: number;
	version: number;
}): Plan {
	return {
		id: plan.id,
		date: plan.date.toISOString().slice(0, 10),
		work: plan.work,
		location: plan.location,
		unit: plan.unit,
		quantity: plan.quantity,
		version: plan.version,
	};
}
function invalidate(siteId: string) {
	revalidatePath(`/dashboard/sites/${siteId}/siteDiary`);
	revalidatePath(`/dashboard/sites/${siteId}/dashboard`);
}
function failure(error: unknown) {
	if (error instanceof z.ZodError)
		return "Pārbaudiet datumu, darbu, vietu, mērvienību un pozitīvu daudzumu.";
	const code = (error as { code?: string })?.code;
	if (code === "P2002")
		return "Šajā datumā šis darbs, vieta un mērvienība jau ir plānā. Rediģējiet esošo rindu.";
	if (code === "P2021") return "Plānotājs vēl nav aktivizēts datubāzē.";
	if (code) return "Neizdevās saglabāt. Atjaunojiet plānu un mēģiniet vēlreiz.";
	return error instanceof Error ? error.message : "Neizdevās saglabāt.";
}

export async function loadConstructionWeek(siteId: string, date: string) {
	const { site } = await authorize(siteId);
	const start = weekStart(date);
	const end = addDays(start, 7);
	const config = configMap(site.siteDiaryRecordsMap);
	const options = getDefaultConstructionOptionValues(config);
	const calculateCost = createDefaultConstructionRecordCostCalculator(config);
	try {
		const [plans, visualPlanRows] = await Promise.all([
			prisma.constructionPlan.findMany({
				where: {
					siteId,
					planType: "daily",
					date: { gte: new Date(start), lt: new Date(end) },
				},
				orderBy: [{ date: "asc" }, { createdAt: "asc" }],
			}),
			prisma.constructionPlan.findMany({
				where: {
					siteId,
					planType: VISUAL_PLAN_TYPE,
					archivedAt: null,
					startDate: { lte: new Date(addDays(end, -1)) },
					date: { gte: new Date(start) },
				},
				orderBy: [{ date: "asc" }, { startDate: "asc" }],
				include: {
					progressUpdates: site.organizationId === LIMENI_ORGANIZATION_ID && {
						orderBy: { date: "desc" },
						select: progressEntrySelect,
					},
				},
			}),
		]);
		const today = plannerToday();
		const visualStart = visualPlanRows.reduce<string | null>(
			(earliest, row) => {
				const value = row.startDate?.toISOString().slice(0, 10);
				return value && (!earliest || value < earliest) ? value : earliest;
			},
			null,
		);
		const actualStart =
			visualStart && visualStart < start ? visualStart : start;
		const actualEnd = end > addDays(today, 1) ? end : addDays(today, 1);
		const actualRows = await prisma.sitediaryrecords.findMany({
			where: {
				siteId,
				archivedAt: null,
				Date: {
					gte: new Date(addDays(actualStart, -1)),
					lt: new Date(actualEnd),
				},
			},
			select: {
				id: true,
				Date: true,
				Works: true,
				Location: true,
				Units: true,
				Amounts: true,
				Comments: true,
				Comments_Custom_1: true,
				createdAt: true,
				WorkersInvolved: true,
				TimeInvolved: true,
				evalMetadata: true,
			},
			orderBy: { createdAt: "asc" },
		});
		const visualActuals: VisualPlanActual[] = actualRows.flatMap((row) => {
			if (!row.Date) return [];
			const quantity = getDefaultConstructionQuantityComparison(row, config);
			return [
				{
					id: row.id,
					date: plannerToday(row.Date),
					work: row.Works ?? "",
					location: row.Location ?? "",
					unit: row.Units ?? "",
					quantity: quantity.enabled ? quantity.actualAmount : row.Amounts,
				},
			];
		});
		return {
			start,
			siteName: site.name,
			organizationId: site.organizationId,
			today,
			plans: plans.map(serialize),
			visualPlans: visualPlanRows.flatMap((row) => {
				if (!row.startDate) return [];
				const visualPlan = {
					id: row.id,
					drawingId: row.visualDrawingId,
					startDate: row.startDate.toISOString().slice(0, 10),
					endDate: row.date.toISOString().slice(0, 10),
					work: row.work,
					location: row.location,
					unit: row.unit,
					quantity: row.quantity,
					geometryReviewRequired: row.geometryReviewRequired,
				};
				return [
					{
						...visualPlan,
						progress: applyVisualPlanProgressUpdate(
							visualPlan,
							compareVisualPlanProgress(visualPlan, visualActuals, today),
							today,
							summarizeVisualPlanProgress(
								(row.progressUpdates ?? []).map(serializePlanProgressEntry),
							),
						),
					},
				];
			}),
			options: {
				works: options.productivity.works.map((row) => ({
					work: row.work,
					unit: row.unit,
				})),
				locations: options.locations,
				units: options.units,
			},
			actuals: actualRows.flatMap((row) => {
				if (!row.Date) return [];
				const date = plannerToday(row.Date);
				if (date < start || date >= end) return [];
				const comparison = getDefaultConstructionQuantityComparison(
					row,
					config,
				);
				return {
					id: row.id,
					date,
					work: row.Works ?? "",
					location: row.Location ?? "",
					unit: row.Units ?? "",
					quantity: comparison.enabled ? comparison.actualAmount : row.Amounts,
					comments: row.Comments ?? "",
					time: row.createdAt
						? new Intl.DateTimeFormat("lv-LV", {
								timeZone: "Europe/Riga",
								hour: "2-digit",
								minute: "2-digit",
							}).format(row.createdAt)
						: "",
					workers: row.WorkersInvolved,
					hours: row.TimeInvolved,
					manHours: calculateDefaultConstructionManHours(row),
					cost: calculateCost(row).actualCost,
				};
			}),
		};
	} catch (error) {
		throw new Error(failure(error));
	}
}

export async function loadCurrentConstructionWeekReport(siteId: string) {
	return loadConstructionWeek(siteId, plannerToday());
}

export async function loadConstructionDiaryPlans(siteId: string) {
	const { site } = await authorize(siteId);
	try {
		const plans = (
			await prisma.constructionPlan.findMany({
				where: { siteId, planType: "daily" },
				orderBy: [{ date: "desc" }, { createdAt: "asc" }],
			})
		).map(serialize);
		const dates = new Set(plans.map((plan) => plan.date));
		const actuals = dates.size
			? await prisma.sitediaryrecords.findMany({
					where: {
						siteId,
						archivedAt: null,
						OR: Array.from(dates, (date) => ({
							Date: {
								gte: new Date(addDays(date, -1)),
								lt: new Date(addDays(date, 1)),
							},
						})),
					},
					select: {
						id: true,
						Date: true,
						Works: true,
						Location: true,
						Units: true,
						Amounts: true,
						Comments_Custom_1: true,
					},
					orderBy: [{ createdAt: "desc" }, { id: "asc" }],
				})
			: [];
		const config = configMap(site.siteDiaryRecordsMap);
		return comparePlans(
			plans,
			actuals.flatMap((row) => {
				if (!row.Date) return [];
				const date = plannerToday(row.Date);
				if (!dates.has(date)) return [];
				const quantity = getDefaultConstructionQuantityComparison(row, config);
				return [
					{
						id: row.id,
						date,
						work: row.Works ?? "",
						location: row.Location ?? "",
						unit: row.Units ?? "",
						quantity: quantity.enabled ? quantity.actualAmount : row.Amounts,
						comments: "",
					},
				];
			}),
			plannerToday(),
		).filter((row) => row.plan !== null);
	} catch (error) {
		throw new Error(failure(error));
	}
}

export async function saveConstructionPlan(input: unknown) {
	try {
		const draft = planSchema.parse(input);
		if (draft.id && !draft.version)
			throw new Error("Trūkst plāna versijas. Atjaunojiet sarakstu.");
		const { site, userId } = await authorize(draft.siteId);
		assertFuture(draft.date, plannerToday());
		const plan = await prisma.$transaction(async (tx) => {
			return persistPlan(tx, draft, site, userId);
		});
		invalidate(site.id);
		return { ok: true as const, plan: serialize(plan) };
	} catch (error) {
		return { ok: false as const, error: failure(error) };
	}
}

async function persistPlan(
	tx: Prisma.TransactionClient,
	draft: z.infer<typeof planSchema>,
	site: Awaited<ReturnType<typeof authorize>>["site"],
	userId: string,
) {
	const today = plannerToday();
	assertFuture(draft.date, today);
	const currentSite = await tx.site.findFirst({
		where: { id: site.id, organizationId: site.organizationId },
		select: { siteDiaryRecordsMap: true, updatedAt: true },
	});
	if (!currentSite) throw new Error("Nav piekļuves.");
	const config = configMap(currentSite.siteDiaryRecordsMap);
	const options = getDefaultConstructionOptionValues(config);
	const canonical = (value: string, existing: string[]) =>
		existing.find(
			(option) => normalizePlanText(option) === normalizePlanText(value),
		) ?? value;
	const work = canonical(
		draft.work,
		options.productivity.works.map((row) => row.work),
	);
	const location = canonical(draft.location, options.locations);
	const unit = canonical(draft.unit, options.units);
	setDefaultConstructionWorkDropdownOptions(config, [
		...options.productivity.works.map((row) => row.work),
		work,
	]);
	if (!options.productivity.works.some((row) => row.work === work)) {
		const other = (config.otherSettings ?? {}) as Prisma.JsonObject;
		const settings = (other[DEFAULT_CONSTRUCTION_PRODUCTIVITY_SETTINGS_KEY] ?? {
			version: 4,
		}) as Prisma.JsonObject;
		config.otherSettings = {
			...other,
			[DEFAULT_CONSTRUCTION_PRODUCTIVITY_SETTINGS_KEY]: {
				...settings,
				works: [
					...(Array.isArray(settings.works) ? settings.works : []),
					{
						work,
						unit,
						laborNormHoursPerUnit: null,
						hourlyCost: null,
						costCalculationMode: "output",
					},
				],
			},
		};
	}
	for (const [field, values] of [
		["Location", [...options.locations, location]],
		["Units", [...options.units, unit]],
	] as const) {
		config[field] = {
			...(config[field] as Prisma.JsonObject),
			DropDownOptions: Object.fromEntries(
				Array.from(new Set(values)).map((value) => [value, value]),
			),
		};
	}
	const updatedSite = await tx.site.updateMany({
		where: {
			id: site.id,
			organizationId: site.organizationId,
			updatedAt: currentSite.updatedAt,
		},
		data: { siteDiaryRecordsMap: config },
	});
	if (updatedSite.count !== 1)
		throw new Error("Iestatījumi mainīti citā logā. Atjaunojiet plānu.");
	const data = {
		date: new Date(draft.date),
		work,
		location,
		unit,
		quantity: draft.quantity,
		matchKey: planMatchKey(work, location, unit),
		updatedBy: userId,
	};
	if (!draft.id)
		return tx.constructionPlan.create({
			data: {
				...data,
				planType: "daily",
				siteId: site.id,
				createdBy: userId,
			},
		});
	const changed = await tx.constructionPlan.updateMany({
		where: {
			id: draft.id,
			siteId: site.id,
			planType: "daily",
			version: draft.version,
			date: { gt: new Date(today) },
		},
		data: { ...data, version: { increment: 1 } },
	});
	if (changed.count !== 1)
		throw new Error(
			"Plāns ir bloķēts vai mainīts citā logā. Atjaunojiet sarakstu.",
		);
	return tx.constructionPlan.findUniqueOrThrow({ where: { id: draft.id } });
}

export async function saveConstructionPlanBatch(input: unknown) {
	try {
		const batch = z
			.object({
				siteId: z.string().uuid(),
				week: dateSchema,
				changes: z.array(planSchema.omit({ siteId: true })).max(100),
				deleted: z
					.array(
						z
							.object({
								id: z.string().uuid(),
								version: z.number().int().positive(),
							})
							.strict(),
					)
					.max(100),
			})
			.strict()
			.parse(input);
		const start = weekStart(batch.week);
		const end = addDays(start, 7);
		const ids = new Set<string>();
		for (const row of [...batch.changes, ...batch.deleted]) {
			if (row.id) {
				if (!row.version || ids.has(row.id))
					throw new Error("Pārbaudiet plāna rindas un to versijas.");
				ids.add(row.id);
			}
		}
		for (const row of batch.changes) {
			assertFuture(row.date, plannerToday());
			if (row.date < start || row.date >= end)
				throw new Error("Datumam jābūt izvēlētajā nedēļā.");
		}
		const { site, userId } = await authorize(batch.siteId);
		await prisma.$transaction(
			async (tx) => {
				for (const row of batch.deleted) {
					const result = await tx.constructionPlan.deleteMany({
						where: {
							id: row.id,
							siteId: site.id,
							planType: "daily",
							version: row.version,
							site: { organizationId: site.organizationId },
							date: {
								gt: new Date(plannerToday()),
								gte: new Date(start),
								lt: new Date(end),
							},
						},
					});
					if (result.count !== 1)
						throw new Error(
							"Plāns ir bloķēts vai mainīts citā logā. Atjaunojiet sarakstu.",
						);
				}
				for (const row of batch.changes) {
					await persistPlan(tx, { ...row, siteId: site.id }, site, userId);
				}
			},
			{ timeout: 30000 },
		);
		invalidate(site.id);
		return { ok: true as const };
	} catch (error) {
		return { ok: false as const, error: failure(error) };
	}
}

export async function deleteConstructionPlan(input: unknown) {
	try {
		const draft = z
			.object({
				siteId: z.string().uuid(),
				id: z.string().uuid(),
				version: z.number().int().positive(),
			})
			.strict()
			.parse(input);
		const { site } = await authorize(draft.siteId);
		const deleted = await prisma.constructionPlan.deleteMany({
			where: {
				site: { organizationId: site.organizationId },
				id: draft.id,
				siteId: draft.siteId,
				planType: "daily",
				version: draft.version,
				date: { gt: new Date(plannerToday()) },
			},
		});
		if (deleted.count !== 1)
			throw new Error(
				"Plāns ir bloķēts vai mainīts citā logā. Atjaunojiet sarakstu.",
			);
		invalidate(draft.siteId);
		return { ok: true as const };
	} catch (error) {
		return { ok: false as const, error: failure(error) };
	}
}
