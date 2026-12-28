/** @jest-environment node */
import { getWorkspaceAccess } from "@/components/projects/workspace-access";
import {
	sbScope,
	type WorkspaceDescriptor,
} from "@/components/projects/workspace-store";
import { getSbStommeOwnerProjects } from "@/flows/sbstomme-construction/owner-data";
import { getSiteDiaryRecordsPage } from "@/server/actions/site-diary-actions";
import { POST } from "./route";

jest.mock("@/components/projects/workspace-access", () => ({
	getWorkspaceAccess: jest.fn(),
}));
jest.mock("@/app/dashboard/sites/[siteId]/settings/load-settings", () => ({}));
jest.mock("@/flows/sbstomme-construction/internal-report-data", () => ({}));
jest.mock("@/flows/sbstomme-construction/owner-data", () => ({
	getSbStommeOwnerProjects: jest.fn(),
}));
jest.mock("@/lib/utils/db", () => ({ prisma: {} }));
jest.mock("@/server/actions/sbstomme-access", () => ({}));
jest.mock("@/server/actions/sbstomme-diary", () => ({}));
jest.mock("@/server/actions/site-diary-actions", () => ({
	getSiteDiaryRecordsPage: jest.fn(),
}));

const d: WorkspaceDescriptor = {
	userId: "one",
	organizationId: "org",
	siteId: "a",
	name: "A",
	flowModuleKey: "sbstomme-construction",
	sbStomme: { language: "lv", owner: false },
	sbStommeRole: "foreman",
};
async function read(section: string, options = {}, scope = sbScope(d)) {
	return POST(
		new Request("http://localhost", {
			method: "POST",
			body: JSON.stringify({ scope, section, ...options }),
		}),
		{ params: Promise.resolve({ siteId: d.siteId }) },
	);
}
beforeEach(() => {
	jest.resetAllMocks();
	jest.mocked(getWorkspaceAccess).mockResolvedValue(d);
});

it("never trusts an old role, an owner claim, another flow or user", async () => {
	expect((await read("owner")).status).toBe(403);
	expect(
		(
			await read(
				"owner",
				{},
				sbScope({ ...d, sbStomme: { language: "lv", owner: true } }),
			)
		).status,
	).toBe(403);
	expect(
		(await read("journal", {}, sbScope({ ...d, userId: "other" }))).status,
	).toBe(403);
	expect(
		(
			await read(
				"journal",
				{},
				sbScope({ ...d, sbStommeRole: "project_manager" }),
			)
		).status,
	).toBe(403);
	jest
		.mocked(getWorkspaceAccess)
		.mockResolvedValue({ ...d, flowModuleKey: "default-construction" });
	expect((await read("journal")).status).toBe(403);
	expect(getSbStommeOwnerProjects).not.toHaveBeenCalled();
	expect(getSiteDiaryRecordsPage).not.toHaveBeenCalled();
});
it("enforces the SB diary visibility rules and page limits for every filter", async () => {
	jest.mocked(getSiteDiaryRecordsPage).mockResolvedValue({
		page: 1,
		totalCount: 0,
		totalPages: 1,
		pageSize: 75,
		rows: [],
	});
	const response = await read("journal", {
		query: {
			page: 1,
			pageSize: 250,
			flowId: "ztc",
			sbStommeReview: false,
			workFilters: ["Montāža"],
			sbStommeInspectionStatus: "pending",
		},
	});
	expect(getSiteDiaryRecordsPage).toHaveBeenCalledWith("a", {
		page: 1,
		pageSize: 75,
		flowId: "default",
		sbStommeReview: true,
		workFilters: ["Montāža"],
		sbStommeInspectionStatus: "pending",
	});
	expect(response.headers.get("Cache-Control")).toBe("private, no-store");
	expect(response.status).toBe(200);
	expect((await read("journal", { query: { page: -1 } })).status).toBe(400);
});
