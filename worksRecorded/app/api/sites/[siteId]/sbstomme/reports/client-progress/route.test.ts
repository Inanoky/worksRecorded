/** @jest-environment node */

import * as XLSX from "xlsx";
import { requireSbStommeDiaryAccess } from "@/flows/sbstomme-construction/diary-access";
import { prisma } from "@/lib/utils/db";
import { requireUser } from "@/lib/utils/requireUser";
import { GET } from "./route";

jest.mock("@/lib/utils/db", () => ({ prisma: { $transaction: jest.fn() } }));
jest.mock("@/lib/utils/requireUser", () => ({ requireUser: jest.fn() }));
jest.mock("@/flows/sbstomme-construction/diary-access", () => ({
	requireSbStommeDiaryAccess: jest.fn(),
}));

const site = {
	id: "myorg-site-a",
	name: "MyOrg Prefab",
	organizationId: "myorg",
	organization: { name: "MyOrg", orgLanguage: "lv" },
	bisCaseId: null,
	bisCaseNumber: null,
	siteDiaryRecordsMap: {},
};
const date = new Date("2026-01-05T00:00:00.000Z");
const tx = {
	analytics: { findUnique: jest.fn() },
	constructionPlan: { findMany: jest.fn() },
	sitediaryrecords: { findMany: jest.fn() },
	sbStommeDeviation: { findMany: jest.fn() },
	sbStommeInspection: { findMany: jest.fn() },
	site: { findFirst: jest.fn() },
	user: { findUnique: jest.fn() },
};

function send(
	mode: string,
	value: string,
	siteId = site.id,
	format?: "preview",
) {
	const query = new URLSearchParams({ mode, date: value });
	if (format) query.set("format", format);
	return GET(new Request(`https://test.example/reports?${query}`), {
		params: Promise.resolve({ siteId }),
	});
}

beforeEach(() => {
	jest.clearAllMocks();
	jest
		.mocked(prisma.$transaction)
		.mockImplementation((callback: unknown) =>
			(callback as (client: typeof tx) => Promise<unknown>)(tx),
		);
	jest
		.mocked(requireUser)
		.mockResolvedValue({ id: "manager" } as Awaited<
			ReturnType<typeof requireUser>
		>);
	jest
		.mocked(requireSbStommeDiaryAccess)
		.mockResolvedValue({ site, canManageTeam: true });
	tx.analytics.findUnique.mockResolvedValue(null);
	tx.site.findFirst.mockResolvedValue({
		sbStommeDeviationAddress: "Testa iela",
	});
	tx.user.findUnique.mockResolvedValue({
		firstName: "Testa",
		lastName: "Vadītājs",
	});
	tx.sbStommeInspection.findMany.mockResolvedValue([]);
	tx.sbStommeDeviation.findMany.mockResolvedValue([]);
	tx.constructionPlan.findMany.mockResolvedValue([
		{
			id: "plan",
			date,
			work: "Walls",
			location: "Plan 15",
			unit: "gab",
			quantity: 3,
		},
	]);
	tx.sitediaryrecords.findMany.mockResolvedValue([
		{
			id: "approved",
			Date: date,
			Works: "Walls",
			Location: "Plan 15",
			Units: "gab",
			Amounts: 2,
			TimeInvolved: 1.5,
			WorkersInvolved: 1,
			workerId: "worker",
			sbStommeApprovedAt: date,
			sbStommeApprovedByUserId: "manager",
			Comments: "Pabeigta montāža.",
			evalMetadata: null,
		},
	]);
});

it.each([
	["day", "2026-01-06", "2026-01-05", "2026-01-05"],
	["week", "2026-01-12", "2026-W02", "Week 02 Prefab"],
])(
	"downloads a scoped MyOrg %s workbook through the report API",
	async (mode, end, filenameDate, sheetName) => {
		const result = await send(mode, "2026-01-05");
		expect(result.status).toBe(200);
		expect(result.headers.get("Content-Disposition")).toContain(
			`${filenameDate}.xlsx`,
		);
		expect(result.headers.get("Cache-Control")).toBe("private, no-store");
		expect(requireSbStommeDiaryAccess).toHaveBeenCalledWith(
			tx,
			site.id,
			"manager",
			expect.anything(),
		);
		const period = { gte: date, lt: new Date(end) };
		expect(tx.constructionPlan.findMany).toHaveBeenCalledWith(
			expect.objectContaining({
				where: {
					siteId: site.id,
					planType: "daily",
					archivedAt: null,
					date: period,
				},
			}),
		);
		expect(tx.sitediaryrecords.findMany).toHaveBeenCalledWith(
			expect.objectContaining({
				where: expect.objectContaining({
					siteId: site.id,
					Date: period,
					OR: [{ organizationId: "myorg" }, { organizationId: null }],
					archivedAt: null,
					sbStommeApprovedAt: { not: null },
				}),
			}),
		);
		const workbook = XLSX.read(await result.arrayBuffer(), { type: "array" });
		expect(workbook.SheetNames).toEqual([sheetName]);
		expect(workbook.Sheets[sheetName]).toMatchObject({
			G10: { v: 3 },
			H10: { v: 2 },
			I10: { v: -1 },
			J10: { v: 1 },
			O10: { v: "Pabeigta montāža." },
		});
	},
);

it("returns the same project's week as preview rows when a date inside the week is selected", async () => {
	const result = await send("week", "2026-01-07", site.id, "preview");
	expect(result.status).toBe(200);
	expect(result.headers.get("Content-Type")).toContain("application/json");
	expect(result.headers.get("Cache-Control")).toBe("private, no-store");
	expect(result.headers.has("Content-Disposition")).toBe(false);
	expect(await result.json()).toEqual({
		range: {
			mode: "week",
			from: "2026-01-05",
			through: "2026-01-11",
			week: 2,
			isoWeek: "2026-W02",
		},
		days: [
			{
				date: "2026-01-05",
				employed: 1,
				rows: [
					{
						id: "work:approved",
						work: "Walls / Plan 15 (gab)",
						unit: "gab",
						plannedQuantity: 3,
						actualQuantity: 2,
						hours: 1.5,
					},
				],
			},
		],
	});
	expect(tx.sitediaryrecords.findMany).toHaveBeenCalledTimes(1);
	expect(tx.sitediaryrecords.findMany).toHaveBeenCalledWith(
		expect.objectContaining({
			where: expect.objectContaining({
				siteId: site.id,
				Date: { gte: date, lt: new Date("2026-01-12") },
				OR: [{ organizationId: "myorg" }, { organizationId: null }],
				sbStommeApprovedAt: { not: null },
			}),
		}),
	);
});

it.each([undefined, "preview"] as const)(
	"rejects bad periods and foreign projects before reading report data (%s)",
	async (format) => {
		expect((await send("week", "2026-02-31", site.id, format)).status).toBe(
			400,
		);
		expect(requireSbStommeDiaryAccess).not.toHaveBeenCalled();
		jest
			.mocked(requireSbStommeDiaryAccess)
			.mockRejectedValueOnce(new Error("Nav piekļuves projektam."));
		expect(
			(await send("day", "2026-01-05", "foreign-project", format)).status,
		).toBe(403);
		expect(tx.sitediaryrecords.findMany).not.toHaveBeenCalled();
		expect(tx.constructionPlan.findMany).not.toHaveBeenCalled();
	},
);
