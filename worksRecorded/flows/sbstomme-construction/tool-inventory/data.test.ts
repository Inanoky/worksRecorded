import type { Prisma } from "@prisma/client";
import { readSbStommeOwnerAccess } from "@/flows/sbstomme-construction/owner-access";
import {
	bulkEditInventory,
	importInventory,
	previewInventory,
	readInventoryHistory,
	saveInventoryTool,
	writeOffInventory,
} from "./data";
import {
	type ToolBulkEdit,
	type ToolEdit,
	type ToolWriteOff,
	toolPersonOptionLabel,
} from "./model";
import { readInventoryPeople } from "./people";
import type { WorkbookTool } from "./workbook";
import { readToolWriteOffScope } from "./write-off-access";

jest.mock("@/flows/sbstomme-construction/owner-access", () => ({
	readSbStommeOwnerAccess: jest.fn(),
}));
beforeEach(() => jest.mocked(readSbStommeOwnerAccess).mockResolvedValue(null));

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
		site: {
			findMany: jest
				.fn()
				.mockImplementation(({ where }: { where: { userId?: string } }) =>
					Promise.resolve(where.userId ? [] : projects),
				),
		},
		workers: {
			findMany: jest.fn().mockResolvedValue([
				{
					id: "worker-a",
					name: "Jānis",
					surname: null,
					Site: { id: "project-b", organizationId: "org" },
					sbStommeProjectMemberships: [],
				},
			]),
		},
		user: {
			findMany: jest.fn().mockResolvedValue([
				{
					id: "manager",
					firstName: "Jānis",
					lastName: "",
					email: "test@example.test",
					Site: [],
					sbStommeProjectMemberships: [{ siteId: "project-a" }],
				},
			]),
		},
		sbStommeProjectMember: { findMany: jest.fn().mockResolvedValue([]) },
		sbStommeTool: {
			findMany: jest.fn().mockResolvedValue([]),
			findFirst: jest.fn(),
			createManyAndReturn: jest.fn(),
			updateMany: jest.fn(),
			create: jest.fn(),
		},
		sbStommeToolMovement: { createMany: jest.fn(), create: jest.fn() },
		sbStommeToolAssignment: { createMany: jest.fn(), create: jest.fn() },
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
		where: {
			id: "tool-1",
			organizationId: "org",
			revision: 1,
			writtenOffAt: null,
		},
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
			writtenOffAt: null,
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
			changes: { owner: "SB Stomme", responsiblePersonKey: "worker:worker-a" },
		}),
	).toEqual({ updated: 3, moved: 0 });
	expect(mocks.sbStommeTool.updateMany).toHaveBeenCalledWith(
		expect.objectContaining({
			data: {
				owner: "SB Stomme",
				responsiblePerson: "Jānis",
				responsiblePersonKey: "worker:worker-a",
				revision: { increment: 1 },
			},
		}),
	);
	expect(mocks.sbStommeToolMovement.createMany).not.toHaveBeenCalled();
	expect(mocks.sbStommeToolAssignment.createMany).toHaveBeenCalledWith({
		data: bulkTools.map(({ id }) =>
			expect.objectContaining({
				toolId: id,
				actorId: "manager",
				fromPersonKey: null,
				toPersonKey: "worker:worker-a",
				toPersonName: "Jānis",
			}),
		),
	});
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

it("lists workers and active users from the whole organization with stable, distinguishable identity keys", async () => {
	const { db, mocks } = mockDb();
	const people = await readInventoryPeople(db, "org");
	expect(people).toEqual([
		{
			key: "user:manager",
			name: "Jānis",
			kind: "manager",
			siteIds: ["project-a"],
		},
		{
			key: "worker:worker-a",
			name: "Jānis",
			kind: "worker",
			siteIds: ["project-b"],
		},
	]);
	expect(toolPersonOptionLabel(people[0], people, projects)).not.toBe(
		toolPersonOptionLabel(people[1], people, projects),
	);
	expect(mocks.workers.findMany).toHaveBeenCalledWith(
		expect.objectContaining({
			where: {
				OR: [
					{ organizationId: "org" },
					{ organizationId: null, Site: { organizationId: "org" } },
				],
			},
		}),
	);
	expect(mocks.user.findMany).toHaveBeenCalledWith(
		expect.objectContaining({
			where: { organizationId: "org", status: "active" },
		}),
	);
});

it("preserves a legacy assignment on ordinary edits, and records the previous name when the manager selects a real worker", async () => {
	const { db, mocks } = mockDb();
	const current = {
		...bulkTools[0],
		responsiblePerson: "Vecais vārds",
		responsiblePersonKey: null,
		writtenOffAt: null,
	};
	mocks.sbStommeTool.findFirst.mockResolvedValue(current);
	mocks.sbStommeTool.updateMany.mockResolvedValue({ count: 1 });
	const unchanged = {
		...edit,
		responsiblePerson: "Vecais vārds",
		locationSiteId: "project-a",
	};
	await saveInventoryTool(db, actor, unchanged);
	expect(
		mocks.sbStommeTool.updateMany.mock.calls[0][0].data,
	).not.toHaveProperty("responsiblePerson");
	expect(mocks.sbStommeToolAssignment.create).not.toHaveBeenCalled();
	await saveInventoryTool(db, actor, {
		...unchanged,
		responsiblePersonKey: "worker:worker-a",
	});
	expect(mocks.sbStommeToolAssignment.create).toHaveBeenCalledWith({
		data: {
			toolId: "tool-1",
			actorId: "manager",
			actorName: actor.name,
			fromPersonKey: null,
			fromPersonName: "Vecais vārds",
			toPersonKey: "worker:worker-a",
			toPersonName: "Jānis",
		},
	});
	await expect(
		saveInventoryTool(db, actor, {
			...unchanged,
			responsiblePersonKey: "worker:foreign",
		}),
	).rejects.toMatchObject({ status: 400 });
	await expect(
		saveInventoryTool(db, actor, {
			...unchanged,
			responsiblePerson: "Unlinked changed name",
		}),
	).rejects.toMatchObject({ status: 400 });
	expect(mocks.sbStommeTool.updateMany).toHaveBeenCalledTimes(2);
});

it("keeps mixed assignments on a batch transfer and records only explicit handovers and removals", async () => {
	const { db, mocks } = mockDb();
	const current = [
		{
			...bulkTools[0],
			responsiblePersonKey: "user:manager",
			responsiblePerson: "Jānis",
		},
		{
			...bulkTools[1],
			responsiblePersonKey: "worker:worker-a",
			responsiblePerson: "Jānis",
		},
		{
			...bulkTools[2],
			responsiblePersonKey: null,
			responsiblePerson: "Legacy name",
		},
	];
	mocks.sbStommeTool.findMany.mockResolvedValue(current);
	mocks.sbStommeTool.updateMany
		.mockResolvedValueOnce({ count: 2 })
		.mockResolvedValueOnce({ count: 3 })
		.mockResolvedValueOnce({ count: 3 });
	expect(await bulkEditInventory(db, actor, bulk)).toEqual({
		updated: 2,
		moved: 2,
	});
	expect(
		mocks.sbStommeTool.updateMany.mock.calls[0][0].data,
	).not.toHaveProperty("responsiblePersonKey");
	expect(mocks.sbStommeToolAssignment.createMany).not.toHaveBeenCalled();
	expect(
		await bulkEditInventory(db, actor, {
			...bulk,
			changes: { ...bulk.changes, responsiblePersonKey: "worker:worker-a" },
		}),
	).toEqual({ updated: 3, moved: 2 });
	expect(mocks.sbStommeToolAssignment.createMany).toHaveBeenCalledWith({
		data: [
			expect.objectContaining({
				toolId: "tool-1",
				fromPersonKey: "user:manager",
				toPersonKey: "worker:worker-a",
			}),
			expect.objectContaining({
				toolId: "tool-3",
				fromPersonName: "Legacy name",
				toPersonKey: "worker:worker-a",
			}),
		],
	});
	expect(
		await bulkEditInventory(db, actor, {
			...bulk,
			changes: { responsiblePersonKey: null },
		}),
	).toEqual({ updated: 3, moved: 0 });
	expect(mocks.sbStommeToolAssignment.createMany).toHaveBeenLastCalledWith({
		data: current.map(({ id }) =>
			expect.objectContaining({
				toolId: id,
				toPersonKey: null,
				toPersonName: null,
			}),
		),
	});
});

const writeOffSelection: ToolWriteOff = {
	action: "writeoff",
	tools: [{ id: "tool-1", revision: 1 }],
	reason: "Bojāts",
};
const approved = {
	siteId: "project-a",
	role: "project_manager",
	approvedAt: new Date(),
	approvedByUserId: "boss",
};

it("allows only the actual project's approved manager or company managers to write off tools", async () => {
	const { db, mocks } = mockDb();
	mocks.sbStommeTool.findMany.mockResolvedValue([
		{ ...bulkTools[0], writtenOffAt: null },
	]);
	mocks.sbStommeTool.updateMany.mockResolvedValue({ count: 1 });
	await expect(
		writeOffInventory(db, actor, writeOffSelection),
	).rejects.toMatchObject({ status: 403 });
	mocks.sbStommeProjectMember.findMany.mockResolvedValue([
		{ ...approved, role: "foreman" },
	]);
	await expect(
		writeOffInventory(db, actor, writeOffSelection),
	).rejects.toMatchObject({ status: 403 });
	mocks.sbStommeProjectMember.findMany.mockResolvedValue([
		{ ...approved, siteId: "project-b" },
	]);
	await expect(
		writeOffInventory(db, actor, writeOffSelection),
	).rejects.toMatchObject({ status: 403 });
	expect(mocks.sbStommeTool.updateMany).not.toHaveBeenCalled();
	mocks.sbStommeProjectMember.findMany.mockResolvedValue([approved]);
	expect(await writeOffInventory(db, actor, writeOffSelection)).toEqual({
		updated: 1,
		moved: 0,
	});
	expect(mocks.sbStommeTool.updateMany).toHaveBeenCalledWith({
		where: {
			organizationId: "org",
			writtenOffAt: null,
			OR: writeOffSelection.tools,
		},
		data: {
			writtenOffAt: expect.any(Date),
			writtenOffByUserId: "manager",
			writtenOffByName: actor.name,
			writeOffReason: "Bojāts",
			revision: { increment: 1 },
		},
	});
	mocks.sbStommeTool.findMany.mockResolvedValue([
		{
			...bulkTools[0],
			locationKind: "warehouse",
			locationSiteId: null,
			writtenOffAt: null,
		},
	]);
	await expect(
		writeOffInventory(db, actor, writeOffSelection),
	).rejects.toMatchObject({ status: 403 });
	jest
		.mocked(readSbStommeOwnerAccess)
		.mockResolvedValue({ organizationId: "org" });
	expect(await writeOffInventory(db, actor, writeOffSelection)).toEqual({
		updated: 1,
		moved: 0,
	});
	expect(mocks.sbStommeTool.updateMany).toHaveBeenCalledTimes(2);
});

it("honors a legacy designated project owner but never overrides an explicit unapproved grant", async () => {
	const { db, mocks } = mockDb();
	mocks.site.findMany.mockResolvedValue([{ id: "project-a" }]);
	expect(
		(await readToolWriteOffScope(db, "org", "manager")).projectIds,
	).toEqual(new Set(["project-a"]));
	mocks.sbStommeProjectMember.findMany.mockResolvedValue([
		{ ...approved, approvedAt: null },
	]);
	expect(
		(await readToolWriteOffScope(db, "org", "manager")).projectIds,
	).toEqual(new Set());
});

it("blocks an entire batch when any selected tool is inaccessible, stale or already archived", async () => {
	const { db, mocks } = mockDb();
	mocks.sbStommeProjectMember.findMany.mockResolvedValue([approved]);
	mocks.sbStommeTool.findMany.mockResolvedValue(bulkTools.slice(0, 2));
	const selection = { ...writeOffSelection, tools: bulk.tools.slice(0, 2) };
	await expect(writeOffInventory(db, actor, selection)).rejects.toMatchObject({
		status: 403,
	});
	mocks.sbStommeTool.findMany.mockResolvedValue([
		{ ...bulkTools[0], writtenOffAt: new Date() },
	]);
	await expect(
		writeOffInventory(db, actor, writeOffSelection),
	).rejects.toMatchObject({ status: 409 });
	await expect(
		bulkEditInventory(db, actor, { ...bulk, tools: writeOffSelection.tools }),
	).rejects.toMatchObject({ status: 409 });
	mocks.sbStommeTool.findFirst.mockResolvedValue({
		...bulkTools[0],
		writtenOffAt: new Date(),
	});
	await expect(saveInventoryTool(db, actor, edit)).rejects.toMatchObject({
		status: 409,
	});
	expect(mocks.sbStommeTool.updateMany).not.toHaveBeenCalled();
});
