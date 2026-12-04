import type { Prisma } from "@prisma/client";
import { FLOW_MODULE_KEYS } from "@/lib/flows/types";
import {
	getZtcComparisonContext,
	loadZtcProjectComparison,
} from "./project-comparison";

const mockUser = jest.fn();
const mockAccount = jest.fn();
const mockFlow = jest.fn();
jest.mock("@/lib/utils/requireUser", () => ({ requireUser: () => mockUser() }));
jest.mock("@/lib/utils/db", () => ({
	prisma: {
		user: { findUnique: (...args: unknown[]) => mockAccount(...args) },
	},
}));
jest.mock("@/lib/flows/resolve-flow-module-server", () => ({
	resolveFlowModuleKeyForRuntime: (...args: unknown[]) => mockFlow(...args),
}));

beforeEach(() => {
	jest.clearAllMocks();
	mockUser.mockResolvedValue({ id: "user" });
	mockAccount.mockResolvedValue({ organizationId: "org" });
	mockFlow.mockResolvedValue(FLOW_MODULE_KEYS.ZTC_PRODUCTION);
});

it("gets the comparison scope from the signed-in account", async () => {
	expect(await getZtcComparisonContext()).toEqual({
		organizationId: "org",
		scope: "user:org",
	});
	expect(mockAccount).toHaveBeenCalledWith({
		where: { id: "user" },
		select: { organizationId: true },
	});
	expect(mockFlow).toHaveBeenCalledWith({ organizationId: "org" });
});

it("denies other flows and accounts without an organization", async () => {
	mockFlow.mockResolvedValue(FLOW_MODULE_KEYS.DEFAULT_CONSTRUCTION);
	expect(await getZtcComparisonContext()).toBeNull();
	mockAccount.mockResolvedValue(null);
	expect(await getZtcComparisonContext()).toBeNull();
});

it("does not load business data when authentication fails", async () => {
	mockUser.mockRejectedValue(new Error("login required"));
	await expect(getZtcComparisonContext()).rejects.toThrow("login required");
	expect(mockAccount).not.toHaveBeenCalled();
});

function database() {
	const mocks = {
		site: {
			findMany: jest.fn(async () => [
				{ id: "a", name: "Ražotne" },
				{ id: "b", name: "Darbnīca" },
			]),
		},
		$queryRaw: jest.fn(async () => [
			{ siteId: "a", revision: "first" },
			{ siteId: "b", revision: "second" },
		]),
		ztcRecords: {
			findMany: jest.fn(async () => [
				{
					siteId: "b",
					Date: new Date("2026-11-30"),
					Location: "P1",
					Works: "Montāža",
					Units: "m2",
					Amounts: 20,
					TimeInvolved: 12,
					Location_Custom_2: "5",
				},
			]),
		},
		ztcSiteConfiguration: {
			findMany: jest.fn(async () => [
				{
					siteId: "b",
					siteDiaryRecordsMap: { otherSettings: { marker: "saved" } },
				},
			]),
		},
	};
	return { mocks, db: mocks as unknown as Prisma.TransactionClient };
}
const context = { organizationId: "org", scope: "user:org" };

it("returns no summaries or diary rows when workspace revisions are unchanged", async () => {
	const { db, mocks } = database();
	const rates = jest.fn(() => []);
	const result = await loadZtcProjectComparison(
		db,
		context,
		{ a: "first", b: "second", foreign: "ignored" },
		rates,
	);
	expect(result).toMatchObject({
		status: "ok",
		changedSites: [],
		siteIds: ["a", "b"],
	});
	expect(mocks.ztcRecords.findMany).not.toHaveBeenCalled();
	expect(mocks.ztcSiteConfiguration.findMany).not.toHaveBeenCalled();
	expect(rates).not.toHaveBeenCalled();
	expect(mocks.site.findMany).toHaveBeenCalledWith(
		expect.objectContaining({ where: { organizationId: "org" } }),
	);
	const sql = mocks.$queryRaw.mock.calls[0] as unknown as [
		{ values: unknown[]; sql: string },
	];
	expect(sql[0].values).toContain("org");
	expect(sql[0].values).not.toContain("foreign");
});

it("batch loads only changed workspaces and returns aggregates without raw records", async () => {
	const { db, mocks } = database();
	const rates = jest.fn(() => [
		{
			projectName: "Visi projekti",
			works: [
				{ task: "Montāža", unit: "m2" as const, rate: "5", laborNorm: "0.5" },
			],
		},
	]);
	const result = await loadZtcProjectComparison(
		db,
		context,
		{ a: "first", b: "old" },
		rates,
	);
	expect(mocks.ztcRecords.findMany).toHaveBeenCalledTimes(1);
	expect(mocks.ztcRecords.findMany).toHaveBeenCalledWith(
		expect.objectContaining({
			orderBy: [
				{ Date: "desc" },
				{ Date_Custom_1: "desc" },
				{ createdAt: "desc" },
				{ id: "desc" },
			],
			where: expect.objectContaining({
				organizationId: "org",
				siteId: { in: ["b"] },
				Date_Custom_2: { not: null },
			}),
		}),
	);
	expect(mocks.ztcSiteConfiguration.findMany).toHaveBeenCalledWith({
		where: { siteId: { in: ["b"] } },
		select: { siteId: true, siteDiaryRecordsMap: true },
	});
	expect(result).toMatchObject({
		changedSites: [
			{
				siteId: "b",
				revision: "second",
				projects: [
					{ name: "P1", tasks: [{ hours: 12, plannedHours: 10, pay: 100 }] },
				],
			},
		],
	});
	expect(rates).toHaveBeenCalledWith(
		expect.objectContaining({
			otherSettings: expect.objectContaining({ marker: "saved" }),
		}),
	);
	expect(JSON.stringify(result)).not.toContain('"Date"');
	expect(JSON.stringify(result)).not.toContain('"Comments_Custom_2"');
});

it("returns an empty catalog to remove cached data when all sites are deleted", async () => {
	const { db, mocks } = database();
	mocks.site.findMany.mockResolvedValue([]);
	const result = await loadZtcProjectComparison(
		db,
		context,
		{ a: "first" },
		() => [],
	);
	expect(result).toMatchObject({ status: "ok", siteIds: [], changedSites: [] });
	expect(mocks.$queryRaw).not.toHaveBeenCalled();
});

it("fails rather than marking missing source revisions as unchanged", async () => {
	const { db, mocks } = database();
	mocks.$queryRaw.mockResolvedValue([]);
	await expect(
		loadZtcProjectComparison(db, context, {}, () => []),
	).rejects.toThrow("pārbaudīt");
});
