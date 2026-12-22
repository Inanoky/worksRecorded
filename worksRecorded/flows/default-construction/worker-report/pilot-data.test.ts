/** @jest-environment node */
import { createHash } from "node:crypto";
import { GET } from "@/app/api/public/limeni-pilot/route";
import { prisma } from "@/lib/utils/db";
import { LIMENI_ORGANIZATION_ID as org } from "../lib/diary-photos";
import { previewSource } from "../visual/preview-revision";
import { authenticate } from "./pilot-data";

jest.mock("server-only", () => ({}));
jest.mock("@/lib/utils/db", () => ({
	prisma: {
		workers: { findMany: jest.fn() },
		site: { findMany: jest.fn() },
		documents: { findMany: jest.fn() },
		$queryRaw: jest.fn(),
	},
}));
const old = process.env.LIMENI_MOBILE_REPORT;
const token = "t".repeat(43);
const config = {
	tokenHash: createHash("sha256").update(token).digest("hex"),
	until: Date.now() + 99999,
	siteId: "11111111-2222-4333-8444-555555555555",
};
const req = (params: string, key = token) =>
	new Request(`https://example.test/?action=${params}`, {
		headers: { authorization: `Bearer ${key}` },
	});
beforeEach(() => {
	process.env.LIMENI_MOBILE_REPORT = JSON.stringify(config);
});
afterEach(() => {
	jest.restoreAllMocks();
	if (old === undefined) delete process.env.LIMENI_MOBILE_REPORT;
	else process.env.LIMENI_MOBILE_REPORT = old;
});
it("denies missing, invalid and expired pilot links before loading any project data", async () => {
	expect((await GET(req("load", ""))).status).toBe(403);
	expect((await GET(req("load", "x".repeat(43)))).status).toBe(403);
	process.env.LIMENI_MOBILE_REPORT = JSON.stringify({
		...config,
		until: Date.now() - 1,
	});
	expect(authenticate(req("load"))).toBeNull();
	expect(prisma.site.findMany).not.toHaveBeenCalled();
});
it("only returns Līmeni display names, projects and availability in the initial response", async () => {
	(prisma.workers.findMany as jest.Mock).mockResolvedValue([
		{ name: "Anna", surname: "Testa", phone: "private" },
	]);
	(prisma.site.findMany as jest.Mock).mockResolvedValue([
		{ id: config.siteId, name: "Pirmais", Documents: [{ id: "private" }] },
	]);
	const result = await GET(req("load"));
	expect(result.headers.get("cache-control")).toContain("no-store");
	expect(await result.json()).toEqual({
		workers: ["Anna Testa"],
		projects: [{ id: config.siteId, name: "Pirmais", hasPlans: true }],
		initialSite: config.siteId,
		until: config.until,
	});
	expect(prisma.site.findMany).toHaveBeenCalledWith(
		expect.objectContaining({ where: { organizationId: org } }),
	);
	expect(prisma.workers.findMany).toHaveBeenCalledWith({
		where: {
			OR: [
				{ organizationId: org },
				{ organizationId: null, Site: { organizationId: org } },
			],
		},
		select: { name: true, surname: true },
	});
	expect(prisma.$queryRaw).not.toHaveBeenCalled();
});
it("resolves calibrated pages, omits storage URLs and blocks unknown or uncalibrated tiles", async () => {
	const url = "https://utfs.io/private.pdf";
	const source = previewSource(url);
	const page = {
		page: 1,
		width: 750,
		height: 720,
		scales: [25, 100],
		url: "https://utfs.io/private.webp",
		tiles: {
			version: 1,
			size: 1024,
			levels: [
				{ width: 1024, height: 1024, urls: ["https://utfs.io/tile.png"] },
			],
		},
	};
	(prisma.$queryRaw as jest.Mock).mockResolvedValue([
		{ id: "plan", url, meta: { location: "1. stāvs", pageScales: { 1: 50 } } },
	]);
	(prisma.documents.findMany as jest.Mock).mockResolvedValue([
		{
			id: `visual-preview:plan:${source}`,
			description: JSON.stringify({
				version: 1,
				source,
				pages: [page, { ...page, page: 2 }],
			}),
		},
	]);
	const response = await GET(req(`plans&site=${config.siteId}`));
	const plans = await response.json();
	expect(JSON.stringify(plans)).not.toContain("utfs.io");
	expect(plans[0].scale).toBe(50);
	expect(plans[1].reason).toBe("Jāprecizē mērogs");
	const fetchImage = jest
		.spyOn(global, "fetch")
		.mockResolvedValue(
			new Response("image", { headers: { "Content-Type": "image/png" } }),
		);
	const asset = `asset&site=${config.siteId}&key=`;
	for (const key of [
		plans[1].key,
		`${plans[0].key}&tile=0.1`,
		`${plans[0].key}&tile=other`,
		"0".repeat(64),
	])
		expect((await GET(req(asset + key))).status).toBe(404);
	expect(fetchImage).not.toHaveBeenCalled();
	const image = await GET(req(`${asset + plans[0].key}&tile=0.0`));
	expect(image.status).toBe(200);
	expect(fetchImage).toHaveBeenCalledWith(
		"https://utfs.io/tile.png",
		expect.anything(),
	);
});
