import { prisma } from "@/lib/utils/db";
import { LIMENI_ORGANIZATION_ID } from "../lib/diary-photos";
import type { GanttData, GanttTask } from "../planner/master";
import { requireVisualAccess } from "../visual/store";
import { ganttScope, saveGantt } from "./limeni-gantt";
import { readGantt } from "./limeni-gantt-data";

jest.mock("@/lib/dashboard/dashboard-request-data", () => ({
	loadDashboardFlowModuleKey: async () => "default-construction",
}));
jest.mock("@/lib/utils/super-user", () => ({ isSuperUserId: () => false }));
jest.mock("../visual/store", () => ({ requireVisualAccess: jest.fn() }));
jest.mock("./limeni-gantt-data", () => ({ readGantt: jest.fn() }));
jest.mock("@/lib/utils/db", () => ({
	prisma: {
		user: { findUnique: jest.fn() },
		$transaction: jest.fn(),
		constructionPlan: {
			findMany: jest.fn(),
			updateMany: jest.fn(),
			findUniqueOrThrow: jest.fn(),
		},
		constructionPlanRevision: { create: jest.fn() },
	},
}));

const siteId = "11111111-1111-4111-8111-111111111111";
const a = "22222222-2222-4222-8222-222222222222",
	b = "33333333-3333-4333-8333-333333333333";
const change = {
	kind: "schedule",
	siteId,
	edit: {
		id: b,
		version: 3,
		startDate: "2026-12-27",
		endDate: "2026-12-28",
		predecessors: [a],
	},
	versions: { [a]: 1, [b]: 3 },
};
const task = (id: string, version: number): GanttTask => ({
	id,
	version,
	siteId,
	startDate: "2026-12-27",
	endDate: "2026-12-28",
	location: "1. stāvs",
	unit: "m2",
	quantity: 15,
	work: id,
	category: "XPS",
	drawingId: "file",
	archivedAt: null,
	predecessors: [],
	contact: null,
	crew: null,
	resourceId: null,
	progress: {
		actualIds: [],
		actualQuantity: 0,
		status: "scheduled",
		dataIncomplete: false,
		progressPercent: 0,
		variance: null,
	},
});
const data: GanttData = {
	sites: [{ id: siteId, name: "Site" }],
	tasks: [task(a, 1), task(b, 3)],
	today: "2026-12-26",
};
const areas = [
	{
		id: "zone",
		page: 1,
		polygon: [
			{ x: 0, y: 0 },
			{ x: 1, y: 0 },
			{ x: 1, y: 1 },
		],
	},
];
const stored = {
	...data.tasks[1],
	date: new Date("2026-12-28"),
	startDate: new Date("2026-12-27"),
	visualDrawingId: "file",
	visualAreas: { version: 1, notes: "Keep", areas },
};

beforeEach(() => {
	jest.clearAllMocks();
	jest
		.mocked(prisma.$transaction)
		.mockImplementation((async (callback: (db: typeof prisma) => unknown) =>
			callback(prisma)) as never);
	jest.mocked(readGantt).mockResolvedValue(data);
	jest
		.mocked(prisma.constructionPlan.findMany)
		.mockResolvedValue([stored] as never);
	jest
		.mocked(prisma.constructionPlan.updateMany)
		.mockResolvedValue({ count: 1 });
	jest
		.mocked(prisma.constructionPlan.findUniqueOrThrow)
		.mockResolvedValue({ ...stored, version: 4 } as never);
});

test("only active Līmeni users receive a scoped cache", async () => {
	const user = jest.mocked(prisma.user.findUnique);
	user
		.mockResolvedValueOnce({
			organizationId: "other",
			status: "active",
		} as never)
		.mockResolvedValueOnce({
			organizationId: LIMENI_ORGANIZATION_ID,
			status: "inactive",
		} as never)
		.mockResolvedValueOnce({
			organizationId: LIMENI_ORGANIZATION_ID,
			status: "active",
		} as never);
	expect(await ganttScope("u")).toBeNull();
	expect(await ganttScope("u")).toBeNull();
	expect(await ganttScope("u")).toEqual(`u:${LIMENI_ORGANIZATION_ID}`);
});

test("transaction enforces project access, shifts new dependency and preserves polygon metadata and revision", async () => {
	await saveGantt("u", change);
	expect(requireVisualAccess).toHaveBeenCalledWith("u", siteId);
	expect(prisma.constructionPlan.updateMany).toHaveBeenCalledWith(
		expect.objectContaining({
			where: expect.objectContaining({
				siteId,
				id: b,
				version: 3,
				archivedAt: null,
			}),
			data: expect.objectContaining({
				startDate: new Date("2026-12-29"),
				date: new Date("2026-12-30"),
				visualAreas: { version: 1, areas, predecessorIds: [a], notes: "Keep" },
				version: { increment: 1 },
			}),
		}),
	);
	expect(prisma.constructionPlanRevision.create).toHaveBeenCalledTimes(1);
});

test("stale versions, foreign links and invalid dates cannot write", async () => {
	for (const bad of [
		{ ...change, versions: { [a]: 2, [b]: 3 } },
		{ ...change, edit: { ...change.edit, predecessors: [siteId] } },
		{ ...change, edit: { ...change.edit, endDate: "2026-12-50" } },
	])
		await expect(saveGantt("u", bad)).rejects.toThrow();
	expect(prisma.constructionPlan.updateMany).not.toHaveBeenCalled();
});
