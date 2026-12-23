import type { Prisma } from "@prisma/client";
import {
	bulkEditInventory,
	importInventory,
	previewInventory,
	readInventoryHistory,
	saveInventoryTool,
} from "./data";
import type { ToolBulkEdit, ToolEdit } from "./model";
import type { WorkbookTool } from "./workbook";

const actor = {
	organizationId: "org",
	userId: "manager",
	name: "Darbu vadītājs",
};
const projects = [
	{ id: "project-a", name: "Objekts A" },
	{ id: "project-b", name: "Objekts B" },
];
const fields = {
	name: "Urbis",
	model: "TE",
	manufacturer: "Hilti",
	serialNumber: "00123",
	owner: "Hilti Fleet",
	purchaseDate: "2026-12",
	warrantyUntil: null,
	responsiblePerson: null,
};
const rows: WorkbookTool[] = [
	{
		...fields,
		sourceKey: "first",
		sourceSheet: "Sheet",
		sourceRow: 5,
		location: "Objekts A",
	},
	{
		...fields,
		sourceKey: "second",
		sourceSheet: "Sheet",
		sourceRow: 6,
		location: "Objekts B",
	},
];
const edit: ToolEdit = {
	...fields,
	id: "tool-1",
	revision: 1,
	locationKind: "project",
	locationSiteId: "project-b",
	locationName: null,
};

function mockDb() {
	const mocks = {
		site: { findMany: jest.fn().mockResolvedValue(projects) },
		sbStommeTool: {
			findMany: jest.fn().mockResolvedValue([]),
			findFirst: jest.fn(),
			createManyAndReturn: jest.fn(),
			updateMany: jest.fn(),
			create: jest.fn(),
		},
		sbStommeToolMovement: { createMany: jest.fn(), create: jest.fn() },
	};
	return { mocks, db: mocks as unknown as Prisma.TransactionClient };
}

it("previews an organization-scoped import without writing and flags duplicate serials", async () => {
	const { db, mocks } = mockDb();
	mocks.sbStommeTool.findMany.mockResolvedValue([
		{ sourceKey: "first", serialNumber: "00123" },
	]);
	const preview = await previewInventory(db, actor, rows);
	expect(preview[0]).toMatchObject({
		alreadyImported: true,
		locationSiteId: "project-a",
	});
	expect(preview[1]).toMatchObject({
		alreadyImported: false,
		locationSiteId: "project-b",
	});
	expect(preview[1].warnings).toContain("Sērijas nr. atkārtojas");
	expect(mocks.sbStommeTool.findMany).toHaveBeenCalledWith(
		expect.objectContaining({ where: { organizationId: "org" } }),
	);
	expect(mocks.sbStommeTool.createManyAndReturn).not.toHaveBeenCalled();
});

it("imports only selected new rows and records the initial location once", async () => {
	const { db, mocks } = mockDb();
	mocks.sbStommeTool.createManyAndReturn.mockResolvedValue([
		{
			id: "tool-2",
			locationKind: "project",
			locationSiteId: "project-b",
			locationName: "Objekts B",
		},
	]);
	expect(await importInventory(db, actor, rows, ["second"])).toEqual({
		imported: 1,
	});
	expect(mocks.sbStommeTool.createManyAndReturn).toHaveBeenCalledWith(
		expect.objectContaining({
			skipDuplicates: true,
			data: [
				expect.objectContaining({
					sourceKey: "second",
					organizationId: "org",
					locationSiteId: "project-b",
				}),
			],
		}),
	);
	expect(mocks.sbStommeToolMovement.createMany).toHaveBeenCalledWith({
		data: [
			{
				toolId: "tool-2",
				actorId: "manager",
				actorName: actor.name,
				toLocation: "Objekts B",
			},
		],
	});
	mocks.sbStommeTool.findMany.mockResolvedValue([
		{ sourceKey: "second", serialNumber: "00123" },
	]);
	expect(await importInventory(db, actor, rows, ["second"])).toEqual({
		imported: 0,
	});
	expect(mocks.sbStommeTool.createManyAndReturn).toHaveBeenCalledTimes(1);
	expect(mocks.sbStommeToolMovement.createMany).toHaveBeenCalledTimes(1);
});

it("moves a tool between organization projects using its revision and records the actor and places", async () => {
	const { db, mocks } = mockDb();
	mocks.sbStommeTool.findFirst.mockResolvedValue({
		...fields,
		id: "tool-1",
		locationKind: "project",
		locationSiteId: "project-a",
		locationName: "Objekts A",
	});
	mocks.sbStommeTool.updateMany.mockResolvedValue({ count: 1 });
	await saveInventoryTool(db, actor, edit);
	expect(mocks.sbStommeTool.updateMany).toHaveBeenCalledWith({
		where: { id: "tool-1", organizationId: "org", revision: 1 },
		data: expect.objectContaining({
			locationSiteId: "project-b",
			locationName: "Objekts B",
			revision: { increment: 1 },
		}),
	});
	expect(mocks.sbStommeToolMovement.create).toHaveBeenCalledWith({
		data: {
			toolId: "tool-1",
			actorId: "manager",
			actorName: actor.name,
			fromLocation: "Objekts A",
			toLocation: "Objekts B",
		},
	});
});

it("rejects foreign destinations, foreign tools and stale revisions before recording history", async () => {
	const { db, mocks } = mockDb();
	await expect(
		saveInventoryTool(db, actor, {
			...edit,
			locationSiteId: "foreign-project",
		}),
	).rejects.toMatchObject({ status: 400 });
	mocks.sbStommeTool.findFirst.mockResolvedValue(null);
	await expect(saveInventoryTool(db, actor, edit)).rejects.toMatchObject({
		status: 404,
	});
	await expect(
		readInventoryHistory(db, "org", "foreign-tool"),
	).rejects.toMatchObject({ status: 404 });
	expect(mocks.sbStommeTool.findFirst).toHaveBeenLastCalledWith(
		expect.objectContaining({
			where: { organizationId: "org", id: "foreign-tool" },
		}),
	);
	mocks.sbStommeTool.findFirst.mockResolvedValue({
		...fields,
		id: "tool-1",
		locationKind: "warehouse",
		locationSiteId: null,
	});
	mocks.sbStommeTool.updateMany.mockResolvedValue({ count: 0 });
	await expect(saveInventoryTool(db, actor, edit)).rejects.toMatchObject({
		status: 409,
	});
	expect(mocks.sbStommeToolMovement.create).not.toHaveBeenCalled();
});

const bulkTools = [
	{
		...fields,
		id: "tool-1",
		revision: 1,
		locationKind: "project",
		locationSiteId: "project-a",
		locationName: "Objekts A",
	},
	{
		...fields,
		id: "tool-2",
		revision: 2,
		locationKind: "warehouse",
		locationSiteId: null,
		locationName: null,
	},
	{
		...fields,
		id: "tool-3",
		revision: 3,
		locationKind: "project",
		locationSiteId: "project-b",
		locationName: "Objekts B",
	},
];
const bulk: ToolBulkEdit = {
	action: "bulk",
	tools: bulkTools.map(({ id, revision }) => ({ id, revision })),
	changes: {
		location: {
			locationKind: "project",
			locationSiteId: "project-b",
			locationName: null,
		},
	},
};

it("updates the selected tools from multiple locations and records each actual move once", async () => {
	const { db, mocks } = mockDb();
	mocks.sbStommeTool.findMany.mockResolvedValue(bulkTools);
	mocks.sbStommeTool.updateMany.mockResolvedValue({ count: 2 });
	expect(await bulkEditInventory(db, actor, bulk)).toEqual({
		updated: 2,
		moved: 2,
	});
	expect(mocks.sbStommeTool.updateMany).toHaveBeenCalledWith({
		where: {
			organizationId: "org",
			OR: [
				{ id: "tool-1", revision: 1 },
				{ id: "tool-2", revision: 2 },
			],
		},
		data: expect.objectContaining({
			locationSiteId: "project-b",
			revision: { increment: 1 },
		}),
	});
	expect(mocks.sbStommeToolMovement.createMany).toHaveBeenCalledWith({
		data: [
			expect.objectContaining({
				toolId: "tool-1",
				fromLocation: "Objekts A",
				toLocation: "Objekts B",
			}),
			expect.objectContaining({
				toolId: "tool-2",
				fromLocation: "Noliktava",
				toLocation: "Objekts B",
			}),
		],
	});
});

it("changes owners and responsible people without changing location or adding movement history", async () => {
	const { db, mocks } = mockDb();
	mocks.sbStommeTool.findMany.mockResolvedValue(bulkTools);
	mocks.sbStommeTool.updateMany.mockResolvedValue({ count: 3 });
	expect(
		await bulkEditInventory(db, actor, {
			...bulk,
			changes: { owner: "SB Stomme", responsiblePerson: "Jānis" },
		}),
	).toEqual({ updated: 3, moved: 0 });
	expect(mocks.sbStommeTool.updateMany).toHaveBeenCalledWith(
		expect.objectContaining({
			data: {
				owner: "SB Stomme",
				responsiblePerson: "Jānis",
				revision: { increment: 1 },
			},
		}),
	);
	expect(mocks.sbStommeToolMovement.createMany).not.toHaveBeenCalled();
});

it("rejects a stale or partially inaccessible selection before any batch write", async () => {
	const { db, mocks } = mockDb();
	mocks.sbStommeTool.findMany.mockResolvedValue(bulkTools.slice(1));
	await expect(bulkEditInventory(db, actor, bulk)).rejects.toMatchObject({
		status: 404,
	});
	mocks.sbStommeTool.findMany.mockResolvedValue([
		{ ...bulkTools[0], revision: 2 },
		...bulkTools.slice(1),
	]);
	await expect(bulkEditInventory(db, actor, bulk)).rejects.toMatchObject({
		status: 409,
	});
	await expect(
		bulkEditInventory(db, actor, {
			...bulk,
			changes: {
				location: {
					locationKind: "project",
					locationName: null,
					locationSiteId: "foreign",
				},
			},
		}),
	).rejects.toMatchObject({ status: 400 });
	expect(mocks.sbStommeTool.updateMany).not.toHaveBeenCalled();
	expect(mocks.sbStommeToolMovement.createMany).not.toHaveBeenCalled();
});
