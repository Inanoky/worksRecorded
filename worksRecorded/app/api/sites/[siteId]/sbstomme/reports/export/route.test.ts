/** @jest-environment node */

import * as XLSX from "xlsx";
import { readApprovedProjectActor } from "@/flows/sbstomme-construction/access";
import { readInternalReportData } from "@/flows/sbstomme-construction/internal-report-data";
import { readSbStommeOwnerAccess } from "@/flows/sbstomme-construction/owner-access";
import { getAuthorizedProjectSite } from "@/lib/projects/authorized-project-site";
import { requireUser } from "@/lib/utils/requireUser";
import { POST } from "./route";

const mockTx = { flowAssignment: { findUnique: jest.fn() } };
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
jest.mock("@/flows/sbstomme-construction/internal-report-data", () => ({
	...jest.requireActual("@/flows/sbstomme-construction/internal-report-data"),
	readInternalReportData: jest.fn(),
}));

const site = {
	id: "site",
	organizationId: "org",
	name: "Projekts",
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
const body = {
	period: { type: "month", month: "2026-12" },
	sheets: ["project"],
};

function send(input: unknown = body) {
	return POST(
		new Request("https://example.test/api/sites/site/sbstomme/reports/export", {
			method: "POST",
			headers: { "content-type": "application/json" },
			body: JSON.stringify(input),
		}),
		{ params: Promise.resolve({ siteId: "site" }) },
	);
}

beforeEach(() => {
	jest.resetAllMocks();
	jest.mocked(requireUser).mockResolvedValue({ id: "manager" } as never);
	jest.mocked(getAuthorizedProjectSite).mockResolvedValue(site);
	mockTx.flowAssignment.findUnique.mockResolvedValue(assignment);
	jest.mocked(readSbStommeOwnerAccess).mockResolvedValue(null);
	jest.mocked(readInternalReportData).mockResolvedValue({
		projectName: "Projekts",
		period: { from: "2026-12-01", through: "2026-12-31" },
		people: [],
		facts: [],
		budget: { plannedMinutes: 600, unbudgetedPositions: 0 },
	});
});

it.each(["foreman", "project_manager"] as const)(
	"allows an approved %s to download XLSX using their authorized project scope",
	async (role) => {
		jest.mocked(readApprovedProjectActor).mockResolvedValue({
			organizationId: "org",
			actor: { role, siteId: "site", userId: "manager" },
		});
		const response = await send();
		expect(response.status).toBe(200);
		expect(response.headers.get("cache-control")).toBe("private, no-store");
		expect(response.headers.get("content-disposition")).toMatch(
			/attachment.*2026-12.*\.xlsx/,
		);
		expect(readInternalReportData).toHaveBeenCalledWith(
			mockTx,
			expect.objectContaining({ id: "site", organizationId: "org" }),
			{ from: "2026-12-01", through: "2026-12-31" },
		);
		const workbook = XLSX.read(Buffer.from(await response.arrayBuffer()));
		expect(workbook.SheetNames).toEqual(["Projekts"]);
	},
);

it("also allows verified organization project managers with the existing owner read access", async () => {
	jest.mocked(readApprovedProjectActor).mockResolvedValue(null);
	jest
		.mocked(readSbStommeOwnerAccess)
		.mockResolvedValue({ organizationId: "org" });
	expect((await send()).status).toBe(200);
});

it.each(["unapproved", "worker", "another-flow", "missing-site"] as const)(
	"denies %s before export data is loaded",
	async (scenario) => {
		jest.mocked(readApprovedProjectActor).mockResolvedValue(
			scenario === "worker"
				? {
						organizationId: "org",
						actor: { role: "worker", siteId: "site", workerId: "worker" },
						language: "lv",
					}
				: null,
		);
		if (scenario === "another-flow")
			mockTx.flowAssignment.findUnique.mockResolvedValue({
				...assignment,
				flowModuleKey: "default-construction",
			});
		if (scenario === "missing-site")
			jest.mocked(getAuthorizedProjectSite).mockResolvedValue(null);
		expect((await send()).status).toBe(403);
		expect(readInternalReportData).not.toHaveBeenCalled();
	},
);

it("rejects malformed or empty report selections without accessing the project dataset", async () => {
	expect((await send({ ...body, sheets: [] })).status).toBe(400);
	expect(
		(
			await send({
				...body,
				period: { type: "range", from: "2026-12-20", through: "2026-12-10" },
			})
		).status,
	).toBe(400);
	expect((await send({ ...body, period: { type: "all" } })).status).toBe(400);
	expect(readInternalReportData).not.toHaveBeenCalled();
});

it("exports an explicitly selected date range with both inclusive dates in the filename", async () => {
	jest.mocked(readApprovedProjectActor).mockResolvedValue({
		organizationId: "org",
		actor: { role: "foreman", siteId: "site", userId: "manager" },
	});
	const response = await send({
		...body,
		period: { type: "range", from: "2026-12-10", through: "2026-12-18" },
	});
	expect(response.status).toBe(200);
	expect(readInternalReportData).toHaveBeenCalledWith(
		mockTx,
		expect.objectContaining({ id: "site" }),
		{ from: "2026-12-10", through: "2026-12-18" },
	);
	expect(response.headers.get("content-disposition")).toBe(
		'attachment; filename="atskaites-projekts-2026-12-10-2026-12-18.xlsx"',
	);
});
