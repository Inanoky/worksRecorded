import { readAuthorizedForma2Results } from "@/flows/default-construction/backend/forma2-data-read";
import {
	buildForma2AnalyticsView,
	calculateForma2MoneyTotals,
	type Forma2Position,
} from "@/flows/default-construction/lib/forma2-analytics";
import { getAuthorizedProjectSite } from "@/lib/projects/authorized-project-site";
import { prisma } from "@/lib/utils/db";
import { getSbStommeDiaryAnalysis } from "@/server/actions/sbstomme-diary-analysis";
import { readApprovedProjectActor } from "./access";
import { readSbStommeOwnerAccess } from "./owner-access";
import {
	filterWorkDiaryRecords,
	groupWorkDiaryRecords,
	sortWorkDiaryRecords,
	summarizeWorkDiaryRecords,
	type WorkDiaryRecord,
} from "./work-diary-analysis";

jest.mock("@/lib/utils/requireUser", () => ({
	requireUser: async () => ({ id: "manager" }),
}));
jest.mock("@/server/actions/shared-actions", () => ({}));
jest.mock("@/lib/projects/authorized-project-site", () => ({
	getAuthorizedProjectSite: jest.fn(),
}));
jest.mock("./access", () => ({ readApprovedProjectActor: jest.fn() }));
jest.mock("./owner-access", () => ({ readSbStommeOwnerAccess: jest.fn() }));
jest.mock("@/lib/utils/db", () => ({
	prisma: {
		$transaction: jest.fn(),
		flowAssignment: { findUnique: jest.fn() },
		analytics: { findUnique: jest.fn() },
		sitediaryrecords: { findMany: jest.fn() },
		bISmaterialRecords: { findMany: jest.fn() },
		documents: { findMany: jest.fn() },
	},
}));

const position = (
	id: string,
	code: string,
	name: string,
	unit = "m2",
): Forma2Position => ({
	id,
	code,
	name,
	unit,
	kind: "work",
	categoryCode: "",
	categoryName: "",
	parentId: null,
	sourceRow: 1,
	plannedQuantity: 500,
	laborNormHoursPerUnit: null,
	hourlyRate: null,
	plannedWorkCost: 5000,
	plannedMaterialCost: 0,
	plannedMechanismCost: 0,
	plannedTotalCost: 5000,
});
const positions = [
	position("wall-a", "1.1", "Paneļu montāža"),
	position("wall-b", "2.1", "Paneļu montāža"),
	position("fix", "2.2", "Stiprinājumi", "gab"),
];
const config = {
	Works: {
		DropDownOptions: {
			walls: "Paneļu montāža",
			fix: "Stiprinājumi",
			unlinked: "Sagatavošana",
		},
	},
	otherSettings: {
		defaultConstructionProductivity: {
			version: 4,
			works: [
				{
					work: "Paneļu montāža",
					unit: "m2",
					hourlyCost: 25,
					laborNormHoursPerUnit: 0.5,
					costCalculationMode: "hourly",
				},
				{
					work: "Stiprinājumi",
					unit: "gab",
					hourlyCost: 12.5,
					laborNormHoursPerUnit: 0.25,
					costCalculationMode: "output",
				},
				{
					work: "Sagatavošana",
					unit: "h",
					hourlyCost: 20,
					costCalculationMode: "hourly",
				},
			],
		},
	},
};
const site = {
	id: "myorg-project",
	organizationId: "myorg",
	name: "MyOrg SB Stomme",
	siteDiaryRecordsMap: config,
};
const access = {
	siteName: site.name,
	siteDiaryRecordsMap: config,
	sbStommeOrganizationId: site.organizationId,
};
const trace = {
	measure: async <T>(_phase: string, task: () => T | Promise<T>) => task(),
};
const allocation = {
	sourceId: "override",
	sourceType: "work",
	positionId: "wall-b",
	method: "manual",
	confidence: null,
	assignedAt: "2026-12-10",
	overrideJournalPosition: true,
};
const root = {
	defaultConstructionForma2: {
		version: 1,
		document: {
			id: "document",
			fileName: "budget.xlsx",
			sheetName: "Forma 2",
			importedAt: "2026-12-01",
			positions,
		},
		allocations: [allocation],
		materialRules: [],
	},
};

function row(
	id: string,
	number: number,
	options: {
		positionId?: string | null;
		workerId?: string | null;
		workerName?: string;
		work?: string;
		floor?: string;
		date?: string;
		amount?: number;
		unit?: string;
		hours?: number;
		approved?: boolean;
		organizationId?: string | null;
		archivedAt?: Date | null;
	} = {},
) {
	const workerId = options.workerId === undefined ? "anna" : options.workerId;
	const positionId =
		options.positionId === undefined ? "wall-a" : options.positionId;
	return {
		id,
		diaryNumber: number,
		siteId: site.id,
		organizationId:
			options.organizationId === undefined
				? site.organizationId
				: options.organizationId,
		Date: new Date(options.date ?? "2026-12-10"),
		Works: options.work ?? "Paneļu montāža",
		Location: options.floor ?? "2. stāvs",
		Units: options.unit ?? "m2",
		Amounts: options.amount ?? 12,
		TimeInvolved: options.hours ?? 4,
		WorkersInvolved: 1,
		Comments: null,
		Comments_Custom_1: null,
		workerId,
		userId: null,
		Worker: workerId
			? {
					name: options.workerName ?? (workerId === "anna" ? "Anna" : "Jānis"),
					surname: "Testa",
				}
			: null,
		User: null,
		Photos: [],
		archivedAt: options.archivedAt ?? null,
		evalMetadata: positionId
			? { sbStommeWorkForm: { documentId: "document", positionId } }
			: null,
		sbStommeApprovedAt: options.approved ? new Date("2026-12-11") : null,
		sbStommeApprovedByUserId: options.approved ? "manager" : null,
	};
}

const records = [
	row("shared-anna", 101, { approved: true }),
	row("shared-janis", 102, { workerId: "janis", hours: 2 }),
	row("override", 103, { amount: 5, hours: 3, approved: true }),
	row("fix", 104, {
		positionId: "fix",
		work: "Stiprinājumi",
		unit: "gab",
		amount: 8,
		hours: 1,
	}),
	row("unlinked", 105, {
		positionId: null,
		work: "Sagatavošana",
		unit: "h",
		amount: 1,
		hours: 1,
	}),
	row("mismatch", 106, { amount: 3, unit: "gab", hours: 1 }),
	row("historical", 107, {
		positionId: null,
		workerId: null,
		work: "Vēsturisks darbs",
		amount: 2,
		hours: 2,
		organizationId: null,
	}),
	...Array.from({ length: 80 }, (_, i) =>
		row(`bulk-${i}`, 200 + i, {
			floor: "1. stāvs",
			date: "2026-12-09",
			amount: 1,
			hours: 1,
			workerId: `worker-${i}`,
			workerName: "Jānis",
		}),
	),
	row("foreign", 800, { organizationId: "other-org" }),
	row("archived", 801, { archivedAt: new Date("2026-12-12") }),
	{ ...row("other-project", 802), siteId: "other-project" },
];

const clone = globalThis.structuredClone;
beforeAll(() => {
	if (!clone)
		globalThis.structuredClone = (value) => JSON.parse(JSON.stringify(value));
});
afterAll(() => {
	globalThis.structuredClone = clone;
});
beforeEach(() => {
	jest.clearAllMocks();
	jest.mocked(getAuthorizedProjectSite).mockResolvedValue(site as never);
	jest.mocked(prisma.flowAssignment.findUnique).mockResolvedValue({
		organizationId: "myorg",
		flowModuleKey: "sbstomme-construction",
		enabled: true,
	} as never);
	jest.mocked(readApprovedProjectActor).mockResolvedValue({
		actor: { role: "foreman", siteId: site.id, userId: "manager" },
		organizationId: "myorg",
	} as never);
	jest.mocked(readSbStommeOwnerAccess).mockResolvedValue(null);
	jest
		.mocked(prisma.$transaction)
		.mockImplementation(async (run) => run(prisma));
	jest
		.mocked(prisma.analytics.findUnique)
		.mockResolvedValue({ currentWeekProgress: root } as never);
	jest
		.mocked(prisma.sitediaryrecords.findMany)
		.mockImplementation(
			(args) =>
				Promise.resolve(
					records.filter(
						(record) =>
							record.siteId === args?.where?.siteId &&
							!record.archivedAt &&
							(record.organizationId === "myorg" ||
								record.organizationId === null),
					),
				) as never,
		);
	jest.mocked(prisma.bISmaterialRecords.findMany).mockResolvedValue([
		{
			id: "invoice",
			name: "Material",
			cost: 9999,
			quantity: 1,
			measurementUnit: "gab",
		},
	] as never);
});

it("reads the entire authorized diary and reconciles every filtered scope to actual Forma 2 positions", async () => {
	const snapshot = await getSbStommeDiaryAnalysis(site.id);
	expect(snapshot.records).toHaveLength(87);
	expect(prisma.sitediaryrecords.findMany).toHaveBeenCalledWith(
		expect.objectContaining({
			where: {
				siteId: site.id,
				archivedAt: null,
				OR: [{ organizationId: "myorg" }, { organizationId: null }],
				Works: { not: null },
			},
		}),
	);
	expect(
		jest.mocked(prisma.sitediaryrecords.findMany).mock.calls[0][0],
	).not.toHaveProperty("take");
	expect(prisma.bISmaterialRecords.findMany).not.toHaveBeenCalled();
	const forma2 = await readAuthorizedForma2Results(site.id, access, trace);
	const referenceFor = (selected: WorkDiaryRecord[]) => {
		const ids = new Set(selected.map((record) => record.id));
		return buildForma2AnalyticsView({
			...forma2.clientCosts,
			sources: forma2.clientCosts.sources.filter(
				(source) => source.type === "work" && ids.has(source.id),
			),
			includeSuggestions: false,
		});
	};
	for (const selected of [
		snapshot.records,
		filterWorkDiaryRecords(snapshot.records, { floor: ["location:2. stāvs"] }),
		filterWorkDiaryRecords(snapshot.records, {
			floor: ["location:2. stāvs"],
			work: ["position:wall-b", "position:fix"],
			worker: ["worker:anna"],
		}),
		filterWorkDiaryRecords(snapshot.records, { status: ["approved"] }),
		filterWorkDiaryRecords(snapshot.records, {
			from: "2026-12-09",
			through: "2026-12-09",
		}),
	]) {
		const summary = summarizeWorkDiaryRecords(selected);
		const reference = referenceFor(selected);
		expect(summary.actualWorkCost).toBe(
			calculateForma2MoneyTotals(reference.resultRows).actualWorkCost,
		);
		expect(summary.unassignedCost).toBe(reference.summary.unassignedCost);
		const quantities = new Map<string, number>();
		for (const result of reference.resultRows) {
			if (result.actualQuantity != null)
				quantities.set(
					result.unit,
					(quantities.get(result.unit) ?? 0) + result.actualQuantity,
				);
		}
		expect(
			Object.fromEntries(
				summary.quantities.map(({ unit, amount }) => [unit, amount]),
			),
		).toEqual(Object.fromEntries(quantities));
	}
	expect(summarizeWorkDiaryRecords(snapshot.records).actualWorkCost).toBe(
		calculateForma2MoneyTotals(forma2.resultRows).actualWorkCost,
	);
	expect(snapshot.records.find(({ id }) => id === "override")).toMatchObject({
		work: { key: "position:wall-b" },
		forma2Quantity: 5,
	});
	expect(snapshot.records.find(({ id }) => id === "mismatch")).toMatchObject({
		forma2Quantity: null,
		quantity: 3,
		actualCost: 25,
	});
	expect(snapshot.records.find(({ id }) => id === "historical")).toMatchObject({
		status: "historical",
		revision: null,
	});
});

it("keeps the original shared measurement even when only one worker is selected, and combines filters across dimensions", async () => {
	const { records: all } = await getSbStommeDiaryAnalysis(site.id);
	const sameWork = filterWorkDiaryRecords(all, {
		floor: ["location:2. stāvs"],
		work: ["position:wall-a"],
	});
	const anna = filterWorkDiaryRecords(sameWork, {
		worker: ["worker:anna"],
		status: ["approved"],
	});
	const janis = filterWorkDiaryRecords(sameWork, { worker: ["worker:janis"] });
	expect(anna.map(({ id }) => id)).toEqual(["shared-anna"]);
	expect(janis.map(({ id }) => id)).toEqual(["shared-janis"]);
	expect(summarizeWorkDiaryRecords(anna)).toMatchObject({
		quantities: [{ unit: "m2", amount: 8 }],
		hours: 4,
		actualWorkCost: 100,
	});
	expect(summarizeWorkDiaryRecords(janis)).toMatchObject({
		quantities: [{ unit: "m2", amount: 4 }],
		hours: 2,
		actualWorkCost: 50,
	});
	expect(
		filterWorkDiaryRecords(all, {
			worker: ["worker:anna", "worker:janis"],
			through: "2026-12-09",
		}),
	).toEqual([]);
	expect(
		filterWorkDiaryRecords(all, { worker: ["worker:worker-0"] }).map(
			({ id }) => id,
		),
	).toEqual(["bulk-0"]);
	expect(
		filterWorkDiaryRecords(all, {
			floor: ["location:1. stāvs", "location:2. stāvs"],
			work: ["position:wall-b", "position:wall-a"],
			worker: ["worker:anna", "worker:worker-0"],
		}).map(({ id }) => id),
	).toEqual(["shared-anna", "override", "mismatch", "bulk-0"]);
	expect(anna[0].sharedReportedQuantity).toBe(12);
});

it("uses the attributed quantity for output-priced shared work even when a single worker is filtered", async () => {
	const outputConfig = {
		...config,
		otherSettings: {
			defaultConstructionProductivity: {
				version: 4,
				works: [
					{
						work: "Paneļu montāža",
						unit: "m2",
						hourlyCost: 25,
						laborNormHoursPerUnit: 1.5,
						costCalculationMode: "output",
					},
				],
			},
		},
	};
	jest
		.mocked(getAuthorizedProjectSite)
		.mockResolvedValue({ ...site, siteDiaryRecordsMap: outputConfig } as never);
	jest
		.mocked(prisma.sitediaryrecords.findMany)
		.mockResolvedValue(records.slice(0, 2) as never);
	const { records: all } = await getSbStommeDiaryAnalysis(site.id);
	const forma2 = await readAuthorizedForma2Results(
		site.id,
		{ ...access, siteDiaryRecordsMap: outputConfig },
		trace,
	);
	expect(summarizeWorkDiaryRecords(all).actualWorkCost).toBe(
		calculateForma2MoneyTotals(forma2.resultRows).actualWorkCost,
	);
	expect(
		summarizeWorkDiaryRecords(
			filterWorkDiaryRecords(all, { worker: ["worker:anna"] }),
		),
	).toMatchObject({
		actualWorkCost: 300,
		quantities: [{ unit: "m2", amount: 8 }],
	});
	expect(
		summarizeWorkDiaryRecords(
			filterWorkDiaryRecords(all, { worker: ["worker:janis"] }),
		),
	).toMatchObject({
		actualWorkCost: 150,
		quantities: [{ unit: "m2", amount: 4 }],
	});
});

it("sorts and groups all matching rows before display pagination with distinct same-name positions and workers", async () => {
	const { records: all } = await getSbStommeDiaryAnalysis(site.id);
	const firstFloor = filterWorkDiaryRecords(all, {
		floor: ["location:1. stāvs"],
	});
	expect(firstFloor).toHaveLength(80);
	const sorted = sortWorkDiaryRecords(firstFloor, {
		by: "number",
		direction: "desc",
	});
	expect(sorted.slice(0, 50).map(({ number }) => number)).toEqual(
		Array.from({ length: 50 }, (_, i) => 279 - i),
	);
	expect(summarizeWorkDiaryRecords(firstFloor).hours).toBe(80);
	expect(
		sortWorkDiaryRecords(all, { by: "floor", direction: "desc" })[0].floor.key,
	).toBe("location:2. stāvs");
	expect(
		sortWorkDiaryRecords(all, { by: "work", direction: "asc" })[0].work.key,
	).toBe("position:wall-a");
	expect(
		sortWorkDiaryRecords(all, { by: "worker", direction: "asc" })[0].worker.key,
	).toBe("worker:anna");
	const groups = groupWorkDiaryRecords(all, ["floor", "work", "worker"], {
		by: "hours",
		direction: "desc",
	});
	expect(groups[0]).toMatchObject({
		key: "location:1. stāvs",
		summary: { count: 80, hours: 80, actualWorkCost: 2000 },
	});
	expect(groups[0].children[0].children).toHaveLength(80);
	const secondFloor = groups.find(({ key }) => key === "location:2. stāvs");
	expect(secondFloor?.children.map(({ key }) => key)).toEqual(
		expect.arrayContaining([
			"position:wall-a",
			"position:wall-b",
			"position:fix",
		]),
	);
	for (const group of groups)
		expect(
			group.children.reduce((sum, child) => sum + child.summary.count, 0),
		).toBe(group.summary.count);
	const workerFirst = groupWorkDiaryRecords(all, ["worker", "floor", "work"], {
		by: "hours",
		direction: "desc",
	});
	expect(workerFirst[0].key).toBe("worker:anna");
	expect(workerFirst).toHaveLength(83);
});

it("keeps unpriced and unlinked work visible even without an imported estimate", async () => {
	jest.mocked(prisma.analytics.findUnique).mockResolvedValue(null);
	const result = await getSbStommeDiaryAnalysis(site.id);
	expect(result.hasForma2).toBe(false);
	expect(result.records).toHaveLength(87);
	expect(summarizeWorkDiaryRecords(result.records)).toMatchObject({
		actualWorkCost: 0,
		quantities: [],
		unpricedCount: 1,
		unassignedCost: expect.any(Number),
	});
});

it("uses the same cent rounding as Forma 2 when records are interleaved between a parent and its child position", async () => {
	const fractionalConfig = {
		...config,
		otherSettings: {
			defaultConstructionProductivity: {
				version: 4,
				works: [
					{
						work: "Paneļu montāža",
						unit: "m2",
						hourlyCost: 0.005,
						costCalculationMode: "hourly",
					},
				],
			},
		},
	};
	jest.mocked(getAuthorizedProjectSite).mockResolvedValue({
		...site,
		siteDiaryRecordsMap: fractionalConfig,
	} as never);
	jest.mocked(prisma.analytics.findUnique).mockResolvedValue({
		currentWeekProgress: {
			defaultConstructionForma2: {
				...root.defaultConstructionForma2,
				document: {
					...root.defaultConstructionForma2.document,
					positions: [
						positions[0],
						{ ...positions[1], parentId: positions[0].id },
					],
				},
				allocations: [],
			},
		},
	} as never);
	jest
		.mocked(prisma.sitediaryrecords.findMany)
		.mockResolvedValue([
			row("a", 1, { hours: 1, positionId: "wall-a" }),
			row("b", 2, { hours: 1, positionId: "wall-b" }),
			row("c", 3, { hours: 5, positionId: "wall-a" }),
			row("d", 4, { hours: 2, positionId: "wall-b" }),
		] as never);
	const result = await getSbStommeDiaryAnalysis(site.id);
	const forma2 = await readAuthorizedForma2Results(
		site.id,
		{ ...access, siteDiaryRecordsMap: fractionalConfig },
		trace,
	);
	const expected = calculateForma2MoneyTotals(forma2.resultRows).actualWorkCost;
	expect(expected).toBe(0.04);
	expect(summarizeWorkDiaryRecords(result.records).actualWorkCost).toBe(
		expected,
	);
});

it("enforces the SB Stomme assignment and project access, including read-only company managers", async () => {
	jest.mocked(readApprovedProjectActor).mockResolvedValue(null);
	await expect(getSbStommeDiaryAnalysis(site.id)).rejects.toThrow(
		"Nav piekļuves projektam",
	);
	expect(prisma.sitediaryrecords.findMany).not.toHaveBeenCalled();
	jest
		.mocked(readSbStommeOwnerAccess)
		.mockResolvedValue({ organizationId: "myorg" });
	const owner = await getSbStommeDiaryAnalysis(site.id);
	expect(owner.canManageTeam).toBe(false);
	expect(owner.records.every(({ revision }) => revision === null)).toBe(true);
	jest.mocked(prisma.flowAssignment.findUnique).mockResolvedValue({
		organizationId: "myorg",
		flowModuleKey: "default-construction",
		enabled: true,
	} as never);
	jest.mocked(prisma.sitediaryrecords.findMany).mockClear();
	await expect(getSbStommeDiaryAnalysis(site.id)).rejects.toThrow(
		"Nav piekļuves projektam",
	);
	expect(prisma.sitediaryrecords.findMany).not.toHaveBeenCalled();
});
