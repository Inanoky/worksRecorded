import "server-only";
import type { Prisma } from "@prisma/client";
import defaultConfig from "@/components/sitediary/configs/defaultConfig.json";
import {
	DEFAULT_CONSTRUCTION_FORMA2_ANALYTICS_KEY,
	type DefaultConstructionForma2State,
	type Forma2ActualSource,
	normalizeDefaultConstructionForma2State,
	resolveForma2PositionId,
} from "@/flows/default-construction/lib/forma2-analytics";
import {
	getForma2DiaryQuantity,
	normalizeForma2QuantityUnit,
} from "@/flows/default-construction/lib/forma2-quantities";
import {
	getDefaultConstructionForma2WorkSyncManifest,
	normalizeForma2WorkOptionKey,
} from "@/flows/default-construction/lib/forma2-work-options-manifest";
import { buildDefaultConstructionForma2LegacyWorkEntries } from "@/flows/default-construction/lib/forma2-work-options-sync";
import {
	hasDefaultConstructionQuantityProfile,
	parseDefaultConstructionQuantity,
} from "@/flows/default-construction/lib/quantity-plan-actual";
import {
	calculateDefaultConstructionWorkCost,
	getDefaultConstructionProductivitySettings,
	readDefaultConstructionRecordedCost,
	readDefaultConstructionRecordedHours,
} from "@/flows/default-construction/lib/site-diary-productivity-settings";
import { calculateDefaultConstructionManHours } from "@/flows/default-construction/lib/site-diary-summary";
import { createSbStommeDiaryCostSettingLookup } from "@/flows/sbstomme-construction/diary-cost-settings";
import {
	diaryMetadata,
	diaryRecordScope,
	diaryReviewFields,
} from "@/flows/sbstomme-construction/diary-record";
import { readSbStommeForma2Nonconformities } from "@/flows/sbstomme-construction/forma2-nonconformities";
import { sharedWorkerQuantities } from "@/flows/sbstomme-construction/shared-work";
import {
	type FimaActDiaryRecord,
	type FimaActSite,
	readFimaActWorkLinks,
	readTrackedFimaActs,
} from "@/lib/fima/act-register";
import { isFimaDiary } from "@/lib/fima/diary-collaboration";
import { prisma } from "@/lib/utils/db";
import { requireUser } from "@/lib/utils/requireUser";
import { orgCheck } from "@/server/actions/shared-actions";
import {
	FORMA2_ACT_ASSIGNMENTS,
	FORMA2_PILOT,
	type Forma2ActWorkDetails,
	readForma2ActAssignments,
} from "../lib/forma2-act-coverage";
import { forma2UnmatchedBeginSources } from "../lib/forma2-begin-sources";
import {
	readForma2DrawingQuantities,
	usesForma2DrawingQuantities,
} from "../lib/forma2-drawing-quantities";
import {
	calculateForma2Results,
	type Forma2DiaryDetails,
	type Forma2ResultsInput,
} from "../lib/forma2-results";
import {
	readSectionMappingSource,
	sectionMappingOriginalPhotos,
} from "../lib/section-mapping-source";
import { type Forma2Access, requireForma2FlowAccess } from "./forma2-access";

export function text(value: unknown, maxLength = 500) {
	return String(value ?? "")
		.replace(/\s+/g, " ")
		.trim()
		.slice(0, maxLength);
}

export function nullableNumber(value: unknown) {
	if (value == null || value === "") return null;
	const parsed = Number(value);
	return Number.isFinite(parsed) ? parsed : null;
}

export function nonNegative(value: unknown) {
	const parsed = nullableNumber(value);
	return parsed != null && parsed >= 0 ? parsed : 0;
}

export async function requireDefaultConstructionSite(
	siteId: string,
	sbStommeAccess?: Forma2Access,
) {
	const user = await requireUser();
	const site = await orgCheck(user.id, siteId);
	if (!site) throw new Error("Site not found");
	const access = await requireForma2FlowAccess(
		user.id,
		siteId,
		site.organizationId,
		sbStommeAccess,
	);
	return { user, site, ...access };
}

export function analyticsRoot(value: unknown) {
	return value && typeof value === "object" && !Array.isArray(value)
		? structuredClone(value as Record<string, unknown>)
		: {};
}

export async function readForma2Root(
	siteId: string,
	db: Pick<Prisma.TransactionClient, "analytics"> = prisma,
) {
	const row = await db.analytics.findUnique({
		where: { siteId },
		select: { currentWeekProgress: true },
	});
	return analyticsRoot(row?.currentWeekProgress);
}

export function getForma2DocumentState(
	root: Record<string, unknown>,
	allowPilot = false,
) {
	const current = normalizeDefaultConstructionForma2State(
		root[DEFAULT_CONSTRUCTION_FORMA2_ANALYTICS_KEY],
	);
	const pilot =
		allowPilot && !current.document
			? normalizeDefaultConstructionForma2State(root[FORMA2_PILOT])
			: null;
	return {
		state: pilot?.document ? pilot : current,
		isDemo: Boolean(pilot?.document),
	};
}

export async function readStoredState(siteId: string) {
	return getForma2DocumentState(await readForma2Root(siteId)).state;
}

export function readForma2TrackedActs(
	site: FimaActSite,
	records: FimaActDiaryRecord[],
	root: Record<string, unknown>,
) {
	const object = (value: unknown) =>
		value && typeof value === "object" && !Array.isArray(value)
			? (value as Record<string, unknown>)
			: {};
	const evidence = object(object(root[FORMA2_PILOT]).actEvidence);
	const snapshot = object(evidence.snapshot);
	const configured = object(
		object(object(site.config).otherSettings).fimaBisActCoverage,
	);
	const readSnapshotTime = (index: Record<string, unknown>) =>
		site.bisCaseId &&
		index.version === 1 &&
		index.caseId === site.bisCaseId &&
		Array.isArray(index.acts) &&
		typeof index.fetchedAt === "string"
			? Date.parse(index.fetchedAt)
			: Number.NaN;
	const checkedAt = readSnapshotTime(snapshot);
	const configuredAt = readSnapshotTime(configured);
	const matchesCase = Number.isFinite(checkedAt);
	const useSnapshot =
		matchesCase && (!Number.isFinite(configuredAt) || checkedAt > configuredAt);
	const acts = readTrackedFimaActs(
		useSnapshot
			? { ...site, config: { otherSettings: { fimaBisActCoverage: snapshot } } }
			: site,
		records,
	);
	const titles = new Map<string, string | null>(
		matchesCase && Array.isArray(snapshot.acts)
			? snapshot.acts.map((value) => {
					const act = object(value);
					return [
						`${text(act.collection)}/${text(act.id)}`,
						text(act.title) || null,
					] as const;
				})
			: [],
	);
	const workDetails = new Map<string, Forma2ActWorkDetails>(
		matchesCase
			? Object.entries(object(evidence.workDetails)).map(([id, value]) => {
					const details = object(value);
					return [
						id,
						{
							number: text(details.number) || null,
							unit: text(details.unit, 30) || null,
						},
					];
				})
			: [],
	);
	return {
		acts: acts.map((act) => ({
			...act,
			title: act.title ?? titles.get(act.key) ?? null,
		})),
		workDetails,
	};
}

export function isoDate(value: Date | null | undefined) {
	return value ? value.toISOString() : null;
}

export function getCurrentForma2WorkSelections(
	config: Parameters<typeof getDefaultConstructionForma2WorkSyncManifest>[0],
	state: DefaultConstructionForma2State,
) {
	const document = state.document;
	const manifest = getDefaultConstructionForma2WorkSyncManifest(config);
	if (!document) {
		return {
			positionByWorkKey: new Map<string, string>(),
			workOptions: [] as string[],
		};
	}

	const positionIds = new Set(
		document.positions.map((position) => position.id),
	);
	const legacyEntries = buildDefaultConstructionForma2LegacyWorkEntries(
		document.positions,
	);
	const manifestEntries =
		manifest?.documentId === document.id
			? manifest.entries.filter((entry) => positionIds.has(entry.positionId))
			: [];
	const entriesByWorkKey = new Map(
		legacyEntries.map((entry) => [
			normalizeForma2WorkOptionKey(entry.work),
			entry,
		]),
	);
	for (const entry of manifestEntries) {
		entriesByWorkKey.set(normalizeForma2WorkOptionKey(entry.work), entry);
	}
	const entries = Array.from(entriesByWorkKey.values());
	return {
		positionByWorkKey: new Map(
			entries.map((entry) => [
				normalizeForma2WorkOptionKey(entry.work),
				entry.positionId,
			]),
		),
		workOptions: entries.map((entry) => entry.work),
	};
}

export async function measuredQuantitiesFor(
	siteId: string,
	config: Parameters<typeof usesForma2DrawingQuantities>[0],
	includeDrawingQuantities = false,
	db: Pick<Prisma.TransactionClient, "documents"> = prisma,
) {
	if (!includeDrawingQuantities && !usesForma2DrawingQuantities(config))
		return new Map<string, { quantity: number | null; drawingIds: string[] }>();
	const documents = await db.documents.findMany({
		where: {
			siteId,
			documentType: { in: ["limeni-visual-v1", "limeni-visual-preview-v1"] },
		},
		select: {
			id: true,
			documentType: true,
			documentName: true,
			description: true,
			url: true,
			createdAt: true,
		},
	});
	return readForma2DrawingQuantities(documents);
}

type AuthorizedForma2Site = {
	siteName: string;
	siteDiaryRecordsMap: unknown;
	bisCaseId?: string | null;
	sbStommeOrganizationId?: string | null;
};

export async function loadDefaultConstructionForma2Data(
	siteId: string,
	options: {
		sourceScope?: "all" | "allocated" | "sb-stomme-diary-work";
		includeDiaryDetails?: boolean;
		includeActCoverage?: boolean;
		includePilot?: boolean;
		includeDrawingQuantities?: boolean;
		authorized?: AuthorizedForma2Site;
		root?: Record<string, unknown>;
		sbStommeAccess?: "read" | "write";
		db?: Prisma.TransactionClient;
		trace?: {
			measure<T>(phase: string, task: () => T | Promise<T>): Promise<T>;
		};
	} = {},
) {
	const db = options.db ?? prisma;
	const sbStommeDiaryWork = options.sourceScope === "sb-stomme-diary-work";
	const access = options.authorized
		? null
		: await requireDefaultConstructionSite(siteId, options.sbStommeAccess);
	const sbStommeOrganizationId =
		options.authorized?.sbStommeOrganizationId ??
		(access?.sbStomme ? access.site.organizationId : null);
	const measure = <T>(phase: string, task: () => T | Promise<T>) =>
		options.trace ? options.trace.measure(phase, task) : task();
	const sitePromise = options.authorized
		? Promise.resolve({
				name: options.authorized.siteName,
				siteDiaryRecordsMap: options.authorized.siteDiaryRecordsMap,
				bisCaseId: options.authorized.bisCaseId,
			})
		: measure("site", () =>
				db.site.findUnique({
					where: { id: siteId },
					select: { name: true, siteDiaryRecordsMap: true, bisCaseId: true },
				}),
			);
	const rootPromise = Promise.resolve(
		options.root ?? measure("state", () => readForma2Root(siteId, db)),
	);
	const statePromise =
		options.includeActCoverage || options.includePilot
			? Promise.all([rootPromise, sitePromise]).then(([root, site]) =>
					getForma2DocumentState(
						root,
						Boolean(
							!sbStommeOrganizationId &&
								site?.bisCaseId &&
								isFimaDiary(site.siteDiaryRecordsMap),
						),
					),
				)
			: rootPromise.then((root) => getForma2DocumentState(root));
	const allocatedState =
		options.sourceScope === "allocated" ? (await statePromise).state : null;
	const allocatedWorkIds = allocatedState
		? allocatedState.allocations
				.filter((allocation) => allocation.sourceType === "work")
				.map((allocation) => allocation.sourceId)
		: [];
	const allocatedMaterialIds = allocatedState
		? allocatedState.allocations
				.filter((allocation) => allocation.sourceType === "material")
				.map((allocation) => allocation.sourceId)
		: [];
	const allocatedWorkIdSet = new Set(allocatedWorkIds);
	const [{ state, isDemo }, site, workRows, materialRows, root] =
		await Promise.all([
			statePromise,
			sitePromise,
			measure("diarySources", () =>
				db.sitediaryrecords.findMany({
					where: {
						...(sbStommeOrganizationId
							? diaryRecordScope(siteId, sbStommeOrganizationId)
							: { siteId, archivedAt: null }),
						Works: { not: null },
					},
					orderBy: [{ Date: "desc" }, { createdAt: "desc" }],
					select: {
						id: true,
						BISId: options.includeActCoverage === true,
						Date: true,
						Works: true,
						Location: true,
						Units: true,
						Amounts: true,
						Comments_Custom_1: true,
						Comments: options.includeDiaryDetails === true,
						originalUserComment: options.includeDiaryDetails === true,
						Photos: options.includeDiaryDetails === true,
						TimeInvolved: true,
						WorkersInvolved: Boolean(sbStommeOrganizationId),
						evalMetadata: true,
						workerId: Boolean(sbStommeOrganizationId),
						...(sbStommeDiaryWork
							? {
									...diaryReviewFields,
									diaryNumber: true,
									Worker: { select: { name: true, surname: true } },
									User: { select: { firstName: true, lastName: true } },
								}
							: {}),
					},
				}),
			),
			sbStommeDiaryWork
				? []
				: measure("materialSources", () =>
						db.bISmaterialRecords.findMany({
							where:
								options.sourceScope === "allocated"
									? { siteId, id: { in: allocatedMaterialIds } }
									: { siteId },
							orderBy: [
								{ materialDate: "desc" },
								{ invoiceDate: "desc" },
								{ createdAt: "desc" },
							],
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
								sourcePhoto: true,
								invoiceDate: true,
								materialDate: true,
							},
						}),
					),
			rootPromise,
		]);

	if (!site) throw new Error("Site not found");
	const config =
		site.siteDiaryRecordsMap && typeof site.siteDiaryRecordsMap === "object"
			? (structuredClone(site.siteDiaryRecordsMap) as Parameters<
					typeof getDefaultConstructionProductivitySettings
				>[0])
			: (structuredClone(defaultConfig) as Parameters<
					typeof getDefaultConstructionProductivitySettings
				>[0]);
	const productivity = getDefaultConstructionProductivitySettings(config);
	const { positionByWorkKey } = getCurrentForma2WorkSelections(config, state);
	const positionsById = new Map(
		state.document?.positions.map((position) => [position.id, position]),
	);
	const additionalWorkKeyByPosition = new Map(
		[...positionByWorkKey]
			.filter(([, positionId]) => positionsById.get(positionId)?.additionalWork)
			.map(([workKey, positionId]) => [positionId, workKey]),
	);
	const sbStommeCostSettingFor = sbStommeOrganizationId
		? createSbStommeDiaryCostSettingLookup(
				productivity.works,
				positionByWorkKey,
				state.document?.id,
			)
		: null;
	const workAllocations = new Map(
		sbStommeCostSettingFor
			? state.allocations
					.filter(({ sourceType }) => sourceType === "work")
					.map((allocation) => [allocation.sourceId, allocation])
			: [],
	);
	const settingsByWork = new Map(
		productivity.works.map((setting) => [
			setting.work.trim().toLocaleLowerCase("lv"),
			setting,
		]),
	);

	const measured = await measure("drawingQuantities", () =>
		measuredQuantitiesFor(siteId, config, options.includeDrawingQuantities, db),
	);
	const quantityShares = sbStommeOrganizationId
		? sharedWorkerQuantities(workRows)
		: null;
	const workSources: Forma2ActualSource[] = workRows
		.filter((row) => text(row.Works))
		.map((row) => {
			const work = text(row.Works);
			const capture = sbStommeOrganizationId ? diaryMetadata(row) : null;
			const position =
				capture?.management?.position === undefined
					? capture?.form
					: capture.management.position;
			const selectedPositionId =
				position === undefined
					? (positionByWorkKey.get(normalizeForma2WorkOptionKey(work)) ?? null)
					: position?.documentId === state.document?.id
						? (position?.positionId ?? null)
						: null;
			const additionalWorkKey = selectedPositionId
				? additionalWorkKeyByPosition.get(selectedPositionId)
				: undefined;
			const costPositionId = sbStommeCostSettingFor
				? resolveForma2PositionId(
						{ type: "work", selectedPositionId },
						workAllocations.get(row.id),
						positionsById,
					)
				: null;
			const setting = sbStommeCostSettingFor
				? sbStommeCostSettingFor(
						work,
						costPositionId ? positionsById.get(costPositionId) : undefined,
					)
				: ((additionalWorkKey
						? settingsByWork.get(additionalWorkKey)
						: undefined) ?? settingsByWork.get(work.toLocaleLowerCase("lv")));
			const recordedHours = readDefaultConstructionRecordedHours(config, row);
			const hours =
				recordedHours !== undefined
					? recordedHours
					: sbStommeCostSettingFor
						? calculateDefaultConstructionManHours(row)
						: nullableNumber(row.TimeInvolved);
			const unit = text(row.Units, 40);
			const quantityShare = quantityShares?.get(row.id);
			const drawingQuantity =
				quantityShare === undefined &&
				usesForma2DrawingQuantities(config) &&
				normalizeForma2QuantityUnit(unit) === "m2";
			const reportedQuantity =
				quantityShare ?? parseDefaultConstructionQuantity(row.Amounts);
			const quantity = drawingQuantity
				? (measured.get(row.id)?.quantity ?? null)
				: capture?.form || capture?.management
					? reportedQuantity
					: getForma2DiaryQuantity(row, config);
			const cost = calculateDefaultConstructionWorkCost({
				setting,
				unit: sbStommeCostSettingFor ? normalizeForma2QuantityUnit(unit) : unit,
				amount: quantity,
				hours,
				recordedCost: readDefaultConstructionRecordedCost(config, row),
			});
			return {
				id: row.id,
				type: "work",
				selectedPositionId,
				label: work,
				secondaryLabel: text(row.Location),
				date: isoDate(row.Date),
				unit,
				quantity,
				reportedQuantity,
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
	const scopedWorkSources =
		options.sourceScope === "allocated"
			? workSources.filter(
					(source) =>
						Boolean(source.selectedPositionId) ||
						allocatedWorkIdSet.has(source.id),
				)
			: workSources;

	const materialSources: Forma2ActualSource[] = materialRows.map((row) => ({
		id: row.id,
		invoiceNumber: text(row.invoiceNr) || null,
		supplierName: text(row.supplierName) || null,
		invoiceLabel: [text(row.supplierName), text(row.invoiceNr)]
			.filter(Boolean)
			.join(" · "),
		invoiceUrl:
			row.sourcePhoto && /^https?:\/\//i.test(row.sourcePhoto.trim())
				? row.sourcePhoto.trim()
				: null,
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

	const caseId =
		!sbStommeOrganizationId &&
		options.includeActCoverage &&
		isFimaDiary(site.siteDiaryRecordsMap)
			? site.bisCaseId
			: null;
	const actRecords =
		caseId && state.document
			? workRows.map((row) => ({
					id: row.id,
					fimaNumber: null,
					BISId: row.BISId ?? null,
					Date: isoDate(row.Date),
					Works: row.Works,
					Works_Custom_1: null,
					Location: row.Location,
					Amounts: row.Amounts,
					Units: row.Units,
					bisStatus: null,
					metadata: row.evalMetadata,
					drafts: (row.evalMetadata as Record<string, unknown> | null)
						?.fimaBisActDraftLinks,
				}))
			: [];
	const actCoverage =
		caseId && state.document
			? {
					caseId,
					documentId: state.document.id,
					...readForma2TrackedActs(
						{
							id: siteId,
							name: site.name,
							bisCaseId: caseId,
							config: site.siteDiaryRecordsMap,
						},
						actRecords,
						root,
					),
					bisWorkIdsByRecord: new Map(
						actRecords.map((row) => [
							row.id,
							readFimaActWorkLinks(row).map((link) => link.id),
						]),
					),
					assignments: readForma2ActAssignments(
						isDemo
							? analyticsRoot(root[FORMA2_PILOT]).actCoverage
							: root[FORMA2_ACT_ASSIGNMENTS],
						caseId,
						state.document.id,
					),
				}
			: null;
	return {
		siteName: site.name,
		state,
		...(sbStommeOrganizationId
			? { nonconformities: readSbStommeForma2Nonconformities(root) }
			: {}),
		isDemo,
		demoCosts: isDemo
			? analyticsRoot(analyticsRoot(root[FORMA2_PILOT]).sampleCosts)
			: null,
		actCoverage,
		sources: [
			...scopedWorkSources,
			...materialSources,
			...(sbStommeDiaryWork ? [] : forma2UnmatchedBeginSources(config)),
		],
		diaryRecords: options.includeDiaryDetails ? workRows : [],
		sbStommeDiaryRecords: sbStommeDiaryWork ? workRows : [],
		sbStommeQuantityShares: sbStommeDiaryWork ? quantityShares : null,
		hasQuantityProfile: hasDefaultConstructionQuantityProfile(config),
		usesDrawingQuantities: usesForma2DrawingQuantities(config),
		measuredQuantities: measured,
	};
}

export function documentMetadata(state: DefaultConstructionForma2State) {
	if (!state.document) return null;
	return {
		id: state.document.id,
		fileName: state.document.fileName,
		sheetName: state.document.sheetName,
		importedAt: state.document.importedAt,
		positionCount: state.document.positions.length,
	};
}

export function forma2ResultsInput(
	data: Awaited<ReturnType<typeof loadDefaultConstructionForma2Data>>,
): Forma2ResultsInput {
	const coverage = data.actCoverage;
	return {
		siteName: data.siteName,
		document: documentMetadata(data.state),
		...(data.isDemo ? { isDemo: true } : {}),
		...(data.demoCosts ? { demoCosts: data.demoCosts } : {}),
		clientCosts: {
			positions: data.state.document?.positions ?? [],
			sources: data.sources,
			allocations: data.state.allocations,
		},
		...(data.nonconformities ? { nonconformities: data.nonconformities } : {}),
		...(data.usesDrawingQuantities
			? { quantitySource: "drawing" as const }
			: {}),
		...(coverage
			? {
					actCoverage: {
						...coverage,
						acts: coverage.acts.map(
							({ id, collection, key, title, number, status, works }) => ({
								id,
								collection,
								key,
								title,
								number,
								status,
								works,
							}),
						),
						bisWorkIdsByRecord: [...coverage.bisWorkIdsByRecord],
						workDetails: [...coverage.workDetails],
					},
				}
			: {}),
	};
}

export function forma2DiaryDetails(
	data: Awaited<ReturnType<typeof loadDefaultConstructionForma2Data>>,
): Forma2DiaryDetails {
	return Object.fromEntries(
		data.diaryRecords.map((row) => {
			const mapping = readSectionMappingSource(row.evalMetadata);
			const original = mapping ? sectionMappingOriginalPhotos(mapping) : [];
			return [
				row.id,
				{
					label: row.Works,
					secondaryLabel: row.Location,
					plannedQuantity: data.hasQuantityProfile
						? parseDefaultConstructionQuantity(row.Amounts)
						: null,
					description: row.originalUserComment || row.Comments || null,
					photos: original.length ? original : (row.Photos ?? []),
				},
			];
		}),
	);
}

export async function readForma2Results(
	siteId: string,
	options: Parameters<typeof loadDefaultConstructionForma2Data>[1] = {},
) {
	const data = await loadDefaultConstructionForma2Data(siteId, {
		sourceScope: "all",
		includeActCoverage: true,
		...options,
	});
	const calculate = () => calculateForma2Results(forma2ResultsInput(data)).data;
	return options.trace
		? options.trace.measure("calculate", calculate)
		: calculate();
}

export async function readFimaForma2Workspace(
	siteId: string,
	access: AuthorizedForma2Site,
) {
	const root = await readForma2Root(siteId);
	if (!getForma2DocumentState(root, Boolean(access.bisCaseId)).state.document) {
		return {
			input: {
				siteName: access.siteName,
				document: null,
				clientCosts: { positions: [], sources: [], allocations: [] },
			} satisfies Forma2ResultsInput,
			diary: {},
		};
	}
	const data = await loadDefaultConstructionForma2Data(siteId, {
		authorized: access,
		root,
		sourceScope: "all",
		includeActCoverage: true,
		includeDiaryDetails: true,
	});
	return { input: forma2ResultsInput(data), diary: forma2DiaryDetails(data) };
}

export async function readAuthorizedForma2Results(
	siteId: string,
	access: AuthorizedForma2Site,
	trace: { measure<T>(phase: string, task: () => T | Promise<T>): Promise<T> },
) {
	const root = await trace.measure("state", () => readForma2Root(siteId));
	const { state } = getForma2DocumentState(
		root,
		Boolean(
			!access.sbStommeOrganizationId &&
				access.bisCaseId &&
				isFimaDiary(access.siteDiaryRecordsMap),
		),
	);
	if (!state.document)
		return {
			siteName: access.siteName,
			document: null,
			resultRows: [],
			clientCosts: { positions: [], sources: [], allocations: [] },
			...(access.sbStommeOrganizationId
				? { nonconformities: readSbStommeForma2Nonconformities(root) }
				: {}),
		};
	return trace.measure("results", () =>
		readForma2Results(siteId, { authorized: access, root, trace }),
	);
}
