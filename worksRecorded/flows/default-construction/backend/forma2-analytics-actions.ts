"use server";

import type { Prisma } from "@prisma/client";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import defaultConfig from "@/components/sitediary/configs/defaultConfig.json";
import { getDiaryFeedbackContext } from "@/flows/default-construction/backend/diary-feedback";
import { loadFimaActRecords } from "@/flows/default-construction/backend/fima-acts";
import { automaticallyAssignForma2Sources } from "@/flows/default-construction/backend/forma2-auto-assignment";
import {
	buildForma2AnalyticsView,
	DEFAULT_CONSTRUCTION_FORMA2_ANALYTICS_KEY,
	type DefaultConstructionForma2State,
	emptyDefaultConstructionForma2State,
	type Forma2ActualSource,
	type Forma2Allocation,
	type Forma2MaterialRule,
	type Forma2Position,
	type Forma2PositionKind,
	type Forma2SourceType,
	normalizeDefaultConstructionForma2State,
	normalizeForma2MaterialRuleName,
	suggestForma2Position,
} from "@/flows/default-construction/lib/forma2-analytics";
import { normalizeForma2PositionCode } from "@/flows/default-construction/lib/forma2-position-code";
import { getForma2DiaryQuantity } from "@/flows/default-construction/lib/forma2-quantities";
import {
	calculateForma2Split,
	type Forma2Split,
} from "@/flows/default-construction/lib/forma2-splits";
import {
	getDefaultConstructionForma2WorkSyncManifest,
	normalizeForma2WorkOptionKey,
} from "@/flows/default-construction/lib/forma2-work-options-manifest";
import {
	removeDefaultConstructionForma2WorkOptions,
	syncDefaultConstructionForma2WorkOptions,
} from "@/flows/default-construction/lib/forma2-work-options-sync";
import { parseDefaultConstructionQuantity } from "@/flows/default-construction/lib/quantity-plan-actual";
import {
	calculateDefaultConstructionWorkCost,
	getDefaultConstructionProductivitySettings,
	readDefaultConstructionRecordedCost,
	readDefaultConstructionRecordedHours,
} from "@/flows/default-construction/lib/site-diary-productivity-settings";
import { approvedActor } from "@/flows/sbstomme-construction/access";
import { isSbStommeAdditionalWorkUnit } from "@/flows/sbstomme-construction/additional-work-units";
import { SB_STOMME_WORK_FORM_MAX_OPTIONS } from "@/flows/sbstomme-construction/work-form";
import {
	readSbStommeWorkPlans,
	SB_STOMME_WORK_PLANS_KEY,
} from "@/flows/sbstomme-construction/work-plan";
import { isFimaDiary } from "@/lib/fima/diary-collaboration";
import { resolveFlowModuleKeyForRuntime } from "@/lib/flows/resolve-flow-module-server";
import { FLOW_MODULE_KEYS } from "@/lib/flows/types";
import { prisma } from "@/lib/utils/db";
import { requireUser } from "@/lib/utils/requireUser";
import { orgCheck } from "@/server/actions/shared-actions";
import {
	FORMA2_ACT_ASSIGNMENTS,
	FORMA2_PILOT,
	readForma2ActAssignments,
} from "../lib/forma2-act-coverage";
import {
	forma2MaterialSplitDetails,
	getForma2ClientCostDetails,
	isCompatibleMaterialPosition,
	materialPositionOptions,
} from "../lib/forma2-client-costs";
import { usesForma2DrawingQuantities } from "../lib/forma2-drawing-quantities";
import { normalizeForma2QuantityUnit } from "../lib/forma2-quantities";
import { getForma2QuantityDetails } from "../lib/forma2-results";

import {
	analyticsRoot,
	documentMetadata,
	forma2DiaryDetails,
	getCurrentForma2WorkSelections,
	getForma2DocumentState,
	isoDate,
	loadDefaultConstructionForma2Data,
	measuredQuantitiesFor,
	nonNegative,
	nullableNumber,
	readForma2Results,
	readForma2Root,
	readForma2TrackedActs,
	readStoredState,
	requireDefaultConstructionSite,
	text,
} from "./forma2-data-read";

const MAX_POSITIONS = 5000;
const MAX_ALLOCATIONS_PER_SAVE = 1000;

const additionalWorkInput = z.object({
	siteId: z.string().min(1).max(180),
	positionId: z.string().min(1).max(180).optional(),
	requestId: z.string().uuid().optional(),
	name: z.string().trim().min(1).max(180),
	unit: z.string().trim().min(1).max(40),
	plannedQuantity: z.number().finite().min(0).nullable(),
	plannedWorkCost: z.number().finite(),
	plannedMaterialCost: z.number().finite(),
	plannedMechanismCost: z.number().finite(),
	plannedTotalCost: z.number().finite(),
});

type AdditionalWorkSaveResult =
	| { position: Forma2Position }
	| { notice: "invalid-input" | "invalid-unit" | "unit-in-use" };

function normalizeKind(value: unknown): Forma2PositionKind {
	return value === "material" || value === "mechanism" ? value : "work";
}

function normalizePositions(input: Forma2Position[]) {
	if (!Array.isArray(input) || !input.length) {
		throw new Error("Forma 2 must contain at least one position");
	}
	if (input.length > MAX_POSITIONS) {
		throw new Error(
			`Forma 2 cannot contain more than ${MAX_POSITIONS} positions`,
		);
	}

	const ids = new Set<string>();
	const positions = input.map((raw, index) => {
		const id = text(raw?.id, 180);
		const name = text(raw?.name, 500);
		if (!id || !name)
			throw new Error(`Invalid Forma 2 position at row ${index + 1}`);
		if (ids.has(id)) throw new Error(`Duplicate Forma 2 position: ${id}`);
		ids.add(id);
		return {
			id,
			code: normalizeForma2PositionCode(text(raw.code, 40)),
			categoryCode: normalizeForma2PositionCode(text(raw.categoryCode, 40)),
			categoryName: text(raw.categoryName, 300),
			name,
			kind: normalizeKind(raw.kind),
			parentId: raw.parentId ? text(raw.parentId, 180) : null,
			sourceRow: Math.max(1, Math.trunc(Number(raw.sourceRow) || index + 1)),
			unit: text(raw.unit, 40),
			plannedQuantity: nullableNumber(raw.plannedQuantity),
			laborNormHoursPerUnit: nullableNumber(raw.laborNormHoursPerUnit),
			hourlyRate: nullableNumber(raw.hourlyRate),
			plannedWorkCost: nonNegative(raw.plannedWorkCost),
			plannedMaterialCost: nonNegative(raw.plannedMaterialCost),
			plannedMechanismCost: nonNegative(raw.plannedMechanismCost),
			plannedTotalCost: nonNegative(raw.plannedTotalCost),
		} satisfies Forma2Position;
	});

	positions.forEach((position) => {
		if (position.parentId && !ids.has(position.parentId)) {
			throw new Error(`Unknown parent for Forma 2 position: ${position.name}`);
		}
	});
	return positions;
}

async function getDefaultConstructionSite(siteId: string) {
	const user = await requireUser();
	const site = await orgCheck(user.id, siteId);
	if (!site) throw new Error("Site not found");
	const flowModuleKey = await resolveFlowModuleKeyForRuntime({
		organizationId: site.organizationId ?? null,
		siteId,
	});
	return {
		user,
		site,
		enabled: flowModuleKey === FLOW_MODULE_KEYS.DEFAULT_CONSTRUCTION,
	};
}

async function writeStoredState(
	siteId: string,
	state: DefaultConstructionForma2State,
	expectedDocument?: DefaultConstructionForma2State["document"],
) {
	const existing = await prisma.analytics.findUnique({
		where: { siteId },
		select: { currentWeekProgress: true },
	});
	const root = analyticsRoot(existing?.currentWeekProgress);
	const expectedRoot = structuredClone(root);
	const currentState = normalizeDefaultConstructionForma2State(
		root[DEFAULT_CONSTRUCTION_FORMA2_ANALYTICS_KEY],
	);
	if (
		expectedDocument !== undefined &&
		JSON.stringify(currentState.document) !== JSON.stringify(expectedDocument)
	) {
		throw new Error(
			"Forma 2 dati ir mainīti. Atjaunojiet lapu un mēģiniet vēlreiz.",
		);
	}
	const protectedSplits =
		currentState.document?.id === state.document?.id
			? currentState.allocations.filter((allocation) => allocation.split)
			: [];
	const protectedKeys = new Set(
		protectedSplits.map(
			(allocation) => `${allocation.sourceType}:${allocation.sourceId}`,
		),
	);
	root[DEFAULT_CONSTRUCTION_FORMA2_ANALYTICS_KEY] = {
		...state,
		allocations: [
			...state.allocations.filter(
				(allocation) =>
					!protectedKeys.has(`${allocation.sourceType}:${allocation.sourceId}`),
			),
			...protectedSplits,
		],
	};
	const jsonRoot = root as Prisma.InputJsonObject;
	if (existing?.currentWeekProgress) {
		const result = await prisma.analytics.updateMany({
			where: {
				siteId,
				currentWeekProgress: { equals: expectedRoot as Prisma.InputJsonObject },
			},
			data: { currentWeekProgress: jsonRoot },
		});
		if (result.count !== 1) {
			throw new Error(
				"Forma 2 dati ir mainīti. Atjaunojiet lapu un mēģiniet vēlreiz.",
			);
		}
		return;
	}
	await prisma.analytics.upsert({
		where: { siteId },
		create: { siteId, currentWeekProgress: jsonRoot },
		update: { currentWeekProgress: jsonRoot },
	});
}

async function writeForma2Catalog(
	tx: Prisma.TransactionClient,
	siteId: string,
	root: Record<string, unknown>,
	state: DefaultConstructionForma2State,
	config: Record<string, unknown>,
) {
	root[DEFAULT_CONSTRUCTION_FORMA2_ANALYTICS_KEY] = state;
	await tx.analytics.upsert({
		where: { siteId },
		create: {
			siteId,
			currentWeekProgress: root as Prisma.InputJsonObject,
		},
		update: { currentWeekProgress: root as Prisma.InputJsonObject },
	});
	await tx.site.update({
		where: { id: siteId },
		data: { siteDiaryRecordsMap: config as Prisma.InputJsonObject },
	});
}

function retainedForma2Allocations(
	allocations: Forma2Allocation[],
	positionIds: ReadonlySet<string>,
) {
	return allocations.filter(
		(allocation) =>
			positionIds.has(allocation.positionId) ||
			allocation.split?.parts.some((part) => positionIds.has(part.positionId)),
	);
}

function enforceSbStommeWorkLimit(positions: Forma2Position[]) {
	const selectable = positions.filter(
		(position) =>
			position.kind === "work" &&
			position.id &&
			position.name &&
			typeof position.unit === "string" &&
			position.unit.trim(),
	).length;
	if (selectable > SB_STOMME_WORK_FORM_MAX_OPTIONS)
		throw new Error(
			`WhatsApp darba izvēlnē var būt līdz ${SB_STOMME_WORK_FORM_MAX_OPTIONS} darbiem.`,
		);
}

export async function saveSbStommeForma2AdditionalWork(
	args: z.input<typeof additionalWorkInput>,
): Promise<AdditionalWorkSaveResult> {
	const parsed = additionalWorkInput.safeParse(args);
	if (!parsed.success) {
		return {
			notice: parsed.error.issues.some((issue) => issue.path[0] === "unit")
				? "invalid-unit"
				: "invalid-input",
		};
	}
	const input = parsed.data;
	if (!input.positionId && !input.requestId)
		throw new Error("Atveriet papildu darba formu vēlreiz.");
	const { id: userId } = await requireUser();
	const result = await prisma.$transaction(
		async (tx): Promise<AdditionalWorkSaveResult> => {
			const access = await approvedActor(tx, input.siteId, {
				kind: "user",
				id: userId,
			});
			if (!access || access.actor.role === "worker")
				throw new Error("Nav piekļuves papildu darbiem.");
			if (
				access.actor.role === "foreman" &&
				(input.positionId ||
					input.plannedQuantity !== null ||
					[
						input.plannedWorkCost,
						input.plannedMaterialCost,
						input.plannedMechanismCost,
						input.plannedTotalCost,
					].some((cost) => cost !== 0))
			) {
				throw new Error(
					"Papildu darbu plānu un esošās pozīcijas var labot projekta vadītājs.",
				);
			}

			const [analyticsRow, site] = await Promise.all([
				tx.analytics.findUnique({
					where: { siteId: input.siteId },
					select: { currentWeekProgress: true },
				}),
				tx.site.findFirst({
					where: { id: input.siteId, organizationId: access.organizationId },
					select: { siteDiaryRecordsMap: true },
				}),
			]);
			if (!site) throw new Error("Nav piekļuves projektam.");
			const root = analyticsRoot(analyticsRow?.currentWeekProgress);
			const existing = normalizeDefaultConstructionForma2State(
				root[DEFAULT_CONSTRUCTION_FORMA2_ANALYTICS_KEY],
			);
			const config = analyticsRoot(site.siteDiaryRecordsMap ?? defaultConfig);
			const positions = existing.document?.positions ?? [];
			const positionId = input.positionId ?? `extra:${input.requestId}`;
			const previous = positions.find(({ id }) => id === positionId);
			if ((input.positionId || previous) && !previous?.additionalWork)
				throw new Error("Papildu darbs nav atrasts.");
			if (!input.positionId && previous) return { position: previous };
			const projectUnits = positions
				.filter((position) => position.kind === "work")
				.map((position) => position.unit);
			if (!isSbStommeAdditionalWorkUnit(input.unit, projectUnits))
				return { notice: "invalid-unit" };
			const previousManifest =
				getDefaultConstructionForma2WorkSyncManifest(config);
			const previousEntry =
				previousManifest?.documentId === existing.document?.id
					? previousManifest?.entries.find(
							(entry) => entry.positionId === positionId,
						)
					: undefined;
			const previousKey = normalizeForma2WorkOptionKey(previousEntry?.work);
			const oldPlan = readSbStommeWorkPlans(config)[previousKey];
			if (!previous && positions.length >= MAX_POSITIONS)
				throw new Error(`Forma 2 var būt līdz ${MAX_POSITIONS} pozīcijām.`);

			if (
				previous &&
				normalizeForma2QuantityUnit(previous.unit) !==
					normalizeForma2QuantityUnit(input.unit)
			) {
				const used =
					existing.allocations.some(
						(allocation) =>
							allocation.positionId === positionId ||
							allocation.split?.parts.some(
								(part) => part.positionId === positionId,
							),
					) ||
					(await tx.sitediaryrecords.count({
						where: {
							siteId: input.siteId,
							OR: [
								...(previousEntry ? [{ Works: previousEntry.work }] : []),
								{
									evalMetadata: {
										path: ["sbStommeWorkForm", "positionId"],
										equals: positionId,
									},
								},
								{
									evalMetadata: {
										path: ["sbStommeManagement", "position", "positionId"],
										equals: positionId,
									},
								},
							],
						},
					})) > 0;
				if (used) return { notice: "unit-in-use" };
			}

			const number =
				Math.max(
					0,
					...positions.map(({ code }) =>
						Number(/^PD-(\d+)$/.exec(code)?.[1] ?? 0),
					),
				) + 1;
			const work: Forma2Position = {
				id: positionId,
				code: previous?.code ?? `PD-${number}`,
				categoryCode: "PD",
				categoryName: "Papildu darbi",
				name: input.name,
				kind: "work",
				parentId: null,
				sourceRow: 0,
				unit: input.unit,
				plannedQuantity: input.plannedQuantity,
				laborNormHoursPerUnit: previous?.laborNormHoursPerUnit ?? null,
				hourlyRate: previous?.hourlyRate ?? null,
				plannedWorkCost: input.plannedWorkCost,
				plannedMaterialCost: input.plannedMaterialCost,
				plannedMechanismCost: input.plannedMechanismCost,
				plannedTotalCost: input.plannedTotalCost,
				manualAssignmentOnly: true,
				additionalWork: true,
			};
			const document = {
				...(existing.document ?? {
					id: crypto.randomUUID(),
					fileName: "",
					sheetName: "",
					importedAt: "",
				}),
				positions: previous
					? positions.map((item) => (item.id === positionId ? work : item))
					: [...positions, work],
			};
			if (!previous) enforceSbStommeWorkLimit(document.positions);
			const sync = syncDefaultConstructionForma2WorkOptions({
				config,
				documentId: document.id,
				positions: document.positions,
			});
			const nextEntry = sync.manifest.entries.find(
				(entry) => entry.positionId === positionId,
			);
			const nextKey = normalizeForma2WorkOptionKey(nextEntry?.work);
			if (oldPlan && nextKey && nextKey !== previousKey) {
				sync.config.otherSettings[SB_STOMME_WORK_PLANS_KEY] = {
					...readSbStommeWorkPlans(config),
					[nextKey]: oldPlan,
				};
			}
			await writeForma2Catalog(
				tx,
				input.siteId,
				root,
				{ ...existing, document },
				sync.config,
			);
			return { position: work };
		},
		{ isolationLevel: "Serializable" },
	);
	if ("notice" in result) return result;
	revalidatePath(`/dashboard/sites/${input.siteId}/analytics`);
	revalidatePath(`/dashboard/sites/${input.siteId}/dashboard`);
	revalidatePath(`/dashboard/sites/${input.siteId}/siteDiary`);
	return result;
}

function createRuleAllocations(args: {
	sources: Forma2ActualSource[];
	rules: Forma2MaterialRule[];
	existingAllocations: Forma2Allocation[];
	includeSourceIds?: Set<string>;
}) {
	const allocatedSourceIds = new Set(
		args.existingAllocations
			.filter((allocation) => allocation.sourceType === "material")
			.map((allocation) => allocation.sourceId),
	);
	const rulesByName = new Map(
		args.rules.map((rule) => [rule.normalizedName, rule]),
	);
	const assignedAt = new Date().toISOString();
	return args.sources.flatMap((source) => {
		if (
			source.type !== "material" ||
			allocatedSourceIds.has(source.id) ||
			(args.includeSourceIds && !args.includeSourceIds.has(source.id))
		) {
			return [];
		}
		const rule = rulesByName.get(normalizeForma2MaterialRuleName(source.label));
		if (!rule) return [];
		return [
			{
				sourceType: "material" as const,
				sourceId: source.id,
				positionId: rule.positionId,
				method: "rule" as const,
				confidence: 1,
				assignedAt,
				ruleId: rule.id,
			},
		];
	});
}

export async function getDefaultConstructionForma2Dashboard(siteId: string) {
	const data = await loadDefaultConstructionForma2Data(siteId);
	const positions = data.state.document?.positions ?? [];
	return {
		siteName: data.siteName,
		state: data.state,
		view: buildForma2AnalyticsView({
			positions,
			sources: data.sources,
			allocations: data.state.allocations,
		}),
	};
}

export async function getDefaultConstructionForma2Overview(siteId: string) {
	const data = await loadDefaultConstructionForma2Data(siteId);
	const positions = data.state.document?.positions ?? [];
	const view = buildForma2AnalyticsView({
		positions,
		sources: data.sources,
		allocations: data.state.allocations,
		includeSuggestions: false,
	});
	return {
		siteName: data.siteName,
		document: documentMetadata(data.state),
		summary: view.summary,
	};
}

export async function getDefaultConstructionForma2Results(siteId: string) {
	return readForma2Results(siteId, { sbStommeAccess: "read" });
}

export async function saveDefaultConstructionForma2ActAssignments(args: {
	siteId: string;
	caseId: string;
	documentId: string;
	changes: { actKey: string; positionId: string | null }[];
}) {
	const { site: authorizedSite } = await requireDefaultConstructionSite(
		args.siteId,
	);
	const organizationId = authorizedSite.organizationId;
	const site = await prisma.site.findUnique({
		where: { id: args.siteId, organizationId },
		select: { name: true, bisCaseId: true, siteDiaryRecordsMap: true },
	});
	const bisCaseId = site?.bisCaseId;
	if (
		!organizationId ||
		!bisCaseId ||
		bisCaseId !== args.caseId ||
		!isFimaDiary(site?.siteDiaryRecordsMap)
	)
		throw new Error("BIS aktu piesaiste šajā projektā nav pieejama.");
	if (
		!Array.isArray(args.changes) ||
		args.changes.length > MAX_ALLOCATIONS_PER_SAVE
	)
		throw new Error("Pārāk daudz aktu piesaistes izmaiņu.");
	const [root, records] = await Promise.all([
		readForma2Root(args.siteId),
		loadFimaActRecords(prisma, organizationId, args.siteId),
	]);
	const { state, isDemo } = getForma2DocumentState(root, true);
	if (!state.document || state.document.id !== args.documentId)
		throw new Error("Forma 2 tāme ir mainīta. Atjaunojiet lapu.");
	const { acts } = readForma2TrackedActs(
		{
			id: args.siteId,
			name: authorizedSite.name,
			bisCaseId,
			config: site?.siteDiaryRecordsMap,
		},
		records,
		root,
	);
	const actKeys = new Set(acts.map((act) => act.key));
	const positionIds = new Set(
		state.document.positions
			.filter((position) => position.kind === "work")
			.map((position) => position.id),
	);
	const pilot = analyticsRoot(root[FORMA2_PILOT]);
	const assignments = new Map(
		readForma2ActAssignments(
			isDemo ? pilot.actCoverage : root[FORMA2_ACT_ASSIGNMENTS],
			bisCaseId,
			args.documentId,
		).map(({ actKey, positionId }) => [actKey, positionId]),
	);
	for (const { actKey, positionId } of args.changes) {
		if (
			!actKeys.has(actKey) ||
			(positionId !== null && !positionIds.has(positionId))
		)
			throw new Error("Nederīgs akts vai tāmes pozīcija.");
		if (positionId === null) assignments.delete(actKey);
		else assignments.set(actKey, positionId);
	}
	const actCoverage = {
		caseId: bisCaseId,
		documentId: args.documentId,
		assignments: [...assignments].map(([actKey, positionId]) => ({
			actKey,
			positionId,
		})),
	};
	const next = isDemo
		? { ...root, [FORMA2_PILOT]: { ...pilot, actCoverage } }
		: { ...root, [FORMA2_ACT_ASSIGNMENTS]: actCoverage };
	const result = await prisma.analytics.updateMany({
		where: {
			siteId: args.siteId,
			currentWeekProgress: { equals: root as Prisma.InputJsonObject },
		},
		data: { currentWeekProgress: next as Prisma.InputJsonObject },
	});
	if (result.count !== 1)
		throw new Error("Forma 2 dati ir mainīti. Atjaunojiet lapu.");
	return actCoverage;
}

export async function getDefaultConstructionForma2PositionQuantityDetails(args: {
	siteId: string;
	positionId: string;
}) {
	const data = await loadDefaultConstructionForma2Data(args.siteId, {
		sourceScope: "allocated",
		includeDiaryDetails: true,
		includePilot: true,
		sbStommeAccess: "read",
	});
	const view = buildForma2AnalyticsView({
		positions: data.state.document?.positions ?? [],
		sources: data.sources,
		allocations: data.state.allocations,
		includeSuggestions: false,
	});
	const position = view.resultRows.find((row) => row.id === args.positionId);
	if (!position) throw new Error("Forma 2 position was not found");
	return getForma2QuantityDetails(
		position,
		view.mappingRows,
		forma2DiaryDetails(data),
		data.usesDrawingQuantities,
	);
}

export async function getDefaultConstructionForma2PositionCostDetails(args: {
	siteId: string;
	positionId: string;
	costType: "work" | "material" | "total";
}) {
	const data = await loadDefaultConstructionForma2Data(args.siteId, {
		sourceScope: "allocated",
		sbStommeAccess: "read",
	});
	return getForma2ClientCostDetails(
		{
			positions: data.state.document?.positions ?? [],
			sources: data.sources,
			allocations: data.state.allocations,
		},
		args,
	);
}

export async function getDefaultConstructionForma2MappingPage(args: {
	siteId: string;
	page?: number;
	pageSize?: number;
	sourceType?: "all" | Forma2SourceType;
	assignment?: "all" | "assigned" | "unassigned";
	search?: string;
}) {
	await requireDefaultConstructionSite(args.siteId);
	const [state, site] = await Promise.all([
		readStoredState(args.siteId),
		prisma.site.findUnique({
			where: { id: args.siteId },
			select: { name: true, siteDiaryRecordsMap: true },
		}),
	]);
	if (!site) throw new Error("Site not found");
	const positions = state.document?.positions ?? [];
	const positionIds = new Set(positions.map((position) => position.id));
	const allocationsBySource = new Map(
		state.allocations
			.filter((allocation) => positionIds.has(allocation.positionId))
			.map((allocation) => [
				`${allocation.sourceType}:${allocation.sourceId}`,
				allocation,
			]),
	);
	const sourceType =
		args.sourceType === "work" || args.sourceType === "material"
			? args.sourceType
			: "all";
	const assignment =
		args.assignment === "assigned" || args.assignment === "all"
			? args.assignment
			: "unassigned";
	const search = text(args.search, 120);
	const allocatedWorkIds = Array.from(allocationsBySource.values())
		.filter((allocation) => allocation.sourceType === "work")
		.map((allocation) => allocation.sourceId);
	const allocatedMaterialIds = Array.from(allocationsBySource.values())
		.filter((allocation) => allocation.sourceType === "material")
		.map((allocation) => allocation.sourceId);
	const config =
		site.siteDiaryRecordsMap && typeof site.siteDiaryRecordsMap === "object"
			? (site.siteDiaryRecordsMap as Parameters<
					typeof getDefaultConstructionProductivitySettings
				>[0])
			: (defaultConfig as Parameters<
					typeof getDefaultConstructionProductivitySettings
				>[0]);
	const { positionByWorkKey, workOptions } = getCurrentForma2WorkSelections(
		config,
		state,
	);
	const workFilters: Prisma.sitediaryrecordsWhereInput[] = [];
	if (assignment === "assigned") {
		workFilters.push({
			OR: [{ id: { in: allocatedWorkIds } }, { Works: { in: workOptions } }],
		});
	} else if (assignment === "unassigned") {
		workFilters.push({
			AND: [
				{ id: { notIn: allocatedWorkIds } },
				{ Works: { notIn: workOptions } },
			],
		});
	}
	if (search) {
		workFilters.push({
			OR: [
				{ Works: { contains: search, mode: "insensitive" } },
				{ Location: { contains: search, mode: "insensitive" } },
				{ Units: { contains: search, mode: "insensitive" } },
			],
		});
	}
	const workWhere: Prisma.sitediaryrecordsWhereInput = {
		siteId: args.siteId,
		archivedAt: null,
		Works: { not: null },
		AND: workFilters,
	};
	const materialWhere: Prisma.BISmaterialRecordsWhereInput = {
		siteId: args.siteId,
		...(assignment === "assigned"
			? { id: { in: allocatedMaterialIds } }
			: assignment === "unassigned"
				? {
						OR: [
							{ id: { notIn: allocatedMaterialIds } },
							{
								id: {
									in: state.allocations
										.filter(
											(item) =>
												item.sourceType === "material" &&
												item.split &&
												item.split.parts.reduce(
													(sum, part) => sum + part.value,
													0,
												) <
													(item.split.basisTotal ?? Infinity) - 1e-8,
										)
										.map((item) => item.sourceId),
								},
							},
						],
					}
				: {}),
		...(search
			? {
					OR: [
						{ name: { contains: search, mode: "insensitive" } },
						{ invoiceNr: { contains: search, mode: "insensitive" } },
						{ supplierName: { contains: search, mode: "insensitive" } },
						{ measurementUnit: { contains: search, mode: "insensitive" } },
					],
				}
			: {}),
	};
	const [workCount, materialCount] = await Promise.all([
		sourceType === "material"
			? 0
			: prisma.sitediaryrecords.count({ where: workWhere }),
		sourceType === "work"
			? 0
			: prisma.bISmaterialRecords.count({ where: materialWhere }),
	]);
	const pageSize = Math.min(50, Math.max(10, Math.trunc(args.pageSize ?? 25)));
	const totalRows = workCount + materialCount;
	const totalPages = Math.max(1, Math.ceil(totalRows / pageSize));
	const page = Math.min(
		totalPages,
		Math.max(1, Math.trunc(Number(args.page) || 1)),
	);
	const offset = (page - 1) * pageSize;
	const workSkip = Math.min(offset, workCount);
	const workTake = Math.min(pageSize, Math.max(0, workCount - workSkip));
	const materialSkip = Math.max(0, offset - workCount);
	const materialTake = Math.min(
		pageSize - workTake,
		Math.max(0, materialCount - materialSkip),
	);
	const [workRows, materialRows] = await Promise.all([
		workTake
			? prisma.sitediaryrecords.findMany({
					where: workWhere,
					orderBy: [{ Date: "desc" }, { createdAt: "desc" }],
					skip: workSkip,
					take: workTake,
					select: {
						id: true,
						Date: true,
						Works: true,
						Location: true,
						Units: true,
						Amounts: true,
						Comments_Custom_1: true,
						TimeInvolved: true,
						evalMetadata: true,
					},
				})
			: [],
		materialTake
			? prisma.bISmaterialRecords.findMany({
					where: materialWhere,
					orderBy: [
						{ materialDate: "desc" },
						{ invoiceDate: "desc" },
						{ createdAt: "desc" },
					],
					skip: materialSkip,
					take: materialTake,
					select: {
						id: true,
						name: true,
						categoryName: true,
						costCode: true,
						quantity: true,
						measurementUnit: true,
						cost: true,
						invoiceNr: true,
						supplierName: true,
						invoiceDate: true,
						materialDate: true,
					},
				})
			: [],
	]);
	const settingsByWork = new Map(
		getDefaultConstructionProductivitySettings(config).works.map((setting) => [
			setting.work.trim().toLocaleLowerCase("lv"),
			setting,
		]),
	);
	const measured = await measuredQuantitiesFor(args.siteId, config);
	const workSources: Forma2ActualSource[] = workRows
		.filter((row) => text(row.Works))
		.map((row) => {
			const work = text(row.Works);
			const setting = settingsByWork.get(work.toLocaleLowerCase("lv"));
			const recordedHours = readDefaultConstructionRecordedHours(config, row);
			const hours =
				recordedHours === undefined
					? nullableNumber(row.TimeInvolved)
					: recordedHours;
			const unit = text(row.Units, 40);
			const drawingQuantity =
				usesForma2DrawingQuantities(config) &&
				normalizeForma2QuantityUnit(unit) === "m2";
			const quantity = drawingQuantity
				? (measured.get(row.id)?.quantity ?? null)
				: getForma2DiaryQuantity(row, config);
			const cost = calculateDefaultConstructionWorkCost({
				setting,
				unit,
				amount: quantity,
				hours,
				recordedCost: readDefaultConstructionRecordedCost(config, row),
			});
			return {
				id: row.id,
				type: "work",
				selectedPositionId:
					positionByWorkKey.get(normalizeForma2WorkOptionKey(work)) ?? null,
				label: work,
				secondaryLabel: text(row.Location),
				date: isoDate(row.Date),
				unit,
				quantity,
				reportedQuantity: parseDefaultConstructionQuantity(row.Amounts),
				...(drawingQuantity ? { quantitySource: "drawing" as const } : {}),
				...(config.otherSettings?.beginSalaryAllocation?.costSource ===
				"begin-report"
					? { costSource: "begin-report" as const }
					: {}),
				hours,
				hourlyRate: cost.hourlyRate,
				unitRate: cost.unitRate,
				costCalculationMode: cost.mode,
				actualCost: cost.actualCost,
			};
		});
	const materialSources: Forma2ActualSource[] = materialRows.map((row) => ({
		id: row.id,
		type: "material" as const,
		label:
			text(row.name) ||
			(text(row.invoiceNr)
				? `Rēķins ${text(row.invoiceNr)}`
				: "Materiālu izmaksas"),
		secondaryLabel: [
			text(row.categoryName),
			text(row.costCode),
			text(row.supplierName),
			text(row.invoiceNr),
		]
			.filter(Boolean)
			.join(" · "),
		date: isoDate(row.materialDate ?? row.invoiceDate),
		unit: text(row.measurementUnit, 40),
		quantity: nullableNumber(row.quantity),
		hours: null,
		actualCost: nullableNumber(row.cost),
	}));
	const pageSources = [...workSources, ...materialSources];
	const pageView = buildForma2AnalyticsView({
		positions,
		sources: pageSources,
		allocations: state.allocations,
	});

	return {
		siteName: site.name,
		document: documentMetadata(state),
		rows: pageView.mappingRows,
		positionOptions: positions
			.filter(
				(position) => position.kind === "work" || position.kind === "material",
			)
			.map((position) => ({
				id: position.id,
				code: position.code,
				name: position.name,
				kind: position.kind as Forma2SourceType,
				parentId: position.parentId,
				categoryName: position.categoryName,
			})),
		pagination: {
			page,
			pageSize,
			totalRows,
			totalPages,
		},
		filters: { sourceType, assignment, search: text(args.search, 120) },
	};
}

export async function saveDefaultConstructionForma2Import(args: {
	siteId: string;
	fileName: string;
	sheetName: string;
	positions: Forma2Position[];
}) {
	const { sbStomme } = await requireDefaultConstructionSite(
		args.siteId,
		"write",
	);
	const positions = normalizePositions(args.positions);
	const newDocumentId = crypto.randomUUID();
	const syncResult = await prisma.$transaction(
		async (tx) => {
			const [analyticsRow, site] = await Promise.all([
				tx.analytics.findUnique({
					where: { siteId: args.siteId },
					select: { currentWeekProgress: true },
				}),
				tx.site.findUnique({
					where: { id: args.siteId },
					select: { siteDiaryRecordsMap: true },
				}),
			]);
			if (!site) throw new Error("Site not found");
			const root = analyticsRoot(analyticsRow?.currentWeekProgress);
			const existing = normalizeDefaultConstructionForma2State(
				root[DEFAULT_CONSTRUCTION_FORMA2_ANALYTICS_KEY],
			);
			const additionalWorks = sbStomme
				? (existing.document?.positions ?? []).filter(
						({ additionalWork }) => additionalWork === true,
					)
				: [];
			const mergedPositions = [...positions, ...additionalWorks];
			if (additionalWorks.length) enforceSbStommeWorkLimit(mergedPositions);
			const positionIds = new Set(
				mergedPositions.map((position) => position.id),
			);
			if (positionIds.size !== mergedPositions.length)
				throw new Error("Importā atrasts papildu darba identifikators.");
			if (mergedPositions.length > MAX_POSITIONS)
				throw new Error(
					`Forma 2 cannot contain more than ${MAX_POSITIONS} positions`,
				);
			const documentId =
				additionalWorks.length > 0
					? existing.document?.id || newDocumentId
					: newDocumentId;
			const state: DefaultConstructionForma2State = {
				version: 1,
				document: {
					id: documentId,
					fileName: text(args.fileName, 240) || "Forma 2.xlsx",
					sheetName: text(args.sheetName, 120),
					importedAt: new Date().toISOString(),
					positions: mergedPositions,
				},
				allocations:
					sbStomme && additionalWorks.length
						? retainedForma2Allocations(existing.allocations, positionIds)
						: existing.allocations.filter((allocation) =>
								positionIds.has(allocation.positionId),
							),
				materialRules: existing.materialRules.filter((rule) =>
					positionIds.has(rule.positionId),
				),
			};
			const config =
				site.siteDiaryRecordsMap && typeof site.siteDiaryRecordsMap === "object"
					? structuredClone(site.siteDiaryRecordsMap as Record<string, any>)
					: structuredClone(defaultConfig as Record<string, any>);
			const sync = syncDefaultConstructionForma2WorkOptions({
				config,
				documentId,
				positions: mergedPositions,
			});
			await writeForma2Catalog(tx, args.siteId, root, state, sync.config);
			return sync;
		},
		{
			timeout: 15_000,
			...(sbStomme ? { isolationLevel: "Serializable" as const } : {}),
		},
	);
	revalidatePath(`/dashboard/sites/${args.siteId}/analytics`);
	revalidatePath(`/dashboard/sites/${args.siteId}/BIS`);
	revalidatePath(`/dashboard/sites/${args.siteId}/dashboard`);
	revalidatePath(`/dashboard/sites/${args.siteId}/siteDiary`);
	return {
		importedPositions: positions.length,
		importedWorks: sbStomme
			? positions.filter((position) => position.kind === "work").length
			: syncResult.importedWorks,
		addedWorks: syncResult.addedWorks,
		removedWorks: syncResult.removedWorks,
		linkedManualWorks: syncResult.linkedManualWorks,
	};
}

async function loadForma2SplitSource(
	siteId: string,
	sourceId: string,
	access: "read" | "write",
) {
	await requireDefaultConstructionSite(siteId, access);
	const [stored, row] = await Promise.all([
		prisma.analytics.findUnique({
			where: { siteId },
			select: { currentWeekProgress: true },
		}),
		prisma.bISmaterialRecords.findFirst({
			where: { id: sourceId, siteId },
			select: {
				id: true,
				name: true,
				quantity: true,
				cost: true,
				measurementUnit: true,
			},
		}),
	]);
	if (!row) throw new Error("Invoice record was not found");
	const root = analyticsRoot(stored?.currentWeekProgress);
	const state = normalizeDefaultConstructionForma2State(
		root[DEFAULT_CONSTRUCTION_FORMA2_ANALYTICS_KEY],
	);
	if (!state.document)
		throw new Error("Import Forma 2 before assigning records");
	return {
		root,
		state,
		allocation: state.allocations.find(
			(item) => item.sourceType === "material" && item.sourceId === sourceId,
		),
		source: {
			id: row.id,
			label: text(row.name),
			quantity: nullableNumber(row.quantity),
			actualCost: nullableNumber(row.cost),
			unit: text(row.measurementUnit),
		},
	};
}

export async function getDefaultConstructionForma2SplitDetails(args: {
	siteId: string;
	sourceId: string;
}) {
	const data = await loadForma2SplitSource(args.siteId, args.sourceId, "read");
	return forma2MaterialSplitDetails(
		data.source,
		data.allocation,
		data.state.document?.positions ?? [],
	);
}

export async function saveDefaultConstructionForma2Split(args: {
	siteId: string;
	sourceId: string;
	split: Forma2Split;
	expectedAllocation: string;
	expectedQuantity: number | null;
	expectedCost: number | null;
}) {
	const data = await loadForma2SplitSource(args.siteId, args.sourceId, "write");
	if (
		JSON.stringify(data.allocation ?? null) !== args.expectedAllocation ||
		data.source.quantity !== args.expectedQuantity ||
		data.source.actualCost !== args.expectedCost
	)
		throw new Error("Ieraksts ir mainījies. Atveriet sadalījumu vēlreiz.");
	const calculated = calculateForma2Split(args.split, data.source);
	const positions = new Map(
		(data.state.document?.positions ?? []).map((position) => [
			position.id,
			position,
		]),
	);
	for (const part of args.split.parts) {
		const position = positions.get(part.positionId);
		if (!position || !isCompatibleMaterialPosition(position))
			throw new Error("Forma 2 material position was not found");
	}
	const allocation: Forma2Allocation = {
		...(data.allocation?.costKind
			? { costKind: data.allocation.costKind }
			: {}),
		...(data.allocation?.basis
			? { basis: "Lietotāja mainīts izmaksu sadalījums." }
			: {}),
		sourceId: args.sourceId,
		sourceType: "material",
		positionId: args.split.parts[0].positionId,
		method: "manual",
		confidence: null,
		assignedAt: new Date().toISOString(),
		split: {
			mode: args.split.mode,
			parts: args.split.parts.map(({ positionId, value }) => ({
				positionId,
				value,
			})),
			basisTotal:
				args.split.mode === "quantity"
					? (data.source.quantity ?? 0)
					: args.split.mode === "percent"
						? 100
						: (data.source.actualCost ?? 0),
		},
	};
	const nextRoot = {
		...data.root,
		[DEFAULT_CONSTRUCTION_FORMA2_ANALYTICS_KEY]: {
			...data.state,
			allocations: [
				...data.state.allocations.filter(
					(item) =>
						item.sourceType !== "material" || item.sourceId !== args.sourceId,
				),
				allocation,
			],
		},
	};
	const result = await prisma.analytics.updateMany({
		where: {
			siteId: args.siteId,
			currentWeekProgress: { equals: data.root as Prisma.InputJsonObject },
		},
		data: { currentWeekProgress: nextRoot as Prisma.InputJsonObject },
	});
	if (result.count !== 1)
		throw new Error("Piesaistes ir mainījušās. Atveriet sadalījumu vēlreiz.");
	revalidatePath(`/dashboard/sites/${args.siteId}/analytics`);
	revalidatePath(`/dashboard/sites/${args.siteId}/BIS`);
	return calculated;
}

export async function saveDefaultConstructionForma2Allocations(args: {
	siteId: string;
	allocations: Array<{
		sourceType: Forma2SourceType;
		sourceId: string;
		positionId: string | null;
		method?: "manual" | "automatic" | "rule";
		confidence?: number | null;
		overrideJournalPosition?: boolean;
	}>;
}) {
	await requireDefaultConstructionSite(args.siteId, "write");
	if (
		!Array.isArray(args.allocations) ||
		args.allocations.length > MAX_ALLOCATIONS_PER_SAVE
	) {
		throw new Error("Too many Forma 2 allocations in one save");
	}
	const state = await readStoredState(args.siteId);
	if (!state.document)
		throw new Error("Import Forma 2 before assigning records");
	const positionsById = new Map(
		state.document.positions.map((position) => [position.id, position]),
	);
	const workIds = args.allocations
		.filter((allocation) => allocation.sourceType === "work")
		.map((allocation) => allocation.sourceId);
	const materialIds = args.allocations
		.filter((allocation) => allocation.sourceType === "material")
		.map((allocation) => allocation.sourceId);
	const [validWorkRows, validMaterialRows] = await Promise.all([
		workIds.length
			? prisma.sitediaryrecords.findMany({
					where: { siteId: args.siteId, id: { in: workIds }, archivedAt: null },
					select: { id: true },
				})
			: [],
		materialIds.length
			? prisma.bISmaterialRecords.findMany({
					where: { siteId: args.siteId, id: { in: materialIds } },
					select: { id: true },
				})
			: [],
	]);
	const validSources = new Set([
		...validWorkRows.map((row) => `work:${row.id}`),
		...validMaterialRows.map((row) => `material:${row.id}`),
	]);
	const replacements = new Map<string, Forma2Allocation | null>();

	args.allocations.forEach((allocation) => {
		if (
			state.allocations.some(
				(item) =>
					item.sourceType === allocation.sourceType &&
					item.sourceId === allocation.sourceId &&
					item.split,
			)
		)
			throw new Error(
				"Šim ierakstam ir sadalījums. Mainiet to ar ‘Rediģēt sadalījumu’.",
			);
		const sourceKey = `${allocation.sourceType}:${text(allocation.sourceId, 180)}`;
		if (!validSources.has(sourceKey))
			throw new Error("Factual record was not found");
		if (!allocation.positionId) {
			replacements.set(sourceKey, null);
			return;
		}
		const position = positionsById.get(allocation.positionId);
		if (!position) throw new Error("Forma 2 position was not found");
		const compatible =
			allocation.sourceType === "work"
				? position.kind === "work"
				: position.kind === "material" ||
					(position.kind === "work" && !position.parentId);
		if (!compatible) {
			throw new Error(
				"The factual record is not compatible with this Forma 2 position",
			);
		}
		const previous = state.allocations.find(
			(item) =>
				item.sourceType === allocation.sourceType &&
				item.sourceId === allocation.sourceId,
		);
		replacements.set(sourceKey, {
			...(allocation.sourceType === "material" && previous?.costKind
				? { costKind: previous.costKind }
				: {}),
			...(previous?.basis
				? { basis: "Lietotāja mainīta pozīcijas piesaiste." }
				: {}),
			sourceType: allocation.sourceType,
			sourceId: text(allocation.sourceId, 180),
			positionId: position.id,
			method:
				allocation.method === "automatic" || allocation.method === "rule"
					? allocation.method
					: "manual",
			confidence:
				allocation.confidence == null
					? null
					: Math.max(0, Math.min(1, Number(allocation.confidence) || 0)),
			assignedAt: new Date().toISOString(),
			...(allocation.overrideJournalPosition === true &&
			(!allocation.method || allocation.method === "manual")
				? { overrideJournalPosition: true }
				: {}),
		});
	});

	const nextAllocations = state.allocations.filter(
		(allocation) =>
			!replacements.has(`${allocation.sourceType}:${allocation.sourceId}`),
	);
	replacements.forEach((allocation) => {
		if (allocation) nextAllocations.push(allocation);
	});
	await writeStoredState(
		args.siteId,
		{
			...state,
			allocations: nextAllocations,
		},
		state.document,
	);
	revalidatePath(`/dashboard/sites/${args.siteId}/analytics`);
	revalidatePath(`/dashboard/sites/${args.siteId}/BIS`);
	revalidatePath(`/dashboard/sites/${args.siteId}/siteDiary`);
	return { savedAllocations: replacements.size };
}

export async function getDefaultConstructionForma2MaterialAssignments(args: {
	siteId: string;
	sourceIds?: string[];
}) {
	const access = await getDefaultConstructionSite(args.siteId);
	if (!access.enabled) {
		return {
			enabled: false,
			positionOptions: [],
			assignments: [],
			materialRules: [],
		};
	}
	const state = await readStoredState(args.siteId);
	if (!state.document) {
		return {
			enabled: false,
			positionOptions: [],
			assignments: [],
			materialRules: [],
		};
	}
	const sourceIds = new Set(
		(args.sourceIds ?? []).map((sourceId) => text(sourceId, 180)),
	);
	const filterBySource = Array.isArray(args.sourceIds);
	return {
		enabled: true,
		positionOptions: materialPositionOptions(state.document.positions),
		assignments: state.allocations
			.filter(
				(allocation) =>
					allocation.sourceType === "material" &&
					(!filterBySource || sourceIds.has(allocation.sourceId)),
			)
			.map((allocation) => ({
				sourceId: allocation.sourceId,
				positionId: allocation.positionId,
				splitPositionIds: allocation.split?.parts.map(
					(part) => part.positionId,
				),
				hasRemainder: Boolean(
					allocation.split &&
						allocation.split.parts.reduce((sum, part) => sum + part.value, 0) <
							(allocation.split.basisTotal ?? Infinity) - 1e-8,
				),
				method: allocation.method,
				confidence: allocation.confidence,
			})),
		materialRules: state.materialRules.map((rule) => ({
			id: rule.id,
			displayName: rule.displayName,
			positionId: rule.positionId,
			createdAt: rule.createdAt,
		})),
	};
}

export async function runDefaultConstructionForma2AutoAssignment(
	siteId: string,
) {
	const data = await loadDefaultConstructionForma2Data(siteId, {
		sbStommeAccess: "write",
	});
	const positions = data.state.document?.positions;
	if (!positions?.length)
		throw new Error("Import Forma 2 before assigning records");
	const validPositionIds = new Set(positions.map((position) => position.id));
	const ruleAllocations = createRuleAllocations({
		sources: data.sources,
		rules: data.state.materialRules.filter((rule) =>
			validPositionIds.has(rule.positionId),
		),
		existingAllocations: data.state.allocations,
	});
	const allocations = await automaticallyAssignForma2Sources({
		sources: data.sources,
		positions,
		existingAllocations: [...data.state.allocations, ...ruleAllocations],
		feedback: {
			work: await getDiaryFeedbackContext(siteId, "diary"),
			material: await getDiaryFeedbackContext(siteId, "warehouse"),
		},
	});
	const newAllocations = [...ruleAllocations, ...allocations];
	if (newAllocations.length) {
		await writeStoredState(
			siteId,
			{
				...data.state,
				allocations: [...data.state.allocations, ...newAllocations],
			},
			data.state.document,
		);
	}
	revalidatePath(`/dashboard/sites/${siteId}/analytics`);
	revalidatePath(`/dashboard/sites/${siteId}/BIS`);
	revalidatePath(`/dashboard/sites/${siteId}/siteDiary`);
	return {
		assignedRecords: newAllocations.length,
		unassignedRecords: Math.max(
			0,
			data.sources.length -
				data.state.allocations.length -
				newAllocations.length,
		),
	};
}

export async function applyDefaultConstructionForma2MaterialRules(args: {
	siteId: string;
	sourceIds?: string[];
}) {
	const access = await getDefaultConstructionSite(args.siteId);
	if (!access.enabled) return { assignedRecords: 0 };
	const state = await readStoredState(args.siteId);
	const positions = state.document?.positions ?? [];
	if (!positions.length || !state.materialRules.length) {
		return { assignedRecords: 0 };
	}
	const sourceIds = args.sourceIds?.map((sourceId) => text(sourceId, 180));
	if (sourceIds && !sourceIds.length) return { assignedRecords: 0 };
	const materialRows = await prisma.bISmaterialRecords.findMany({
		where: {
			siteId: args.siteId,
			...(sourceIds ? { id: { in: sourceIds } } : {}),
		},
		select: { id: true, name: true, invoiceNr: true },
	});
	const sources: Forma2ActualSource[] = materialRows.map((row) => ({
		id: row.id,
		type: "material",
		label: text(row.name) || `Rēķins ${text(row.invoiceNr)}`,
		secondaryLabel: "",
		date: null,
		unit: "",
		quantity: null,
		hours: null,
		actualCost: null,
	}));
	const validPositionIds = new Set(positions.map((position) => position.id));
	const allocations = createRuleAllocations({
		sources,
		rules: state.materialRules.filter((rule) =>
			validPositionIds.has(rule.positionId),
		),
		existingAllocations: state.allocations,
	});
	if (allocations.length) {
		await writeStoredState(args.siteId, {
			...state,
			allocations: [...state.allocations, ...allocations],
		});
		revalidatePath(`/dashboard/sites/${args.siteId}/analytics`);
		revalidatePath(`/dashboard/sites/${args.siteId}/BIS`);
	}
	return { assignedRecords: allocations.length };
}

export async function getDefaultConstructionForma2MaterialReviewData(
	siteId: string,
) {
	const data = await loadDefaultConstructionForma2Data(siteId);
	const positions = data.state.document?.positions ?? [];
	if (!positions.length) {
		return { enabled: false, groups: [], rules: [], positionOptions: [] };
	}
	const validPositionIds = new Set(positions.map((position) => position.id));
	const ruleAllocations = createRuleAllocations({
		sources: data.sources,
		rules: data.state.materialRules.filter((rule) =>
			validPositionIds.has(rule.positionId),
		),
		existingAllocations: data.state.allocations,
	});
	const allocations = [...data.state.allocations, ...ruleAllocations];
	if (ruleAllocations.length) {
		await writeStoredState(siteId, { ...data.state, allocations });
	}
	const allocatedMaterialIds = new Set(
		allocations
			.filter((allocation) => allocation.sourceType === "material")
			.map((allocation) => allocation.sourceId),
	);
	const groupsByName = new Map<
		string,
		{
			normalizedName: string;
			displayName: string;
			representativeSourceId: string;
			count: number;
			totalCost: number;
			units: Set<string>;
			context: string;
		}
	>();
	for (const source of data.sources) {
		if (source.type !== "material" || allocatedMaterialIds.has(source.id))
			continue;
		const normalizedName = normalizeForma2MaterialRuleName(source.label);
		if (normalizedName.length < 3) continue;
		const current = groupsByName.get(normalizedName) ?? {
			normalizedName,
			displayName: source.label,
			representativeSourceId: source.id,
			count: 0,
			totalCost: 0,
			units: new Set<string>(),
			context: source.secondaryLabel,
		};
		current.count += 1;
		current.totalCost += Number(source.actualCost ?? 0);
		if (source.unit) current.units.add(source.unit);
		groupsByName.set(normalizedName, current);
	}
	const positionsById = new Map(
		positions.map((position) => [position.id, position]),
	);
	return {
		enabled: true,
		groups: Array.from(groupsByName.values())
			.sort(
				(left, right) =>
					right.totalCost - left.totalCost ||
					right.count - left.count ||
					left.displayName.localeCompare(right.displayName, "lv"),
			)
			.slice(0, 200)
			.map((group) => ({
				...group,
				totalCost: Number(group.totalCost.toFixed(2)),
				units: Array.from(group.units).slice(0, 4),
			})),
		rules: data.state.materialRules.flatMap((rule) => {
			const position = positionsById.get(rule.positionId);
			if (!position) return [];
			return [
				{
					id: rule.id,
					displayName: rule.displayName,
					positionId: rule.positionId,
					positionLabel: `${position.code ? `${position.code} ` : ""}${position.name}`,
					createdAt: rule.createdAt,
					matchingRecords: data.sources.filter(
						(source) =>
							source.type === "material" &&
							normalizeForma2MaterialRuleName(source.label) ===
								rule.normalizedName,
					).length,
				},
			];
		}),
		positionOptions: materialPositionOptions(positions),
	};
}

export async function getDefaultConstructionForma2MaterialGroupDetails(args: {
	siteId: string;
	normalizedName: string;
}) {
	await requireDefaultConstructionSite(args.siteId);
	const normalizedName = normalizeForma2MaterialRuleName(args.normalizedName);
	if (normalizedName.length < 3) {
		throw new Error("Material group was not found");
	}
	const [state, materialRows] = await Promise.all([
		readStoredState(args.siteId),
		prisma.bISmaterialRecords.findMany({
			where: { siteId: args.siteId },
			orderBy: [
				{ materialDate: "desc" },
				{ invoiceDate: "desc" },
				{ createdAt: "desc" },
			],
			select: {
				id: true,
				name: true,
				quantity: true,
				measurementUnit: true,
				cost: true,
				invoiceNr: true,
				invoiceDate: true,
				materialDate: true,
				supplierName: true,
				categoryName: true,
				costCode: true,
			},
		}),
	]);
	const allocatedMaterialIds = new Set(
		state.allocations
			.filter((allocation) => allocation.sourceType === "material")
			.map((allocation) => allocation.sourceId),
	);
	const records = materialRows.flatMap((row) => {
		const label = text(row.name) || `Rēķins ${text(row.invoiceNr)}`;
		if (
			allocatedMaterialIds.has(row.id) ||
			normalizeForma2MaterialRuleName(label) !== normalizedName
		) {
			return [];
		}
		return [
			{
				id: row.id,
				label,
				date: isoDate(row.materialDate ?? row.invoiceDate),
				quantity: nullableNumber(row.quantity),
				unit: text(row.measurementUnit, 40),
				cost: nullableNumber(row.cost),
				supplierName: text(row.supplierName),
				invoiceNr: text(row.invoiceNr),
				categoryName: text(row.categoryName),
				costCode: text(row.costCode),
			},
		];
	});
	return {
		normalizedName,
		records,
		totalCost: Number(
			records
				.reduce((sum, record) => sum + Number(record.cost ?? 0), 0)
				.toFixed(2),
		),
	};
}

export async function saveDefaultConstructionForma2MaterialRule(args: {
	siteId: string;
	sourceId: string;
	positionId: string;
}) {
	const [data, user] = await Promise.all([
		loadDefaultConstructionForma2Data(args.siteId),
		requireUser(),
	]);
	const positions = data.state.document?.positions ?? [];
	const position = positions.find((item) => item.id === args.positionId);
	if (!position || !isCompatibleMaterialPosition(position)) {
		throw new Error("Forma 2 material position was not found");
	}
	const source = data.sources.find(
		(item) => item.type === "material" && item.id === args.sourceId,
	);
	if (!source) throw new Error("Warehouse material was not found");
	const normalizedName = normalizeForma2MaterialRuleName(source.label);
	if (normalizedName.length < 3) {
		throw new Error("Material name is too short to create a safe rule");
	}
	const previousRule = data.state.materialRules.find(
		(rule) => rule.normalizedName === normalizedName,
	);
	const rule: Forma2MaterialRule = {
		id: previousRule?.id ?? crypto.randomUUID(),
		normalizedName,
		displayName: source.label,
		positionId: position.id,
		createdAt: previousRule?.createdAt ?? new Date().toISOString(),
		createdBy: previousRule?.createdBy ?? user.id,
	};
	const matchingSources = data.sources.filter(
		(item) =>
			item.type === "material" &&
			normalizeForma2MaterialRuleName(item.label) === normalizedName,
	);
	const allocationsBySource = new Map(
		data.state.allocations
			.filter((allocation) => allocation.sourceType === "material")
			.map((allocation) => [allocation.sourceId, allocation]),
	);
	const replaceSourceIds = new Set(
		matchingSources.flatMap((item) => {
			const allocation = allocationsBySource.get(item.id);
			if (allocation?.split) return [];
			return item.id === args.sourceId || allocation?.method !== "manual"
				? [item.id]
				: [];
		}),
	);
	const assignedAt = new Date().toISOString();
	const ruleAllocations: Forma2Allocation[] = matchingSources
		.filter((item) => replaceSourceIds.has(item.id))
		.map((item) => ({
			sourceType: "material",
			sourceId: item.id,
			positionId: position.id,
			method: "rule",
			confidence: 1,
			assignedAt,
			ruleId: rule.id,
		}));
	const allocations = data.state.allocations.filter(
		(allocation) =>
			allocation.sourceType !== "material" ||
			!replaceSourceIds.has(allocation.sourceId),
	);
	await writeStoredState(args.siteId, {
		...data.state,
		allocations: [...allocations, ...ruleAllocations],
		materialRules: [
			...data.state.materialRules.filter(
				(existingRule) => existingRule.normalizedName !== normalizedName,
			),
			rule,
		],
	});
	revalidatePath(`/dashboard/sites/${args.siteId}/analytics`);
	revalidatePath(`/dashboard/sites/${args.siteId}/BIS`);
	return {
		ruleId: rule.id,
		assignedRecords: ruleAllocations.length,
		skippedManualRecords: matchingSources.length - ruleAllocations.length,
		totalCost: Number(
			matchingSources
				.filter((item) => replaceSourceIds.has(item.id))
				.reduce((sum, item) => sum + Number(item.actualCost ?? 0), 0)
				.toFixed(2),
		),
	};
}

export async function deleteDefaultConstructionForma2MaterialRule(args: {
	siteId: string;
	ruleId: string;
}) {
	await requireDefaultConstructionSite(args.siteId);
	const state = await readStoredState(args.siteId);
	const rules = state.materialRules.filter((rule) => rule.id !== args.ruleId);
	if (rules.length === state.materialRules.length) {
		throw new Error("Material rule was not found");
	}
	await writeStoredState(args.siteId, { ...state, materialRules: rules });
	revalidatePath(`/dashboard/sites/${args.siteId}/BIS`);
	return { deletedRuleId: args.ruleId };
}

export async function syncDefaultConstructionForma2WorkAssignments(args: {
	siteId: string;
	records: Array<{ id: string; work: string | null | undefined }>;
}) {
	const access = await getDefaultConstructionSite(args.siteId);
	if (!access.enabled || !args.records.length) return { syncedRecords: 0 };
	const state = await readStoredState(args.siteId);
	const positions = state.document?.positions;
	if (!positions?.length) return { syncedRecords: 0 };
	const recordIds = args.records.map((record) => text(record.id, 180));
	const existingIds = new Set(
		(
			await prisma.sitediaryrecords.findMany({
				where: { siteId: args.siteId, id: { in: recordIds }, archivedAt: null },
				select: { id: true },
			})
		).map((record) => record.id),
	);
	const replacements = new Map<string, Forma2Allocation | null>();
	for (const record of args.records) {
		const sourceId = text(record.id, 180);
		if (!existingIds.has(sourceId)) continue;
		const suggestion = suggestForma2Position(
			{
				id: sourceId,
				type: "work",
				label: text(record.work),
				secondaryLabel: "",
				date: null,
				unit: "",
				quantity: null,
				hours: null,
				actualCost: null,
			},
			positions,
		);
		replacements.set(
			sourceId,
			suggestion && suggestion.confidence >= 0.9
				? {
						sourceType: "work",
						sourceId,
						positionId: suggestion.positionId,
						method: "manual",
						confidence: suggestion.confidence,
						assignedAt: new Date().toISOString(),
					}
				: null,
		);
	}
	const allocations = state.allocations.filter(
		(allocation) =>
			allocation.sourceType !== "work" ||
			!replacements.has(allocation.sourceId),
	);
	for (const allocation of replacements.values()) {
		if (allocation) allocations.push(allocation);
	}
	await writeStoredState(args.siteId, { ...state, allocations });
	revalidatePath(`/dashboard/sites/${args.siteId}/analytics`);
	return { syncedRecords: replacements.size };
}

export async function updateDefaultConstructionForma2ContractPosition(args: {
	siteId: string;
	positionId: string;
	plannedQuantity: number | null;
	plannedWorkCost: number;
	plannedMaterialCost: number;
	plannedMechanismCost: number;
	plannedTotalCost: number;
}) {
	await requireDefaultConstructionSite(args.siteId, "write");
	const positionId = text(args.positionId, 180);
	const plannedQuantity = nullableNumber(args.plannedQuantity);
	if (
		(args.plannedQuantity != null && plannedQuantity == null) ||
		(plannedQuantity != null && plannedQuantity < 0)
	) {
		throw new Error("Contract quantity must be a non-negative number");
	}
	const contractValues = [
		args.plannedWorkCost,
		args.plannedMaterialCost,
		args.plannedMechanismCost,
		args.plannedTotalCost,
	].map(nullableNumber);
	if (contractValues.some((value) => value == null)) {
		throw new Error("Contract costs must be valid numbers");
	}
	const state = await readStoredState(args.siteId);
	if (!state.document) throw new Error("Import Forma 2 before editing it");
	const positionIndex = state.document.positions.findIndex(
		(position) => position.id === positionId,
	);
	if (positionIndex < 0) throw new Error("Forma 2 position was not found");
	const positions = [...state.document.positions];
	positions[positionIndex] = {
		...positions[positionIndex],
		plannedQuantity,
		plannedWorkCost: contractValues[0] as number,
		plannedMaterialCost: contractValues[1] as number,
		plannedMechanismCost: contractValues[2] as number,
		plannedTotalCost: contractValues[3] as number,
	};
	await writeStoredState(
		args.siteId,
		{
			...state,
			document: { ...state.document, positions },
		},
		state.document,
	);
	revalidatePath(`/dashboard/sites/${args.siteId}/analytics`);
	return { position: positions[positionIndex] };
}

export async function clearDefaultConstructionForma2Import(siteId: string) {
	const { sbStomme } = await requireDefaultConstructionSite(siteId, "delete");
	const result = await prisma.$transaction(
		async (tx) => {
			const [analyticsRow, site] = await Promise.all([
				tx.analytics.findUnique({
					where: { siteId },
					select: { currentWeekProgress: true },
				}),
				tx.site.findUnique({
					where: { id: siteId },
					select: { siteDiaryRecordsMap: true },
				}),
			]);
			if (!site) throw new Error("Site not found");
			const root = analyticsRoot(analyticsRow?.currentWeekProgress);
			const existing = normalizeDefaultConstructionForma2State(
				root[DEFAULT_CONSTRUCTION_FORMA2_ANALYTICS_KEY],
			);
			const additionalWorks = sbStomme
				? (existing.document?.positions ?? []).filter(
						({ additionalWork }) => additionalWork === true,
					)
				: [];
			let state = emptyDefaultConstructionForma2State();
			if (existing.document && additionalWorks.length) {
				const ids = new Set(additionalWorks.map(({ id }) => id));
				state = {
					...existing,
					document: {
						...existing.document,
						fileName: "",
						sheetName: "",
						importedAt: "",
						positions: additionalWorks,
					},
					allocations: retainedForma2Allocations(existing.allocations, ids),
					materialRules: existing.materialRules.filter((rule) =>
						ids.has(rule.positionId),
					),
				};
			}
			const config =
				site.siteDiaryRecordsMap && typeof site.siteDiaryRecordsMap === "object"
					? structuredClone(site.siteDiaryRecordsMap as Record<string, any>)
					: structuredClone(defaultConfig as Record<string, any>);
			const removed = state.document
				? syncDefaultConstructionForma2WorkOptions({
						config,
						documentId: state.document.id,
						positions: state.document.positions,
					})
				: removeDefaultConstructionForma2WorkOptions(config);
			await writeForma2Catalog(tx, siteId, root, state, removed.config);
			return removed;
		},
		{
			timeout: 15_000,
			...(sbStomme ? { isolationLevel: "Serializable" as const } : {}),
		},
	);
	revalidatePath(`/dashboard/sites/${siteId}/analytics`);
	revalidatePath(`/dashboard/sites/${siteId}/BIS`);
	revalidatePath(`/dashboard/sites/${siteId}/dashboard`);
	revalidatePath(`/dashboard/sites/${siteId}/siteDiary`);
	return { removedWorks: result.removedWorks };
}
