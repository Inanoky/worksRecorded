import {
	SB_STOMME_FORMA2_NONCONFORMITIES_KEY,
	type SbStommeForma2Nonconformity,
} from "@/flows/sbstomme-construction/forma2-nonconformities";
import { getSbStommeOwnerAccess } from "@/flows/sbstomme-construction/owner-access";
import {
	buildWorkFormCatalog,
	checkWorkForm,
} from "@/flows/sbstomme-construction/work-form";
import {
	readSbStommeWorkPlans,
	SB_STOMME_WORK_PLANS_KEY,
} from "@/flows/sbstomme-construction/work-plan";
import { DEIVIDS_ORGANIZATION_ID } from "@/lib/client-flows/constants";
import { resolveFlowModuleKeyForRuntime } from "@/lib/flows/resolve-flow-module-server";
import { prisma } from "@/lib/utils/db";
import { requireUser } from "@/lib/utils/requireUser";
import { orgCheck } from "@/server/actions/shared-actions";
import {
	DEFAULT_CONSTRUCTION_FORMA2_ANALYTICS_KEY,
	emptyDefaultConstructionForma2State,
	type Forma2Position,
	normalizeDefaultConstructionForma2State,
} from "../lib/forma2-analytics";
import * as drawingQuantities from "../lib/forma2-drawing-quantities";
import {
	getDefaultConstructionForma2WorkSyncManifest,
	normalizeForma2WorkOptionKey,
} from "../lib/forma2-work-options-manifest";
import { syncDefaultConstructionForma2WorkOptions } from "../lib/forma2-work-options-sync";
import { enableDefaultConstructionQuantityProfile } from "../lib/quantity-plan-actual";
import { loadFimaActRecords } from "./fima-acts";
import { requireForma2FlowAccess } from "./forma2-access";
import {
	clearDefaultConstructionForma2Import,
	getDefaultConstructionForma2MappingPage,
	getDefaultConstructionForma2PositionCostDetails,
	getDefaultConstructionForma2PositionQuantityDetails,
	getDefaultConstructionForma2Results,
	saveDefaultConstructionForma2ActAssignments,
	saveDefaultConstructionForma2Allocations,
	saveDefaultConstructionForma2Import,
	saveSbStommeForma2AdditionalWork,
	updateDefaultConstructionForma2ContractPosition,
} from "./forma2-analytics-actions";
import { readAuthorizedForma2Results } from "./forma2-data-read";

jest.mock("next/cache", () => ({ revalidatePath: jest.fn() }));
jest.mock("@/flows/sbstomme-construction/access", () => ({
	...jest.requireActual("@/flows/sbstomme-construction/access"),
	approvedActor: jest.fn(),
}));
jest.mock("@/flows/sbstomme-construction/owner-access", () => ({
	getSbStommeOwnerAccess: jest.fn(async () => null),
}));
jest.mock("@/lib/utils/requireUser", () => ({
	requireUser: jest.fn(async () => ({ id: "user" })),
}));
jest.mock("@/server/actions/shared-actions", () => ({ orgCheck: jest.fn() }));
jest.mock("@/lib/flows/resolve-flow-module-server", () => ({
	resolveFlowModuleKeyForRuntime: jest.fn(async () => "default-construction"),
}));
jest.mock("./forma2-auto-assignment", () => ({
	automaticallyAssignForma2Sources: jest.fn(),
}));
jest.mock("./fima-acts", () => ({ loadFimaActRecords: jest.fn() }));
jest.mock("@/lib/utils/db", () => ({
	prisma: {
		documents: { findMany: jest.fn() },
		analytics: {
			findUnique: jest.fn(),
			upsert: jest.fn(),
			updateMany: jest.fn(),
		},
		site: { findUnique: jest.fn(), findFirst: jest.fn(), update: jest.fn() },
		user: { findFirst: jest.fn() },
		sbStommeProjectMember: { findFirst: jest.fn() },
		$transaction: jest.fn(),
		sitediaryrecords: { findMany: jest.fn(), count: jest.fn() },
		bISmaterialRecords: { findMany: jest.fn(), count: jest.fn() },
	},
}));

const position: Forma2Position = {
	id: "position",
	code: "1",
	categoryCode: "",
	categoryName: "",
	name: "Floor",
	kind: "work",
	parentId: null,
	sourceRow: 1,
	unit: "m2",
	plannedQuantity: 100,
	laborNormHoursPerUnit: null,
	hourlyRate: null,
	plannedWorkCost: 100,
	plannedMaterialCost: 0,
	plannedMechanismCost: 0,
	plannedTotalCost: 100,
};
const originalStructuredClone = globalThis.structuredClone;
const nonconformity: SbStommeForma2Nonconformity = {
	id: "ed55c513-a179-4ac8-930e-73b3e853566b",
	revision: 1,
	description: "Nepareizi piestiprināts panelis",
	quantity: 2,
	unit: "gab",
	pricing: { kind: "fixed", amount: 125 },
	createdAt: "2026-12-18T10:00:00.000Z",
	updatedAt: "2026-12-18T10:00:00.000Z",
	createdBy: "manager",
	updatedBy: "manager",
};

describe("Forma 2 diary quantity loaders", () => {
	beforeAll(() => {
		globalThis.structuredClone = (value) => JSON.parse(JSON.stringify(value));
	});
	afterAll(() => {
		globalThis.structuredClone = originalStructuredClone;
	});
	beforeEach(() => {
		jest.clearAllMocks();
		jest.mocked(prisma.user.findFirst).mockResolvedValue(null);
		jest
			.mocked(prisma.site.findUnique)
			.mockResolvedValue({ name: "Site", siteDiaryRecordsMap: {} } as never);
		jest.mocked(orgCheck).mockResolvedValue({ organizationId: "org" } as never);
		jest.mocked(prisma.analytics.findUnique).mockResolvedValue({
			currentWeekProgress: {
				defaultConstructionForma2: {
					version: 1,
					document: {
						id: "document",
						fileName: "estimate.xlsx",
						sheetName: "Estimate",
						importedAt: "2026-09-01",
						positions: [position],
					},
					allocations: [
						{
							sourceId: "diary",
							sourceType: "work",
							positionId: position.id,
							method: "manual",
							confidence: null,
							assignedAt: "2026-09-01",
						},
					],
					materialRules: [],
				},
			},
		} as never);
		jest.mocked(prisma.sitediaryrecords.findMany).mockResolvedValue([
			{
				id: "diary",
				Works: "Floor",
				Date: new Date("2026-09-02"),
				Units: "m2",
				Amounts: 67,
				Comments_Custom_1: "74.67",
				Photos: ["https://example.com/diary.jpg"],
				Comments: `First line\n${"Full description. ".repeat(60)}Last line`,
				TimeInvolved: 5,
			},
		] as never);
		jest.mocked(prisma.sitediaryrecords.count).mockResolvedValue(1);
		jest.mocked(prisma.bISmaterialRecords.findMany).mockResolvedValue([]);
		jest.mocked(prisma.bISmaterialRecords.count).mockResolvedValue(0);
	});

	it("returns a verified empty Forma2 without source reads or repeated access checks", async () => {
		jest.mocked(prisma.analytics.findUnique).mockResolvedValue(null);
		const trace = { measure: jest.fn(async (_phase, task) => task()) };
		const result = await readAuthorizedForma2Results(
			"site",
			{ siteName: "Authorized site", siteDiaryRecordsMap: {} },
			trace,
		);
		expect(result).toEqual({
			siteName: "Authorized site",
			document: null,
			resultRows: [],
			clientCosts: { positions: [], sources: [], allocations: [] },
		});
		expect(prisma.analytics.findUnique).toHaveBeenCalledTimes(1);
		expect(prisma.site.findUnique).not.toHaveBeenCalled();
		expect(prisma.sitediaryrecords.findMany).not.toHaveBeenCalled();
		expect(prisma.bISmaterialRecords.findMany).not.toHaveBeenCalled();
		expect(prisma.documents.findMany).not.toHaveBeenCalled();
		expect(requireUser).not.toHaveBeenCalled();
		expect(orgCheck).not.toHaveBeenCalled();
		expect(resolveFlowModuleKeyForRuntime).not.toHaveBeenCalled();
	});

	it("returns project nonconformities even without an import and keeps them out of unrelated construction results", async () => {
		jest.mocked(prisma.analytics.findUnique).mockResolvedValue({
			currentWeekProgress: {
				[SB_STOMME_FORMA2_NONCONFORMITIES_KEY]: [nonconformity],
			},
		} as never);
		const trace = { measure: jest.fn(async (_phase, task) => task()) };
		const access = { siteName: "MyOrg", siteDiaryRecordsMap: {} };
		const sbStomme = await readAuthorizedForma2Results(
			"site",
			{ ...access, sbStommeOrganizationId: "myorg" },
			trace,
		);
		expect(sbStomme).toMatchObject({
			document: null,
			resultRows: [],
			nonconformities: [nonconformity],
		});
		const ordinary = await readAuthorizedForma2Results(
			"other-site",
			access,
			trace,
		);
		expect(ordinary).not.toHaveProperty("nonconformities");
		expect(prisma.sitediaryrecords.findMany).not.toHaveBeenCalled();
	});

	it("reads an Owner's report with organization-scoped SB Stomme diary data", async () => {
		const organizationId = DEIVIDS_ORGANIZATION_ID;
		jest.mocked(orgCheck).mockResolvedValueOnce({ organizationId } as never);
		jest.mocked(resolveFlowModuleKeyForRuntime).mockResolvedValueOnce("sbstomme-construction");
		jest.mocked(getSbStommeOwnerAccess).mockResolvedValueOnce({ organizationId });

		await getDefaultConstructionForma2Results("other-site");

		expect(getSbStommeOwnerAccess).toHaveBeenCalledWith("user", organizationId);
		expect(prisma.sitediaryrecords.findMany).toHaveBeenCalledWith(
			expect.objectContaining({
				where: expect.objectContaining({
					siteId: "other-site",
					archivedAt: null,
					OR: [{ organizationId }, { organizationId: null }],
				}),
			}),
		);
	});

	it("keeps Owner report access out of the Forma 2 write path", async () => {
		jest.mocked(resolveFlowModuleKeyForRuntime).mockResolvedValueOnce("ztc-production");

		await expect(
			requireForma2FlowAccess("user", "other-site", DEIVIDS_ORGANIZATION_ID, "write"),
		).rejects.toThrow("Forma 2 analytics is available only for Default Construction");
		expect(getSbStommeOwnerAccess).not.toHaveBeenCalled();
	});

	it("preserves imported results and measures sources while reusing authorized context", async () => {
		const expected = await getDefaultConstructionForma2Results("site");
		jest.clearAllMocks();
		const phases: string[] = [];
		const trace = {
			measure: async <T>(phase: string, task: () => T | Promise<T>) => {
				phases.push(phase);
				return task();
			},
		};
		const result = await readAuthorizedForma2Results(
			"site",
			{ siteName: "Site", siteDiaryRecordsMap: {} },
			trace,
		);
		expect(result).toEqual(expected);
		expect(prisma.analytics.findUnique).toHaveBeenCalledTimes(1);
		expect(prisma.site.findUnique).not.toHaveBeenCalled();
		expect(orgCheck).not.toHaveBeenCalled();
		expect(resolveFlowModuleKeyForRuntime).not.toHaveBeenCalled();
		expect(phases).toEqual(
			expect.arrayContaining([
				"state",
				"results",
				"diarySources",
				"materialSources",
				"drawingQuantities",
			]),
		);
	});

	it("reads the existing Forma 2 estimate and its selected SB Stomme work for an approved foreman", async () => {
		jest
			.mocked(resolveFlowModuleKeyForRuntime)
			.mockResolvedValueOnce("sbstomme-construction");
		jest
			.mocked(approvedActor)
			.mockResolvedValueOnce({
				actor: { role: "foreman", siteId: "site", userId: "user" },
				organizationId: "org",
			});
		jest
			.mocked(prisma.sitediaryrecords.findMany)
			.mockResolvedValueOnce([
				{
					id: "sb-report",
					Works: "Floor from WhatsApp",
					Units: "m2",
					Amounts: 18,
					TimeInvolved: 2,
					evalMetadata: {
						sbStommeWorkForm: {
							documentId: "document",
							positionId: "position",
						},
					},
				},
			] as never);
		const result = await getDefaultConstructionForma2Results("site");
		expect(result.document).toMatchObject({ id: "document" });
		expect(result.resultRows[0]).toMatchObject({
			id: "position",
			actualQuantity: 18,
		});
	});

	it("prices SB Stomme diary work by its selected Forma 2 position in results and cost details", async () => {
		const selected: Forma2Position = {
			...position,
			id: "columns",
			code: "2.2",
			categoryName: "HUS K / PREFAB",
			name: "Kolonnu pabetonēšana, atveidņošana",
			unit: "gab",
			plannedQuantity: 22,
			laborNormHoursPerUnit: 4 / 3,
			hourlyRate: 16,
			plannedWorkCost: 469.33,
			plannedTotalCost: 469.33,
		};
		const sameName: Forma2Position = {
			...selected,
			id: "other-columns",
			code: "2.3",
			hourlyRate: 25,
		};
		const positions = [selected, sameName];
		const { config, manifest } = syncDefaultConstructionForma2WorkOptions({
			config: {},
			documentId: "document",
			positions,
		});
		const [firstOption, secondOption] = manifest.entries;
		config.otherSettings.defaultConstructionProductivity = {
			version: 4,
			works: [
				{
					work: firstOption.work,
					unit: "gab",
					hourlyCost: 16,
					costCalculationMode: "hourly",
				},
				{ work: secondOption.work, unit: "gab", costCalculationMode: "hourly" },
			],
		};
		jest.mocked(prisma.analytics.findUnique).mockResolvedValue({
			currentWeekProgress: {
				defaultConstructionForma2: {
					version: 1,
					document: { id: "document", positions },
					allocations: [
						{
							sourceId: "other",
							sourceType: "work",
							positionId: sameName.id,
							method: "manual",
							confidence: null,
							assignedAt: "2026-12-13",
							overrideJournalPosition: true,
						},
					],
				},
			},
		} as never);
		jest.mocked(prisma.sitediaryrecords.findMany).mockResolvedValue([
			{
				id: "whatsapp",
				Works: selected.name,
				Date: new Date("2026-12-10"),
				Units: "gab",
				Amounts: 4.5,
				TimeInvolved: 6,
				WorkersInvolved: 1,
				evalMetadata: {
					sbStommeWorkForm: { documentId: "document", positionId: selected.id },
				},
			},
			{
				id: "web",
				Works: selected.name,
				Date: new Date("2026-12-11"),
				Units: "gab",
				Amounts: 4,
				TimeInvolved: 4,
				WorkersInvolved: 2,
				evalMetadata: {
					sbStommeManagement: {
						ownWork: false,
						weather: null,
						position: { documentId: "document", positionId: selected.id },
					},
				},
			},
			{
				id: "other",
				Works: sameName.name,
				Date: new Date("2026-12-12"),
				Units: "gab",
				Amounts: 1,
				TimeInvolved: 2,
				WorkersInvolved: 1,
				evalMetadata: {
					sbStommeWorkForm: { documentId: "document", positionId: selected.id },
				},
			},
		] as never);
		const result = await readAuthorizedForma2Results(
			"site",
			{
				siteName: "MyOrg",
				siteDiaryRecordsMap: config,
				sbStommeOrganizationId: "org",
			},
			{ measure: async (_phase, task) => task() },
		);
		expect(result.resultRows).toMatchObject([
			{
				id: selected.id,
				plannedWorkCost: 469.33,
				actualQuantity: 8.5,
				actualWorkCost: 224,
				assignedRecords: 2,
			},
			{ id: sameName.id, actualWorkCost: 50, assignedRecords: 1 },
		]);

		jest
			.mocked(resolveFlowModuleKeyForRuntime)
			.mockResolvedValueOnce("sbstomme-construction");
		jest.mocked(approvedActor).mockResolvedValueOnce({
			actor: { role: "foreman", siteId: "site", userId: "user" },
			organizationId: "org",
		});
		jest.mocked(prisma.site.findUnique).mockResolvedValueOnce({
			name: "MyOrg",
			siteDiaryRecordsMap: config,
		} as never);
		const details = await getDefaultConstructionForma2PositionCostDetails({
			siteId: "site",
			positionId: selected.id,
			costType: "work",
		});
		expect(details).toMatchObject({
			calculatedTotal: 224,
			assignedRecords: 2,
			pricedRecords: 2,
			records: [
				{ id: "web", hours: 8, hourlyRate: 16, actualCost: 128 },
				{ id: "whatsapp", hours: 6, hourlyRate: 16, actualCost: 96 },
			],
		});
	});

	it("keeps the approved SB Stomme diary scope when rereading Forma 2 from the project page", async () => {
		jest.mocked(prisma.analytics.findUnique).mockResolvedValueOnce({
			currentWeekProgress: {
				[DEFAULT_CONSTRUCTION_FORMA2_ANALYTICS_KEY]: {
					version: 1,
					document: {
						id: "document",
						fileName: "estimate.xlsx",
						sheetName: "Estimate",
						importedAt: "2026-09-01",
						positions: [position],
					},
					allocations: [],
					materialRules: [],
				},
				[SB_STOMME_FORMA2_NONCONFORMITIES_KEY]: [nonconformity],
			},
		} as never);
		const result = await readAuthorizedForma2Results(
			"site",
			{
				siteName: "Site",
				siteDiaryRecordsMap: {},
				sbStommeOrganizationId: DEIVIDS_ORGANIZATION_ID,
			},
			{ measure: async (_phase, task) => task() },
		);
		expect(result.document).toMatchObject({ id: "document" });
		expect(result).toHaveProperty("nonconformities", [nonconformity]);
		expect(prisma.sitediaryrecords.findMany).toHaveBeenCalledWith(
			expect.objectContaining({
				where: {
					siteId: "site",
					archivedAt: null,
					OR: [{ organizationId: DEIVIDS_ORGANIZATION_ID }, { organizationId: null }],
					Works: { not: null },
				},
				select: expect.objectContaining({ workerId: true }),
			}),
		);
		expect(prisma.site.findUnique).not.toHaveBeenCalled();
		expect(requireUser).not.toHaveBeenCalled();
	});

	it("restricts SB Stomme Forma 2 writes to approved project managers", async () => {
		const input = {
			siteId: "site",
			positionId: "position",
			plannedQuantity: 50,
			plannedWorkCost: 0,
			plannedMaterialCost: 0,
			plannedMechanismCost: 0,
			plannedTotalCost: 0,
		};
		jest
			.mocked(resolveFlowModuleKeyForRuntime)
			.mockResolvedValueOnce("sbstomme-construction");
		jest
			.mocked(approvedActor)
			.mockResolvedValueOnce({
				actor: { role: "foreman", siteId: "site", userId: "user" },
				organizationId: "org",
			});
		await expect(
			updateDefaultConstructionForma2ContractPosition(input),
		).rejects.toThrow("Nav piekļuves Forma 2 labošanai");
		expect(prisma.analytics.updateMany).not.toHaveBeenCalled();

		jest
			.mocked(resolveFlowModuleKeyForRuntime)
			.mockResolvedValueOnce("sbstomme-construction");
		jest
			.mocked(approvedActor)
			.mockResolvedValueOnce({
				actor: { role: "project_manager", siteId: "site", userId: "user" },
				organizationId: "org",
			});
		jest
			.mocked(prisma.analytics.updateMany)
			.mockResolvedValueOnce({ count: 1 });
		jest.mocked(prisma.user.findFirst).mockResolvedValueOnce({ id: "user" } as never);
		await expect(
			updateDefaultConstructionForma2ContractPosition(input),
		).resolves.toMatchObject({ position: { plannedQuantity: 50 } });
	});

	it("blocks contract edits and replacement imports for a Site manager with a project-manager grant", async () => {
		jest.mocked(resolveFlowModuleKeyForRuntime)
			.mockResolvedValueOnce("sbstomme-construction")
			.mockResolvedValueOnce("sbstomme-construction");
		const access = {
			actor: { role: "project_manager", siteId: "site", userId: "user" },
			organizationId: "org",
		} as const;
		jest.mocked(approvedActor).mockResolvedValueOnce(access).mockResolvedValueOnce(access);
		await expect(updateDefaultConstructionForma2ContractPosition({
			siteId: "site",
			positionId: position.id,
			plannedQuantity: 50,
			plannedWorkCost: 25,
			plannedMaterialCost: 0,
			plannedMechanismCost: 0,
			plannedTotalCost: 25,
		})).rejects.toThrow("Nav piekļuves Forma 2 labošanai");
		await expect(saveDefaultConstructionForma2Import({
			siteId: "site",
			fileName: "replacement.xlsx",
			sheetName: "Darbi",
			positions: [position],
		})).rejects.toThrow("Nav piekļuves Forma 2 labošanai");
		expect(prisma.user.findFirst).toHaveBeenCalledWith({
			where: { id: "user", organizationId: "org", status: "active", role: "project manager" },
			select: { id: true },
		});
		expect(prisma.analytics.updateMany).not.toHaveBeenCalled();
		expect(prisma.$transaction).not.toHaveBeenCalled();
	});

	it.each(["foreman", null] as const)("denies deleting an SB Stomme import without its project manager grant (%s)", async (role) => {
		const organizationId = DEIVIDS_ORGANIZATION_ID;
		jest.mocked(orgCheck).mockResolvedValueOnce({ organizationId } as never);
		jest.mocked(resolveFlowModuleKeyForRuntime).mockResolvedValueOnce("sbstomme-construction");
		jest.mocked(prisma.sbStommeProjectMember.findFirst).mockResolvedValueOnce(
			role ? ({ role, approvedAt: new Date(), approvedByUserId: "manager" } as never) : null,
		);

		await expect(clearDefaultConstructionForma2Import("site")).rejects.toThrow("Nav piekļuves Forma 2 dzēšanai.");
		expect(prisma.sbStommeProjectMember.findFirst).toHaveBeenCalledWith({
			where: {
				siteId: "site",
				site: { organizationId },
				userId: "user",
				workerId: null,
				user: { organizationId, status: "active" },
			},
			select: { role: true, approvedAt: true, approvedByUserId: true },
		});
		expect(getSbStommeOwnerAccess).not.toHaveBeenCalled();
		expect(prisma.$transaction).not.toHaveBeenCalled();
	});

	it("clears the estimate for an approved project manager and checks the grant again on retry", async () => {
		const organizationId = DEIVIDS_ORGANIZATION_ID;
		jest.mocked(orgCheck).mockResolvedValueOnce({ organizationId } as never).mockResolvedValueOnce({ organizationId } as never);
		jest.mocked(resolveFlowModuleKeyForRuntime)
			.mockResolvedValueOnce("sbstomme-construction")
			.mockResolvedValueOnce("sbstomme-construction");
		jest.mocked(prisma.sbStommeProjectMember.findFirst)
			.mockResolvedValueOnce({ role: "project_manager", approvedAt: new Date(), approvedByUserId: "manager" } as never)
			.mockResolvedValueOnce(null);
		jest.mocked(prisma.$transaction).mockImplementationOnce(async (run) => run(prisma));
		jest.mocked(prisma.user.findFirst).mockResolvedValueOnce({ id: "user" } as never);

		await expect(clearDefaultConstructionForma2Import("site")).resolves.toMatchObject({ removedWorks: expect.any(Number) });
		expect(prisma.analytics.upsert).toHaveBeenCalledWith(
			expect.objectContaining({
				where: { siteId: "site" },
				update: {
					currentWeekProgress: {
						[DEFAULT_CONSTRUCTION_FORMA2_ANALYTICS_KEY]: emptyDefaultConstructionForma2State(),
					},
				},
			}),
		);
		expect(prisma.site.update).toHaveBeenCalledWith(expect.objectContaining({ where: { id: "site" } }));
		await expect(clearDefaultConstructionForma2Import("site")).rejects.toThrow("Nav piekļuves Forma 2 dzēšanai.");
		expect(prisma.$transaction).toHaveBeenCalledTimes(1);
	});

	it.each(["granted", "owner"] as const)(
		"blocks deletion for a Site manager with %s project-manager access",
		async (kind) => {
			jest.mocked(resolveFlowModuleKeyForRuntime).mockResolvedValueOnce("sbstomme-construction");
			jest.mocked(prisma.sbStommeProjectMember.findFirst).mockResolvedValueOnce(
				kind === "granted" ? {
					role: "project_manager",
					approvedAt: new Date(),
					approvedByUserId: "manager",
				} as never : null,
			);
			if (kind === "owner") {
				jest.mocked(prisma.site.findFirst).mockResolvedValueOnce({ id: "site" } as never);
			}
			await expect(clearDefaultConstructionForma2Import("site")).rejects.toThrow(
				"Nav piekļuves Forma 2 dzēšanai",
			);
			expect(prisma.$transaction).not.toHaveBeenCalled();
		},
	);

	it.each(["foreman", "project_manager"] as const)(
		"creates an additional position as %s without an import and makes it selectable in WhatsApp",
		async (role) => {
			const access = {
				actor: { role, siteId: "site", userId: "user" },
				organizationId: "org",
			} as const;
			jest
				.mocked(approvedActor)
				.mockResolvedValueOnce(access)
				.mockResolvedValueOnce(access);
			const siteConfig = {
				siteDiaryRecordsMap: {
					Location: { DropDownOptions: { floor: "1. stāvs" } },
				},
			} as never;
			jest
				.mocked(prisma.site.findFirst)
				.mockResolvedValueOnce(siteConfig)
				.mockResolvedValueOnce(siteConfig);
			jest.mocked(prisma.analytics.findUnique).mockResolvedValueOnce(null);
			jest
				.mocked(prisma.$transaction)
				.mockImplementationOnce(async (run) => run(prisma));
			const input = {
				siteId: "site",
				requestId: "02f00dad-bdb1-44d1-b281-86e4c381553c",
				name: "Papildu paneļu izzāģēšana",
				unit: "m²",
				plannedQuantity: null,
				plannedWorkCost: 0,
				plannedMaterialCost: 0,
				plannedMechanismCost: 0,
				plannedTotalCost: 0,
			};
			const created = await saveSbStommeForma2AdditionalWork(input);
			if ("notice" in created) throw new Error(created.notice);
			expect(created.position).toMatchObject({
				additionalWork: true,
				manualAssignmentOnly: true,
				kind: "work",
				categoryName: "Papildu darbi",
				name: input.name,
				unit: input.unit,
				plannedQuantity: null,
			});
			const root = jest.mocked(prisma.analytics.upsert).mock.calls.at(-1)?.[0]
				.update.currentWeekProgress as Record<string, unknown>;
			const config = jest.mocked(prisma.site.update).mock.calls.at(-1)?.[0].data
				.siteDiaryRecordsMap as Record<string, unknown>;
			const state = normalizeDefaultConstructionForma2State(
				root[DEFAULT_CONSTRUCTION_FORMA2_ANALYTICS_KEY],
			);
			expect(state.document?.positions).toEqual([created.position]);
			const syncedEntry = getDefaultConstructionForma2WorkSyncManifest(
				config,
			)?.entries.find(({ positionId }) => positionId === created.position.id);
			expect(syncedEntry).toMatchObject({ unit: "m²" });
			expect(
				Object.values(
					(config.Works as { DropDownOptions: Record<string, string> })
						.DropDownOptions,
				),
			).toContain(syncedEntry?.work);
			const catalog = buildWorkFormCatalog({
				name: "MyOrg",
				analytics: root,
				siteDiaryRecordsMap: config,
			});
			if (!catalog) throw new Error("Missing WhatsApp catalog");
			const work = catalog.work.find(
				({ positionId }) => positionId === created.position.id,
			);
			if (!work) throw new Error("Missing additional work");
			const report = {
				work_date: "2026-12-15",
				work: work.option.id,
				location: catalog.locations[0].option.id,
				duration_choice: "120",
				quantity_kind: "units",
				quantity: "7.5",
			};
			expect(checkWorkForm(catalog, report)).toMatchObject({
				submission: {
					positionId: created.position.id,
					quantity: 7.5,
					minutes: 120,
					work: input.name,
				},
			});
			expect(
				checkWorkForm(catalog, {
					...report,
					quantity_kind: "percent",
					quantity: "10",
				}),
			).toHaveProperty("error");

			jest
				.mocked(prisma.analytics.findUnique)
				.mockResolvedValueOnce({ currentWeekProgress: root } as never);
			jest
				.mocked(prisma.$transaction)
				.mockImplementationOnce(async (run) => run(prisma));
			await expect(
				saveSbStommeForma2AdditionalWork(input),
			).resolves.toMatchObject({ position: created.position });
			expect(prisma.analytics.upsert).toHaveBeenCalledTimes(1);
		},
	);

	it("preserves manually created positions and their document reference on import replacement and deletion", async () => {
		const organizationId = DEIVIDS_ORGANIZATION_ID;
		const extra: Forma2Position = {
			...position,
			id: "extra:02f00dad-bdb1-44d1-b281-86e4c381553c",
			code: "PD-1",
			categoryCode: "PD",
			categoryName: "Papildu darbi",
			name: "Papildu darbs",
			additionalWork: true,
			manualAssignmentOnly: true,
		};
		const allocation = {
			sourceType: "work",
			sourceId: "extra-record",
			positionId: extra.id,
			method: "manual",
			confidence: null,
			assignedAt: "2026-12-15",
		};
		const root = {
			[SB_STOMME_FORMA2_NONCONFORMITIES_KEY]: [nonconformity],
			[DEFAULT_CONSTRUCTION_FORMA2_ANALYTICS_KEY]: {
				version: 1,
				document: {
					id: "document",
					fileName: "estimate.xlsx",
					sheetName: "Estimate",
					importedAt: "2026-09-01",
					positions: [position, extra],
				},
				allocations: [allocation],
				materialRules: [],
			},
		};
		jest.mocked(orgCheck).mockResolvedValue({ organizationId } as never);
		jest
			.mocked(resolveFlowModuleKeyForRuntime)
			.mockResolvedValueOnce("sbstomme-construction")
			.mockResolvedValueOnce("sbstomme-construction");
		jest.mocked(approvedActor).mockResolvedValueOnce({
			actor: { role: "project_manager", siteId: "site", userId: "user" },
			organizationId,
		});
		jest.mocked(prisma.user.findFirst).mockResolvedValue({ id: "user" } as never);
		jest
			.mocked(prisma.analytics.findUnique)
			.mockResolvedValueOnce({ currentWeekProgress: root } as never);
		jest
			.mocked(prisma.$transaction)
			.mockImplementationOnce(async (run) => run(prisma));
		const replacement = {
			...position,
			id: "replacement",
			name: "New imported work",
		};
		await saveDefaultConstructionForma2Import({
			siteId: "site",
			positions: [replacement],
			fileName: "new.xlsx",
			sheetName: "Darbi",
		});
		const replacedRoot = jest
			.mocked(prisma.analytics.upsert)
			.mock.calls.at(-1)?.[0].update.currentWeekProgress as Record<
			string,
			unknown
		>;
		expect(replacedRoot[SB_STOMME_FORMA2_NONCONFORMITIES_KEY]).toEqual([
			nonconformity,
		]);
		expect(
			normalizeDefaultConstructionForma2State(
				replacedRoot[DEFAULT_CONSTRUCTION_FORMA2_ANALYTICS_KEY],
			),
		).toMatchObject({
			document: { id: "document", positions: [replacement, extra] },
			allocations: [allocation],
		});

		jest.mocked(prisma.sbStommeProjectMember.findFirst).mockResolvedValueOnce({
			role: "project_manager",
			approvedAt: new Date(),
			approvedByUserId: "manager",
		} as never);
		jest
			.mocked(prisma.analytics.findUnique)
			.mockResolvedValueOnce({ currentWeekProgress: replacedRoot } as never);
		jest
			.mocked(prisma.$transaction)
			.mockImplementationOnce(async (run) => run(prisma));
		await clearDefaultConstructionForma2Import("site");
		const clearedRoot = jest
			.mocked(prisma.analytics.upsert)
			.mock.calls.at(-1)?.[0].update.currentWeekProgress as Record<
			string,
			unknown
		>;
		expect(clearedRoot[SB_STOMME_FORMA2_NONCONFORMITIES_KEY]).toEqual([
			nonconformity,
		]);
		expect(
			normalizeDefaultConstructionForma2State(
				clearedRoot[DEFAULT_CONSTRUCTION_FORMA2_ANALYTICS_KEY],
			),
		).toMatchObject({
			document: { id: "document", fileName: "", positions: [extra] },
			allocations: [allocation],
		});
	});

	it.each(["worker", null] as const)(
		"denies creating additional work without an approved manager (%s)",
		async (role) => {
			jest.mocked(approvedActor).mockResolvedValueOnce(
				role
					? {
							actor: { role, siteId: "site", workerId: "worker" },
							organizationId: "org",
						}
					: null,
			);
			jest
				.mocked(prisma.$transaction)
				.mockImplementationOnce(async (run) => run(prisma));
			await expect(
				saveSbStommeForma2AdditionalWork({
					siteId: "site",
					requestId: "02f00dad-bdb1-44d1-b281-86e4c381553c",
					name: "Papildu darbs",
					unit: "m²",
					plannedQuantity: null,
					plannedWorkCost: 0,
					plannedMaterialCost: 0,
					plannedMechanismCost: 0,
					plannedTotalCost: 0,
				}),
			).rejects.toThrow("Nav piekļuves");
			expect(prisma.analytics.upsert).not.toHaveBeenCalled();
			expect(prisma.site.update).not.toHaveBeenCalled();
		},
	);

	it("rejects editing an imported position through the additional-work action", async () => {
			jest.mocked(approvedActor).mockResolvedValueOnce({
				actor: { role: "foreman", siteId: "site", userId: "user" },
				organizationId: "org",
			});
			jest.mocked(prisma.site.findFirst).mockResolvedValueOnce({ siteDiaryRecordsMap: {} } as never);
			jest
				.mocked(prisma.$transaction)
				.mockImplementationOnce(async (run) => run(prisma));
			await expect(
				saveSbStommeForma2AdditionalWork({
					siteId: "site",
					positionId: position.id,
					name: "Papildu darbs",
					unit: "m²",
					plannedQuantity: null,
					plannedWorkCost: 0,
					plannedMaterialCost: 0,
					plannedMechanismCost: 0,
					plannedTotalCost: 0,
				}),
			).rejects.toThrow("Papildu darbs nav atrasts");
			expect(prisma.analytics.upsert).not.toHaveBeenCalled();
			expect(prisma.site.update).not.toHaveBeenCalled();
	});

	it.each(["foreman", "project_manager"] as const)("keeps the existing estimate and work plan when a %s adds and renames an additional position", async (role) => {
		const access = {
			actor: { role, siteId: "site", userId: "user" },
			organizationId: "org",
		} as const;
		const input = {
			siteId: "site",
			requestId: "02f00dad-bdb1-44d1-b281-86e4c381553c",
			name: "Papildu darbs",
			unit: "m2",
			plannedQuantity: 10,
			plannedWorkCost: 100,
			plannedMaterialCost: 0,
			plannedMechanismCost: 0,
			plannedTotalCost: 100,
		};
		jest
			.mocked(approvedActor)
			.mockResolvedValueOnce(access)
			.mockResolvedValueOnce(access)
			.mockResolvedValueOnce(access);
		jest
			.mocked(prisma.site.findFirst)
			.mockResolvedValueOnce({ siteDiaryRecordsMap: {} } as never);
		jest
			.mocked(prisma.$transaction)
			.mockImplementationOnce(async (run) => run(prisma));
		const created = await saveSbStommeForma2AdditionalWork(input);
		if ("notice" in created) throw new Error(created.notice);
		const extra = created.position;
		const root = jest.mocked(prisma.analytics.upsert).mock.calls.at(-1)?.[0]
			.update.currentWeekProgress as Record<string, unknown>;
		expect(
			normalizeDefaultConstructionForma2State(
				root[DEFAULT_CONSTRUCTION_FORMA2_ANALYTICS_KEY],
			).document,
		).toMatchObject({ id: "document", positions: [position, extra] });
		const config = jest.mocked(prisma.site.update).mock.calls.at(-1)?.[0].data
			.siteDiaryRecordsMap as Record<string, unknown> & {
			otherSettings: Record<string, unknown>;
		};
		const oldWork = getDefaultConstructionForma2WorkSyncManifest(
			config,
		)?.entries.find(({ positionId }) => positionId === extra.id)?.work;
		const plan = { laborNormHoursPerUnit: 1.5, hourlyCost: 20 };
		config.otherSettings[SB_STOMME_WORK_PLANS_KEY] = {
			[normalizeForma2WorkOptionKey(oldWork)]: plan,
		};
		jest
			.mocked(prisma.analytics.findUnique)
			.mockResolvedValueOnce({ currentWeekProgress: root } as never);
		jest
			.mocked(prisma.site.findFirst)
			.mockResolvedValueOnce({ siteDiaryRecordsMap: config } as never);
		jest
			.mocked(prisma.$transaction)
			.mockImplementationOnce(async (run) => run(prisma));
		const edited = await saveSbStommeForma2AdditionalWork({
			...input,
			positionId: extra.id,
			name: "Precizēts darbs",
			plannedQuantity: 12,
		});
		if ("notice" in edited) throw new Error(edited.notice);
		expect(edited.position).toMatchObject({
			id: extra.id,
			code: extra.code,
			name: "Precizēts darbs",
			plannedQuantity: 12,
		});
		const updatedRoot = jest
			.mocked(prisma.analytics.upsert)
			.mock.calls.at(-1)?.[0].update.currentWeekProgress as Record<
			string,
			unknown
		>;
		expect(
			normalizeDefaultConstructionForma2State(
				updatedRoot[DEFAULT_CONSTRUCTION_FORMA2_ANALYTICS_KEY],
			).document,
		).toMatchObject({ id: "document", positions: [position, edited.position] });
		const updatedConfig = jest.mocked(prisma.site.update).mock.calls.at(-1)?.[0]
			.data.siteDiaryRecordsMap as Record<string, unknown>;
		const newWork = getDefaultConstructionForma2WorkSyncManifest(
			updatedConfig,
		)?.entries.find(({ positionId }) => positionId === extra.id)?.work;
		expect(
			readSbStommeWorkPlans(updatedConfig)[
				normalizeForma2WorkOptionKey(newWork)
			],
		).toEqual(plan);

		jest
			.mocked(prisma.analytics.findUnique)
			.mockResolvedValueOnce({ currentWeekProgress: updatedRoot } as never);
		jest
			.mocked(prisma.site.findFirst)
			.mockResolvedValueOnce({ siteDiaryRecordsMap: updatedConfig } as never);
		jest.mocked(prisma.sitediaryrecords.count).mockResolvedValueOnce(1);
		jest
			.mocked(prisma.$transaction)
			.mockImplementationOnce(async (run) => run(prisma));
		await expect(
			saveSbStommeForma2AdditionalWork({
				...input,
				positionId: extra.id,
				unit: "gab",
			}),
		).resolves.toEqual({ notice: "unit-in-use" });
		expect(prisma.analytics.upsert).toHaveBeenCalledTimes(2);
	});

	it("rejects an unknown or blank unit without writing an additional work", async () => {
		jest.mocked(approvedActor).mockResolvedValueOnce({
			actor: { role: "project_manager", siteId: "site", userId: "user" },
			organizationId: "org",
		});
		jest.mocked(prisma.site.findFirst).mockResolvedValueOnce({
			siteDiaryRecordsMap: {},
		} as never);
		jest
			.mocked(prisma.$transaction)
			.mockImplementationOnce(async (run) => run(prisma));
		const input = {
			siteId: "site",
			requestId: "02f00dad-bdb1-44d1-b281-86e4c381553c",
			name: "Papildu darbs",
			plannedQuantity: null,
			plannedWorkCost: 0,
			plannedMaterialCost: 0,
			plannedMechanismCost: 0,
			plannedTotalCost: 0,
		};
		await expect(
			saveSbStommeForma2AdditionalWork({ ...input, unit: "unknown unit" }),
		).resolves.toEqual({ notice: "invalid-unit" });
		await expect(
			saveSbStommeForma2AdditionalWork({ ...input, unit: " " }),
		).resolves.toEqual({ notice: "invalid-unit" });
		expect(prisma.analytics.upsert).not.toHaveBeenCalled();
		expect(prisma.site.update).not.toHaveBeenCalled();
	});

	it.each([
		{ unit: "elements", allowed: true },
		{ unit: "tim", allowed: true },
		{ unit: "m²", allowed: true },
		{ unit: "unknown unit", allowed: false },
	])(
		"edits an unrecorded additional work with unit $unit",
		async ({ unit, allowed }) => {
			const extra: Forma2Position = {
				...position,
				id: "extra:existing",
				code: "PD-1",
				unit: "elements",
				additionalWork: true,
			};
			jest.mocked(approvedActor).mockResolvedValueOnce({
				actor: { role: "project_manager", siteId: "site", userId: "user" },
				organizationId: "org",
			});
			jest.mocked(prisma.site.findFirst).mockResolvedValueOnce({
				siteDiaryRecordsMap: {},
			} as never);
			jest.mocked(prisma.analytics.findUnique).mockResolvedValueOnce({
				currentWeekProgress: {
					[DEFAULT_CONSTRUCTION_FORMA2_ANALYTICS_KEY]: {
						document: {
							id: "document",
							positions: [{ ...position, unit: "tim" }, extra],
						},
						allocations: [],
					},
				},
			} as never);
			jest.mocked(prisma.sitediaryrecords.count).mockResolvedValue(0);
			jest
				.mocked(prisma.$transaction)
				.mockImplementationOnce(async (run) => run(prisma));
			const result = await saveSbStommeForma2AdditionalWork({
				siteId: "site",
				positionId: extra.id,
				name: "Precizēts darbs",
				unit,
				plannedQuantity: 10,
				plannedWorkCost: 100,
				plannedMaterialCost: 0,
				plannedMechanismCost: 0,
				plannedTotalCost: 100,
			});
			if (allowed) {
				expect(result).toMatchObject({ position: { id: extra.id, unit } });
				expect(prisma.analytics.upsert).toHaveBeenCalledTimes(1);
			} else {
				expect(result).toEqual({ notice: "invalid-unit" });
				expect(prisma.analytics.upsert).not.toHaveBeenCalled();
				expect(prisma.site.update).not.toHaveBeenCalled();
			}
		},
	);

	it.each(["whatsapp", "legacy diary"] as const)(
		"calculates quantities and configured labour costs for an extra position selected through %s",
		async (source) => {
			const extra: Forma2Position = {
				...position,
				id: "extra",
				code: "PD-1",
				categoryName: "Papildu darbi",
				name: "Papildu darbs",
				additionalWork: true,
				manualAssignmentOnly: true,
				laborNormHoursPerUnit: 1,
				hourlyRate: 20,
			};
			const root = {
				[DEFAULT_CONSTRUCTION_FORMA2_ANALYTICS_KEY]: {
					document: {
						id: "document",
						fileName: "",
						sheetName: "",
						importedAt: "",
						positions: [extra],
					},
				},
			};
			const { config, manifest } = syncDefaultConstructionForma2WorkOptions({
				config: {},
				documentId: "document",
				positions: [extra],
			});
			jest
				.mocked(prisma.analytics.findUnique)
				.mockResolvedValueOnce({ currentWeekProgress: root } as never);
			jest.mocked(prisma.sitediaryrecords.findMany).mockResolvedValueOnce([
				{
					id: "extra-record",
					Works: source === "whatsapp" ? extra.name : manifest.entries[0].work,
					Date: new Date("2026-12-15"),
					Location: "1. stāvs",
					workerId: source === "whatsapp" ? "worker" : null,
					Amounts: 4,
					Units: "m2",
					TimeInvolved: 2,
					evalMetadata:
						source === "whatsapp"
							? {
									sbStommeWorkForm: {
										documentId: "document",
										positionId: extra.id,
										quantityKind: "units",
									},
								}
							: null,
				},
			] as never);
			const data = await readAuthorizedForma2Results(
				"site",
				{
					siteName: "MyOrg",
					siteDiaryRecordsMap: config,
					sbStommeOrganizationId: "org",
				},
				{ measure: async (_phase, task) => task() },
			);
			expect(data.resultRows).toEqual([
				expect.objectContaining({
					id: extra.id,
					actualQuantity: 4,
					actualWorkCost: 80,
					assignedRecords: 1,
				}),
			]);
		},
	);

	it("keeps the existing WhatsApp catalog available when it already contains 200 works", async () => {
		jest.mocked(approvedActor).mockResolvedValueOnce({
			actor: { role: "project_manager", siteId: "site", userId: "user" },
			organizationId: "org",
		});
		jest
			.mocked(prisma.site.findFirst)
			.mockResolvedValueOnce({ siteDiaryRecordsMap: {} } as never);
		jest.mocked(prisma.analytics.findUnique).mockResolvedValueOnce({
			currentWeekProgress: {
				[DEFAULT_CONSTRUCTION_FORMA2_ANALYTICS_KEY]: {
					document: {
						id: "document",
						positions: Array.from({ length: 200 }, (_, index) => ({
							...position,
							id: `work-${index}`,
						})),
					},
				},
			},
		} as never);
		jest
			.mocked(prisma.$transaction)
			.mockImplementationOnce(async (run) => run(prisma));
		await expect(
			saveSbStommeForma2AdditionalWork({
				siteId: "site",
				requestId: "02f00dad-bdb1-44d1-b281-86e4c381553c",
				name: "Papildu darbs",
				unit: "m2",
				plannedQuantity: null,
				plannedWorkCost: 0,
				plannedMaterialCost: 0,
				plannedMechanismCost: 0,
				plannedTotalCost: 0,
			}),
		).rejects.toThrow("līdz 200 darbiem");
		expect(prisma.analytics.upsert).not.toHaveBeenCalled();
	});

	it("keeps full spending sources when the general reader has no imported document", async () => {
		jest.mocked(prisma.analytics.findUnique).mockResolvedValue(null);
		const result = await getDefaultConstructionForma2Results("site");
		expect(result.document).toBeNull();
		expect(result.clientCosts.sources).toHaveLength(1);
		expect(prisma.sitediaryrecords.findMany).toHaveBeenCalledTimes(1);
		expect(prisma.bISmaterialRecords.findMany).toHaveBeenCalledTimes(1);
	});

	it("loads the FIMA demo in Forma 2, then moves an act within that demo", async () => {
		const siteDiaryRecordsMap = {
			otherSettings: {
				fimaCollaboration: true,
				fimaBisActCoverage: {
					version: 1,
					caseId: "123",
					fetchedAt: "2026-11-20T10:00:00Z",
					acts: [
						{
							id: "100",
							collection: "other_acceptance_acts",
							number: "KT-001",
							status: "approved",
							works: [{ id: "200", quantity: 25 }],
						},
					],
				},
			},
		};
		jest.mocked(prisma.site.findUnique).mockResolvedValue({
			name: "Olaine",
			bisCaseId: "123",
			siteDiaryRecordsMap,
		} as never);
		const original = (
			await prisma.analytics.findUnique({ where: { siteId: "site" } })
		)?.currentWeekProgress as Record<string, object>;
		const pilot = {
			...original.defaultConstructionForma2,
			sampleCosts: {
				position: {
					contract: { work: 250, material: 100, mechanism: 50 },
					actual: { work: 150, material: 70.35, mechanism: 30 },
				},
			},
			actCoverage: {
				caseId: "123",
				documentId: "document",
				assignments: [
					{ actKey: "other_acceptance_acts/100", positionId: position.id },
				],
			},
			actEvidence: {
				snapshot: {
					version: 1,
					caseId: "123",
					fetchedAt: "2026-11-22T10:00:00Z",
					acts: [
						{
							id: "100",
							collection: "other_acceptance_acts",
							number: "KT-001",
							status: "approved",
							works: [
								{ id: "200", quantity: 27 },
								{ id: "201", quantity: 1.5 },
							],
						},
					],
				},
				workDetails: {
					"200": { number: "87", unit: "komplekts" },
					"201": { number: "88", unit: "m" },
				},
			},
		};
		const root = { fimaForma2Pilot: pilot };
		jest
			.mocked(prisma.analytics.findUnique)
			.mockResolvedValue({ currentWeekProgress: root } as never);
		const diary = await prisma.sitediaryrecords.findMany();
		jest
			.mocked(prisma.sitediaryrecords.findMany)
			.mockResolvedValue([{ ...diary[0], BISId: "200" }] as never);
		jest.mocked(loadFimaActRecords).mockResolvedValue([]);
		jest.mocked(prisma.analytics.updateMany).mockResolvedValue({ count: 1 });

		const result = await getDefaultConstructionForma2Results("site");
		expect(result.isDemo).toBe(true);
		expect(result.resultRows[0]).toMatchObject({
			actualQuantity: 67,
			plannedWorkCost: 250,
			plannedTotalCost: 400,
			actualTotalCost: 250.35,
			variance: 149.65,
		});
		expect(result.actCoverage?.coveredByPosition).toEqual({ position: 27 });
		expect(result.actCoverage?.acts[0].workQuantities).toEqual([
			{ id: "200", number: "87", quantity: 27, unit: "komplekts" },
			{ id: "201", number: "88", quantity: 1.5, unit: "m" },
		]);
		expect(result.actCoverage?.acts[0].url).toContain(
			"/other_acceptance_acts/100/edit",
		);

		await saveDefaultConstructionForma2ActAssignments({
			siteId: "site",
			caseId: "123",
			documentId: "document",
			changes: [{ actKey: "other_acceptance_acts/100", positionId: null }],
		});
		expect(prisma.analytics.updateMany).toHaveBeenCalledWith({
			where: { siteId: "site", currentWeekProgress: { equals: root } },
			data: {
				currentWeekProgress: {
					fimaForma2Pilot: {
						...pilot,
						actCoverage: { ...pilot.actCoverage, assignments: [] },
					},
				},
			},
		});
	});

	it("includes unassigned invoices in the cached cost sources for project spending", async () => {
		jest.mocked(prisma.bISmaterialRecords.findMany).mockResolvedValue([
			{
				id: "unassigned-invoice",
				name: "Invoice material",
				cost: 123.45,
				quantity: 10,
				measurementUnit: "m2",
				materialDate: new Date("2026-10-26"),
			},
		] as never);
		const result = await getDefaultConstructionForma2Results("site");
		expect(prisma.bISmaterialRecords.findMany).toHaveBeenCalledWith(
			expect.objectContaining({ where: { siteId: "site" } }),
		);
		expect(result.clientCosts.sources).toEqual(
			expect.arrayContaining([
				expect.objectContaining({
					id: "unassigned-invoice",
					type: "material",
					actualCost: 123.45,
				}),
			]),
		);
		expect(
			result.clientCosts.allocations.some(
				(allocation) => allocation.sourceId === "unassigned-invoice",
			),
		).toBe(false);
	});

	it("uses saved drawing measurements in results and quantity details while retaining the original report", async () => {
		jest.mocked(prisma.site.findUnique).mockResolvedValue({
			name: "Site",
			siteDiaryRecordsMap: {
				otherSettings: { forma2Accuracy: { quantitySource: "drawing" } },
			},
		} as never);
		jest.mocked(prisma.documents.findMany).mockResolvedValue([]);
		const measure = jest
			.spyOn(drawingQuantities, "readForma2DrawingQuantities")
			.mockReturnValue(
				new Map([["diary", { quantity: 25.2, drawingIds: ["drawing"] }]]),
			);
		try {
			const result = await getDefaultConstructionForma2Results("site");
			const detail = await getDefaultConstructionForma2PositionQuantityDetails({
				siteId: "site",
				positionId: position.id,
			});
			expect(result.resultRows[0].actualQuantity).toBe(25.2);
			expect(detail.calculatedTotal).toBe(25.2);
			expect(detail.records[0]).toMatchObject({
				quantity: 25.2,
				reportedQuantity: 25.2,
			});
			expect(prisma.documents.findMany).toHaveBeenCalledTimes(2);
		} finally {
			measure.mockRestore();
		}
	});

	it.each([36729, 0, null])(
		"uses Begin cents %s in Forma 2 results, mapping, and cost details",
		async (cents) => {
			jest.mocked(prisma.site.findUnique).mockResolvedValue({
				name: "Site",
				siteDiaryRecordsMap: {
					Works: { DropDownOptions: { Floor: "Floor" } },
					otherSettings: {
						beginSalaryAllocation: {
							costSource: "begin-report",
							sourceReportId: "report",
							planSha256: "plan",
						},
						defaultConstructionProductivity: {
							version: 4,
							works: [
								{
									work: "Floor",
									unit: "m2",
									laborNormHoursPerUnit: 1,
									hourlyCost: 999,
									costCalculationMode: "output",
								},
							],
						},
					},
				},
			} as never);
			jest.mocked(prisma.sitediaryrecords.findMany).mockResolvedValue([
				{
					id: "diary",
					Works: "Floor",
					Units: "m2",
					Amounts: 67,
					WorkersInvolved: 3,
					TimeInvolved: 8,
					evalMetadata: {
						beginSalaryAllocation: {
							kind: "begin-salary-allocation:v1",
							currency: "EUR",
							sourceReportId: "report",
							planSha256: "plan",
							totalCents: cents,
							totalMinutes: 125,
						},
					},
				},
			] as never);
			const cost = cents === null ? null : cents / 100;
			const results = await getDefaultConstructionForma2Results("site");
			const mapping = await getDefaultConstructionForma2MappingPage({
				siteId: "site",
				assignment: "all",
				sourceType: "work",
			});
			const details = await getDefaultConstructionForma2PositionCostDetails({
				siteId: "site",
				positionId: position.id,
				costType: "work",
			});
			expect(results.resultRows[0].actualWorkCost).toBe(cost ?? 0);
			expect(mapping.rows[0]).toMatchObject({
				actualCost: cost,
				hours: 125 / 60,
				quantity: 67,
			});
			expect(details.records[0].actualCost).toBe(cost);
			expect(details.calculatedTotal).toBe(cost ?? 0);
			for (const [query] of jest.mocked(prisma.sitediaryrecords.findMany).mock
				.calls)
				expect(query).toMatchObject({ select: { evalMetadata: true } });
		},
	);

	it.each([
		{ profile: true, mode: "output", quantity: 74.67, cost: 149.34 },
		{ profile: false, mode: "output", quantity: 67, cost: 134 },
		{ profile: true, mode: "hourly", quantity: 74.67, cost: 10 },
	])(
		"keeps results and mapping consistent for $profile / $mode",
		async ({ profile, mode, quantity, cost }) => {
			const config = {
				Works: { DropDownOptions: { Floor: "Floor" } },
				otherSettings: {
					defaultConstructionProductivity: {
						version: 4,
						works: [
							{
								work: "Floor",
								unit: "m2",
								hourlyCost: 2,
								laborNormHoursPerUnit: 1,
								costCalculationMode: mode,
							},
						],
					},
				},
			};
			jest.mocked(prisma.site.findUnique).mockResolvedValue({
				name: "Site",
				siteDiaryRecordsMap: profile
					? enableDefaultConstructionQuantityProfile(config)
					: config,
			} as never);
			const results = await getDefaultConstructionForma2Results("site");
			const mapping = await getDefaultConstructionForma2MappingPage({
				siteId: "site",
				assignment: "all",
				sourceType: "work",
			});
			expect(results.resultRows[0]).toMatchObject({
				plannedQuantity: 100,
				actualQuantity: 67,
				actualWorkCost: cost,
			});
			expect(mapping.rows[0]).toMatchObject({ quantity, actualCost: cost });
			expect(prisma.sitediaryrecords.findMany).toHaveBeenCalledTimes(2);
			const details = await getDefaultConstructionForma2PositionQuantityDetails(
				{ siteId: "site", positionId: position.id },
			);
			expect(details).toMatchObject({
				calculatedTotal: 67,
				includedRecords: 1,
				excludedRecords: 0,
				records: [
					{
						id: "diary",
						quantity,
						reportedQuantity: 67,
						photos: ["https://example.com/diary.jpg"],
						exclusion: null,
						plannedQuantity: profile ? 67 : null,
						description: `First line\n${"Full description. ".repeat(60)}Last line`,
					},
				],
			});
			expect(prisma.sitediaryrecords.findMany).toHaveBeenLastCalledWith(
				expect.objectContaining({
					select: expect.objectContaining({ Comments: true, Photos: true }),
				}),
			);
			for (const [query] of jest.mocked(prisma.sitediaryrecords.findMany).mock
				.calls) {
				expect(query).toMatchObject({
					where: { siteId: "site", archivedAt: null },
					select: { Comments_Custom_1: true, Amounts: true },
				});
			}
		},
	);

	it("counts journal work selected from a material child in both results and quantity details", async () => {
		const thermowhite = {
			...position,
			id: "thermowhite",
			name: "PA1.3 - ThermoWhite, 53-30mm, Thermowhite WD100R",
			kind: "material" as const,
			parentId: position.id,
		};
		jest.mocked(prisma.analytics.findUnique).mockResolvedValue({
			currentWeekProgress: {
				defaultConstructionForma2: {
					version: 1,
					document: { id: "document", positions: [position, thermowhite] },
					allocations: [],
				},
			},
		} as never);
		jest.mocked(prisma.site.findUnique).mockResolvedValue({
			name: "Site",
			siteDiaryRecordsMap: {
				otherSettings: {
					defaultConstructionForma2WorkSync: {
						documentId: "document",
						entries: [{ positionId: thermowhite.id, work: thermowhite.name }],
					},
				},
			},
		} as never);
		jest
			.mocked(prisma.sitediaryrecords.findMany)
			.mockResolvedValue([
				{ id: "diary", Works: thermowhite.name, Units: "m2", Amounts: 420 },
			] as never);
		jest.mocked(prisma.bISmaterialRecords.findMany).mockResolvedValue([
			{
				id: "invoice",
				name: thermowhite.name,
				measurementUnit: "m2",
				quantity: 900,
				cost: 50,
			},
		] as never);
		const results = await getDefaultConstructionForma2Results("site");
		expect(
			results.resultRows.find((row) => row.id === thermowhite.id),
		).toMatchObject({
			actualQuantity: 420,
			excludedQuantityRecords: 0,
		});
		expect(
			results.resultRows.find((row) => row.id === position.id)?.actualQuantity,
		).toBeNull();
		const details = await getDefaultConstructionForma2PositionQuantityDetails({
			siteId: "site",
			positionId: thermowhite.id,
		});
		expect(details).toMatchObject({
			calculatedTotal: 420,
			includedRecords: 1,
			excludedRecords: 0,
			records: [{ id: "diary", reportedQuantity: 420, exclusion: null }],
		});
	});

	it("rejects inaccessible sites before reading diary data", async () => {
		jest.mocked(orgCheck).mockResolvedValue(null as never);
		await expect(
			getDefaultConstructionForma2Results("other-site"),
		).rejects.toThrow("Site not found");
		await expect(
			getDefaultConstructionForma2PositionCostDetails({
				siteId: "other-site",
				positionId: "position",
				costType: "total",
			}),
		).rejects.toThrow("Site not found");
		expect(prisma.sitediaryrecords.findMany).not.toHaveBeenCalled();
		await expect(
			getDefaultConstructionForma2PositionQuantityDetails({
				siteId: "other-site",
				positionId: "position",
			}),
		).rejects.toThrow("Site not found");
		expect(prisma.sitediaryrecords.findMany).not.toHaveBeenCalled();
	});

	it.each([
		{ quantity: null, unit: "m2", exclusion: "missing-quantity", total: null },
		{ quantity: 12, unit: "m3", exclusion: "unit-mismatch", total: null },
		{ quantity: 0, unit: "m²", exclusion: null, total: 0 },
	])(
		"explains exclusions and preserves zero: $exclusion / $quantity",
		async ({ quantity, unit, exclusion, total }) => {
			jest.mocked(prisma.sitediaryrecords.findMany).mockResolvedValue([
				{
					id: "diary",
					Works: "Floor",
					Date: new Date("2026-09-02"),
					Units: unit,
					Amounts: quantity,
					Location: "First floor",
				},
				{ id: "unassigned", Works: "Floor", Units: "m2", Amounts: 999 },
			] as never);
			const details = await getDefaultConstructionForma2PositionQuantityDetails(
				{ siteId: "site", positionId: position.id },
			);
			expect(details.calculatedTotal).toBe(total);
			expect(details.excludedRecords).toBe(exclusion ? 1 : 0);
			expect(details.records).toHaveLength(1);
			expect(details.records[0]).toMatchObject({
				quantity,
				unit,
				exclusion,
				secondaryLabel: "First floor",
			});
		},
	);

	it("rejects a position outside the site's document", async () => {
		await expect(
			getDefaultConstructionForma2PositionQuantityDetails({
				siteId: "site",
				positionId: "other-position",
			}),
		).rejects.toThrow("Forma 2 position was not found");
	});

	it("persists a reviewed reassignment and refreshes both cost breakdowns without changing the diary", async () => {
		const other = { ...position, id: "other", code: "2", name: "Other work" };
		const stored = {
			currentWeekProgress: {
				defaultConstructionForma2: {
					version: 1,
					document: {
						id: "document",
						fileName: "estimate.xlsx",
						sheetName: "Estimate",
						importedAt: "2026-09-01",
						positions: [position, other],
					},
					allocations: [],
					materialRules: [],
				},
			},
		};
		jest
			.mocked(prisma.analytics.findUnique)
			.mockImplementation(() => Promise.resolve(stored) as never);
		jest.mocked(prisma.analytics.updateMany).mockImplementation((args) => {
			stored.currentWeekProgress = args.data
				.currentWeekProgress as unknown as typeof stored.currentWeekProgress;
			return Promise.resolve({ count: 1 }) as never;
		});
		jest.mocked(prisma.site.findUnique).mockResolvedValue({
			name: "Site",
			siteDiaryRecordsMap: {
				Works: { DropDownOptions: { Floor: "Floor" } },
				otherSettings: {
					defaultConstructionForma2WorkSync: {
						documentId: "document",
						entries: [{ positionId: position.id, work: "Floor" }],
					},
					defaultConstructionProductivity: {
						version: 4,
						works: [
							{
								work: "Floor",
								unit: "m2",
								hourlyCost: 2,
								laborNormHoursPerUnit: 1,
								costCalculationMode: "output",
							},
						],
					},
				},
			},
		} as never);
		const before = await getDefaultConstructionForma2PositionCostDetails({
			siteId: "site",
			positionId: position.id,
			costType: "work",
		});
		expect(before.calculatedTotal).toBe(134);
		expect(before.positionOptions.map((option) => option.id)).toEqual([
			position.id,
			other.id,
		]);
		await saveDefaultConstructionForma2Allocations({
			siteId: "site",
			allocations: [
				{
					sourceId: "diary",
					sourceType: "work",
					positionId: other.id,
					method: "manual",
					overrideJournalPosition: true,
				},
			],
		});
		const oldDetails = await getDefaultConstructionForma2PositionCostDetails({
			siteId: "site",
			positionId: position.id,
			costType: "work",
		});
		const newDetails = await getDefaultConstructionForma2PositionCostDetails({
			siteId: "site",
			positionId: other.id,
			costType: "work",
		});
		expect(oldDetails.records).toHaveLength(0);
		expect(newDetails.calculatedTotal).toBe(134);
		expect(newDetails.records[0]).toMatchObject({
			id: "diary",
			label: "Floor",
			assignmentMethod: "manual",
			assignedPosition: { id: other.id },
		});
		expect(
			(await getDefaultConstructionForma2Results("site")).resultRows.map(
				(row) => row.actualWorkCost,
			),
		).toEqual([0, 134]);
	});

	it.each([
		"foreign-position",
		"foreign-record",
		"inaccessible-site",
		"incompatible-position",
	])("rejects reassignment to %s", async (scenario) => {
		if (scenario === "incompatible-position") {
			const stored = await prisma.analytics.findUnique({
				where: { siteId: "site" },
			});
			const data = structuredClone(stored) as unknown as {
				currentWeekProgress: {
					defaultConstructionForma2: {
						document: { positions: Forma2Position[] };
					};
				};
			};
			data.currentWeekProgress.defaultConstructionForma2.document.positions[0].kind =
				"material";
			jest.mocked(prisma.analytics.findUnique).mockResolvedValue(data as never);
		}
		if (scenario === "foreign-record")
			jest.mocked(prisma.sitediaryrecords.findMany).mockResolvedValue([]);
		if (scenario === "inaccessible-site")
			jest.mocked(orgCheck).mockResolvedValue(null as never);
		await expect(
			saveDefaultConstructionForma2Allocations({
				siteId: "site",
				allocations: [
					{
						sourceId: "diary",
						sourceType: "work",
						positionId:
							scenario === "foreign-position"
								? "other-site-position"
								: position.id,
						overrideJournalPosition: true,
					},
				],
			}),
		).rejects.toThrow();
		expect(prisma.analytics.upsert).not.toHaveBeenCalled();
	});
});

import { approvedActor } from "@/flows/sbstomme-construction/access";
