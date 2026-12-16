import { getSbStommeOwnerAccess } from "@/flows/sbstomme-construction/owner-access";
import { DEIVIDS_ORGANIZATION_ID } from "@/lib/client-flows/constants";
import {
	resolveFlowModuleKeyForRuntime,
	resolveProjectUiFlow,
} from "@/lib/flows/resolve-flow-module-server";
import { prisma } from "@/lib/utils/db";
import { requireUser } from "@/lib/utils/requireUser";
import { orgCheck } from "@/server/actions/shared-actions";
import {
	DEFAULT_CONSTRUCTION_FORMA2_ANALYTICS_KEY,
	emptyDefaultConstructionForma2State,
	type Forma2Position,
} from "../lib/forma2-analytics";
import * as drawingQuantities from "../lib/forma2-drawing-quantities";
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
	resolveProjectUiFlow: jest.fn(async () => ({
		flowModuleKey: "default-construction",
		sbStommePilot: false,
	})),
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
		site: { findUnique: jest.fn(), update: jest.fn() },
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

describe("Forma 2 diary quantity loaders", () => {
	beforeAll(() => {
		globalThis.structuredClone = (value) => JSON.parse(JSON.stringify(value));
	});
	afterAll(() => {
		globalThis.structuredClone = originalStructuredClone;
	});
	beforeEach(() => {
		jest.clearAllMocks();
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

	it("reads an Owner's non-pilot report with SB Stomme diary scope", async () => {
		const organizationId = DEIVIDS_ORGANIZATION_ID;
		jest.mocked(orgCheck).mockResolvedValueOnce({ organizationId } as never);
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

	it("keeps the approved SB Stomme diary scope when rereading Forma 2 from the project page", async () => {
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
		await expect(
			updateDefaultConstructionForma2ContractPosition(input),
		).resolves.toMatchObject({ position: { plannedQuantity: 50 } });
	});

	it.each(["foreman", null] as const)("denies deleting an outside-pilot SB Stomme import without its project manager grant (%s)", async (role) => {
		const organizationId = DEIVIDS_ORGANIZATION_ID;
		jest.mocked(orgCheck).mockResolvedValueOnce({ organizationId } as never);
		jest.mocked(resolveProjectUiFlow).mockResolvedValueOnce({
			flowModuleKey: "sbstomme-construction",
			sbStommePilot: false,
		});
		jest.mocked(prisma.sbStommeProjectMember.findFirst).mockResolvedValueOnce(
			role ? ({ role } as never) : null,
		);

		await expect(clearDefaultConstructionForma2Import("site")).rejects.toThrow("Nav piekļuves Forma 2 dzēšanai.");
		expect(prisma.sbStommeProjectMember.findFirst).toHaveBeenCalledWith({
			where: {
				siteId: "site",
				site: { organizationId },
				approvedAt: { not: null },
				approvedByUserId: { not: null },
				userId: "user",
				workerId: null,
				user: { organizationId, status: "active" },
			},
			select: { role: true },
		});
		expect(getSbStommeOwnerAccess).not.toHaveBeenCalled();
		expect(prisma.$transaction).not.toHaveBeenCalled();
	});

	it.each([true, false])("clears the estimate for an approved project manager and checks the grant again on retry (WhatsApp pilot %s)", async (sbStommePilot) => {
		const organizationId = DEIVIDS_ORGANIZATION_ID;
		jest.mocked(orgCheck).mockResolvedValueOnce({ organizationId } as never).mockResolvedValueOnce({ organizationId } as never);
		const uiFlow = { flowModuleKey: "sbstomme-construction", sbStommePilot } as const;
		jest.mocked(resolveProjectUiFlow).mockResolvedValueOnce(uiFlow).mockResolvedValueOnce(uiFlow);
		jest.mocked(prisma.sbStommeProjectMember.findFirst)
			.mockResolvedValueOnce({ role: "project_manager" } as never)
			.mockResolvedValueOnce(null);
		jest.mocked(prisma.$transaction).mockImplementationOnce(async (run) => run(prisma));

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
