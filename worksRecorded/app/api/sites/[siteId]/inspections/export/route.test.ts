/** @jest-environment node */

import * as XLSX from "xlsx";
import { GET } from "./route";

const mockFind = jest.fn();
const mockApprovedActor = jest.fn();
jest.mock("@/lib/utils/db", () => ({
	prisma: {
		sbStommeInspection: { findMany: (...args: unknown[]) => mockFind(...args) },
	},
}));
jest.mock("@/flows/sbstomme-construction/access", () => ({
	approvedActor: (...args: unknown[]) => mockApprovedActor(...args),
}));
jest.mock("@/lib/utils/requireUser", () => ({
	requireUser: async () => ({ id: "manager" }),
}));

const siteId = "project-a";
const request = new Request(
	"https://example.test/api/sites/project-a/inspections/export?week=2026-01-04",
);
const context = { params: Promise.resolve({ siteId }) };

beforeEach(() => jest.resetAllMocks());

it("exports approved project inspections for the requested week with supplier names stored as text", async () => {
	mockApprovedActor.mockResolvedValue({
		organizationId: "org-a",
		actor: { role: "foreman" },
	});
	mockFind.mockResolvedValue([
		{
			number: 12,
			site: { name: "Projekts A" },
			inspectionDate: new Date("2026-01-04T00:00:00.000Z"),
			supplier: "=Example",
			submittedBy: "Sastādītājs",
			problems: ["damage", "custom:Bojāta palete"],
			description: "Bojāta mala",
			photos: ["https://example.test/photo"],
		},
	]);
	const response = await GET(request, context);
	expect(response.status).toBe(200);
	expect(response.headers.get("content-disposition")).toContain(
		"2025-12-29.xlsx",
	);
	expect(mockFind).toHaveBeenCalledWith(
		expect.objectContaining({
			where: {
				siteId,
				organizationId: "org-a",
				approvedAt: { not: null },
				inspectionDate: {
					gte: new Date("2025-12-29T00:00:00.000Z"),
					lt: new Date("2026-01-05T00:00:00.000Z"),
				},
			},
		}),
	);
	const sheet = XLSX.read(Buffer.from(await response.arrayBuffer())).Sheets[
		"Pieņemšanas kontrole"
	];
	expect(sheet.D2).toMatchObject({ t: "s", v: "=Example" });
	expect(sheet.D2).not.toHaveProperty("f");
	expect(sheet.F2).toMatchObject({ t: "s", v: "Bojāta palete, Bojājumi" });
	expect(sheet.H2.v).toBe("https://example.test/photo");
});

it("rejects an export for users without the approved project role", async () => {
	mockApprovedActor.mockResolvedValue(null);
	expect((await GET(request, context)).status).toBe(404);
	expect(mockFind).not.toHaveBeenCalled();
});
