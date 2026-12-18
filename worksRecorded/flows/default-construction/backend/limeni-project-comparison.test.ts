/** @jest-environment node */
import { LIMENI_ORGANIZATION_ID } from "../lib/diary-photos";
import {
	loadLimeniProjectComparison,
	readLimeniComparisonRevision,
} from "./limeni-project-comparison";

const mockCache = new Map<string, unknown>();
const mockRevisions = jest.fn();
const mockSites = jest.fn();
const mockAnalytics = jest.fn();
const mockForma2 = jest.fn();

jest.mock("next/cache", () => ({
	unstable_cache:
		(load: () => Promise<unknown>, parts: string[]) => async () => {
			const key = JSON.stringify(parts);
			if (!mockCache.has(key)) mockCache.set(key, await load());
			return mockCache.get(key);
		},
}));
jest.mock("@/lib/dashboard/dashboard-request-data", () => ({}));
jest.mock("@/lib/utils/super-user", () => ({}));
jest.mock("@/lib/fima/diary-collaboration", () => ({
	isFimaDiary: () => true,
}));
jest.mock("@/lib/utils/db", () => ({
	prisma: {
		$queryRaw: () => mockRevisions(),
		site: { findMany: (args: unknown) => mockSites(args) },
		analytics: { findMany: (args: unknown) => mockAnalytics(args) },
	},
}));
jest.mock("./forma2-data-read", () => ({
	analyticsRoot: () => ({}),
	getForma2DocumentState: () => ({ state: { document: { positions: [{}] } } }),
	loadDefaultConstructionForma2Data: (id: string) => mockForma2(id),
}));

beforeEach(() => {
	jest.resetAllMocks();
	mockCache.clear();
	mockSites.mockImplementation(({ where, select }) => {
		expect(where.organizationId).toBe(LIMENI_ORGANIZATION_ID);
		return where.id.in.map((id: string) =>
			select.sitediaryrecords
				? { id, sitediaryrecords: [], Documents: [] }
				: {
						id,
						name: id,
						organizationId: LIMENI_ORGANIZATION_ID,
						bisCaseId: id === "excluded" ? "case" : null,
					},
		);
	});
	mockAnalytics.mockImplementation(({ where }) =>
		where.siteId.in.includes("estimate")
			? [{ siteId: "estimate", currentWeekProgress: {} }]
			: [],
	);
	mockForma2.mockResolvedValue({
		state: { document: { positions: [] }, allocations: [] },
		sources: [],
		measuredQuantities: new Map(),
	});
});

it("uses a private ETag per user and per combination of project revisions", async () => {
	mockRevisions.mockResolvedValue([
		{ id: "a", revision: "1" },
		{ id: "b", revision: "2" },
	]);
	const initial = await readLimeniComparisonRevision("user:limeni");
	expect(initial.revisions).toEqual(
		new Map([
			["a", "1"],
			["b", "2"],
		]),
	);
	expect((await readLimeniComparisonRevision("user:limeni")).etag).toBe(
		initial.etag,
	);
	expect((await readLimeniComparisonRevision("other:limeni")).etag).not.toBe(
		initial.etag,
	);
	mockRevisions.mockResolvedValue([
		{ id: "a", revision: "3" },
		{ id: "b", revision: "2" },
	]);
	expect((await readLimeniComparisonRevision("user:limeni")).etag).not.toBe(
		initial.etag,
	);
});

it("batches cold reads and reuses authorized project summaries across requests", async () => {
	const revisions = new Map([
		["a", "a1"],
		["estimate", "e1"],
		["b", "b1"],
		["excluded", "x1"],
	]);
	const first = await loadLimeniProjectComparison(revisions);
	expect(first.projects.map(({ id, source }) => [id, source])).toEqual([
		["a", "journal"],
		["estimate", "forma2"],
		["b", "journal"],
	]);
	expect(mockSites).toHaveBeenCalledTimes(2);
	expect(mockAnalytics).toHaveBeenCalledTimes(1);
	expect(mockForma2).toHaveBeenCalledTimes(1);
	mockSites.mockClear();
	expect(await loadLimeniProjectComparison(revisions)).toEqual(first);
	expect(mockSites).not.toHaveBeenCalled();
	revisions.set("b", "b2");
	revisions.delete("a");
	const changed = await loadLimeniProjectComparison(revisions);
	expect(changed.projects.map(({ id }) => id)).toEqual(["estimate", "b"]);
	expect(mockForma2).toHaveBeenCalledTimes(1);
	expect(mockSites.mock.calls.map(([args]) => args.where.id.in)).toEqual([
		["b"],
		["b"],
	]);
	revisions.set("estimate", "e2");
	await loadLimeniProjectComparison(revisions);
	expect(mockForma2).toHaveBeenCalledTimes(2);
	expect(mockSites.mock.lastCall?.[0].where.id.in).toEqual(["estimate"]);
});

it("does not cache a failed calculation", async () => {
	const revisions = new Map([["a", "a1"]]);
	mockSites.mockRejectedValueOnce(new Error("offline"));
	await expect(loadLimeniProjectComparison(revisions)).rejects.toThrow(
		"offline",
	);
	expect((await loadLimeniProjectComparison(revisions)).projects).toHaveLength(
		1,
	);
});
