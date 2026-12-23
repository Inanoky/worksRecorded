/** @jest-environment node */

import * as XLSX from "xlsx";
import { readApprovedProjectActor } from "@/flows/sbstomme-construction/access";
import { readSbStommeOwnerAccess } from "@/flows/sbstomme-construction/owner-access";
import { getAuthorizedProjectSite } from "@/lib/projects/authorized-project-site";
import { requireUser } from "@/lib/utils/requireUser";
import { GET, PATCH, POST } from "./route";

const mockTx = {
	flowAssignment: { findUnique: jest.fn() },
	user: { findFirst: jest.fn() },
	site: { findMany: jest.fn() },
	sbStommeTool: {
		findMany: jest.fn(),
		createManyAndReturn: jest.fn(),
		updateMany: jest.fn(),
	},
	sbStommeToolMovement: { createMany: jest.fn() },
};
jest.mock("@/lib/utils/db", () => ({
	prisma: {
		$transaction: (task: (tx: typeof mockTx) => unknown) => task(mockTx),
	},
}));
jest.mock("@/lib/utils/requireUser", () => ({ requireUser: jest.fn() }));
jest.mock("@/lib/projects/authorized-project-site", () => ({
	getAuthorizedProjectSite: jest.fn(),
}));
jest.mock("@/flows/sbstomme-construction/access", () => ({
	readApprovedProjectActor: jest.fn(),
}));
jest.mock("@/flows/sbstomme-construction/owner-access", () => ({
	readSbStommeOwnerAccess: jest.fn(),
}));

const site = {
	id: "site",
	organizationId: "org",
	name: "Objekts A",
	siteDiaryRecordsMap: {},
	bisCaseId: null,
	bisCaseNumber: null,
	organization: null,
};
const assignment = {
	organizationId: "org",
	flowModuleKey: "sbstomme-construction",
	enabled: true,
};
const context = { params: Promise.resolve({ siteId: "site" }) };
const url = "https://example.test/api/sites/site/sbstomme/tools";

const bulkIds = [
	"d7d2c026-15cc-46de-aebf-0d7b99bca56a",
	"cc58416e-668e-4a47-a69a-342fe8381657",
];
function sendBulk(input: unknown) {
	return PATCH(
		new Request(url, {
			method: "PATCH",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify(input),
		}),
		context,
	);
}

function sendWorkbook(mode: "preview" | "import", selection?: string[]) {
	const workbook = XLSX.utils.book_new();
	XLSX.utils.book_append_sheet(
		workbook,
		XLSX.utils.aoa_to_sheet([
			["Instrumenta nosaukums", "Sērijas nr", "Atrašanās vieta"],
			["Urbis", "123", "Objekts A"],
		]),
		"Instrumenti",
	);
	const bytes = XLSX.write(workbook, {
		type: "array",
		bookType: "xlsx",
	}) as ArrayBuffer;
	const form = new FormData();
	form.set("file", new File([bytes], "instrumenti.xlsx"));
	form.set("mode", mode);
	if (selection) form.set("selection", JSON.stringify(selection));
	return POST(new Request(url, { method: "POST", body: form }), context);
}

beforeEach(() => {
	jest.resetAllMocks();
	jest.mocked(requireUser).mockResolvedValue({ id: "manager" } as never);
	jest.mocked(getAuthorizedProjectSite).mockResolvedValue(site);
	jest.mocked(readApprovedProjectActor).mockResolvedValue({
		organizationId: "org",
		actor: { role: "foreman", siteId: "site", userId: "manager" },
	});
	jest.mocked(readSbStommeOwnerAccess).mockResolvedValue(null);
	mockTx.flowAssignment.findUnique.mockResolvedValue(assignment);
	mockTx.user.findFirst.mockResolvedValue({
		firstName: "Testa",
		lastName: "Vadītājs",
	});
	mockTx.site.findMany.mockResolvedValue([{ id: "site", name: "Objekts A" }]);
	mockTx.sbStommeTool.findMany.mockResolvedValue([]);
});

it("exposes the organization inventory to an approved foreman", async () => {
	const response = await GET(new Request(url), context);
	expect(response.status).toBe(200);
	expect(response.headers.get("Cache-Control")).toBe("private, no-store");
	expect(await response.json()).toEqual({
		projects: [{ id: "site", name: "Objekts A" }],
		tools: [],
	});
	expect(mockTx.sbStommeTool.findMany).toHaveBeenCalledWith(
		expect.objectContaining({ where: { organizationId: "org" } }),
	);
});

it.each([
	"worker",
	"unapproved",
	"another-flow",
	"inactive",
	"missing-site",
] as const)(
	"denies %s before reading tools or previewing an import",
	async (scenario) => {
		if (scenario === "worker")
			jest.mocked(readApprovedProjectActor).mockResolvedValue({
				organizationId: "org",
				actor: { role: "worker", siteId: "site", workerId: "worker" },
				language: "lv",
			});
		if (scenario === "unapproved")
			jest.mocked(readApprovedProjectActor).mockResolvedValue(null);
		if (scenario === "another-flow")
			mockTx.flowAssignment.findUnique.mockResolvedValue({
				...assignment,
				flowModuleKey: "default-construction",
			});
		if (scenario === "inactive") mockTx.user.findFirst.mockResolvedValue(null);
		if (scenario === "missing-site")
			jest.mocked(getAuthorizedProjectSite).mockResolvedValue(null);
		expect((await GET(new Request(url), context)).status).toBe(403);
		expect((await sendWorkbook("preview")).status).toBe(403);
		expect(mockTx.sbStommeTool.findMany).not.toHaveBeenCalled();
	},
);

it("requires a separate import confirmation and reuses the parsed selection for the write", async () => {
	const previewResponse = await sendWorkbook("preview");
	expect(previewResponse.status).toBe(200);
	const preview = await previewResponse.json();
	expect(preview.rows).toHaveLength(1);
	expect(preview.rows[0]).toMatchObject({
		name: "Urbis",
		serialNumber: "123",
		locationSiteId: "site",
	});
	expect(mockTx.sbStommeTool.createManyAndReturn).not.toHaveBeenCalled();
	const invalid = await sendWorkbook("import", ["unknown-row"]);
	expect(invalid.status).toBe(400);
	mockTx.sbStommeTool.createManyAndReturn.mockResolvedValue([
		{
			id: "tool",
			locationKind: "project",
			locationSiteId: "site",
			locationName: "Objekts A",
		},
	]);
	const imported = await sendWorkbook("import", [preview.rows[0].sourceKey]);
	expect(imported.status).toBe(200);
	expect(await imported.json()).toEqual({ imported: 1 });
	expect(mockTx.sbStommeToolMovement.createMany).toHaveBeenCalledTimes(1);
});

it("runs a confirmed batch move in the authenticated organization and rejects repeated or foreign IDs", async () => {
	const tools = bulkIds.map((id) => ({ id, revision: 1 }));
	const edit = {
		action: "bulk",
		tools,
		changes: {
			location: {
				locationKind: "warehouse",
				locationSiteId: null,
				locationName: null,
			},
		},
	};
	expect(
		(await sendBulk({ ...edit, tools: [tools[0], tools[0]] })).status,
	).toBe(400);
	expect(mockTx.sbStommeTool.updateMany).not.toHaveBeenCalled();
	mockTx.sbStommeTool.findMany.mockResolvedValue([
		{
			...tools[0],
			locationKind: "project",
			locationSiteId: "site",
			locationName: "Objekts A",
		},
	]);
	expect((await sendBulk(edit)).status).toBe(404);
	expect(mockTx.sbStommeTool.updateMany).not.toHaveBeenCalled();
	mockTx.sbStommeTool.findMany.mockResolvedValue(
		tools.map((tool) => ({
			...tool,
			locationKind: "project",
			locationSiteId: "site",
			locationName: "Objekts A",
		})),
	);
	mockTx.sbStommeTool.updateMany.mockResolvedValue({ count: 2 });
	const response = await sendBulk(edit);
	expect(response.status).toBe(200);
	expect(await response.json()).toEqual({ updated: 2, moved: 2 });
	expect(mockTx.sbStommeTool.updateMany).toHaveBeenCalledWith(
		expect.objectContaining({ where: { organizationId: "org", OR: tools } }),
	);
	expect(mockTx.sbStommeToolMovement.createMany).toHaveBeenCalledWith(
		expect.objectContaining({
			data: tools.map(({ id }) =>
				expect.objectContaining({
					toolId: id,
					actorId: "manager",
					toLocation: "Noliktava",
				}),
			),
		}),
	);
});
