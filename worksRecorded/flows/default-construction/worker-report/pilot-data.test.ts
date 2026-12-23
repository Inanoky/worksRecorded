/** @jest-environment node */
import { createHash } from "node:crypto";
import { NextRequest } from "next/server";
import { GET } from "@/app/api/public/limeni-pilot/route";
import { prisma } from "@/lib/utils/db";
import { LIMENI_ORGANIZATION_ID as org } from "../lib/diary-photos";
import { previewSource } from "../visual/preview-revision";
import { authenticate, reportCookie } from "./pilot-data";
import { AccessError, ReportClient } from "./report-client";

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
	new NextRequest(
		`https://example.test/api/public/limeni-pilot?action=${params}`,
		{
			headers: { authorization: `Bearer ${key}` },
		},
	);
beforeEach(() => {
	jest.clearAllMocks();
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
const resume = (cookie: string, authorization?: string) =>
	GET(
		new NextRequest(
			"https://example.test/api/public/limeni-pilot?action=load",
			{
				headers: {
					cookie,
					...(authorization === undefined ? {} : { authorization }),
				},
			},
		),
	);
it("reopens the form with the same cache and plans after the scanning tab is gone", async () => {
	const site = "22222222-2222-4333-8444-555555555555";
	(prisma.workers.findMany as jest.Mock).mockResolvedValue([{ name: "Anna" }]);
	(prisma.site.findMany as jest.Mock).mockResolvedValue([
		{ id: site, name: "Objekts", Documents: [{ id: "doc" }] },
	]);
	(prisma.$queryRaw as jest.Mock).mockResolvedValue([]);
	const signal = new AbortController().signal;
	let cookie = "";
	const fetcher = jest
		.spyOn(global, "fetch")
		.mockImplementation(async (url, init) => {
			const headers = new Headers(init?.headers);
			if (init?.credentials === "same-origin" && cookie)
				headers.set("cookie", cookie);
			const response = await GET(
				new NextRequest(new URL(String(url), "https://example.test"), {
					headers,
				}),
			);
			const issued = response.headers.get("set-cookie");
			if (issued) {
				expect(issued).toContain("Path=/api/public/limeni-pilot;");
				expect(issued).toContain("HttpOnly");
				expect(issued).toContain("Secure");
				expect(issued).toMatch(/SameSite=strict/i);
				expect(issued).toContain(
					`Expires=${new Date(config.until).toUTCString()}`,
				);
				expect(issued).not.toContain("Domain=");
				expect(cookie).toBe("");
				cookie = issued.split(";")[0];
			}
			return response;
		});
	const scan = await ReportClient.open(token);
	const first = await scan.catalog(signal);
	expect(cookie).toMatch(new RegExp(`^${reportCookie}=`));
	const reopened = await ReportClient.open("");
	expect(reopened.scope).toBe("");
	expect(await reopened.catalog(signal)).toEqual(first);
	expect(reopened.scope).toEqual(scan.scope);
	expect(await reopened.plans(site, signal)).toEqual([]);
	expect(fetcher).toHaveBeenCalledTimes(3);
	for (const [url, init] of fetcher.mock.calls.slice(1)) {
		expect(String(url)).not.toContain(token);
		expect(new Headers(init?.headers).has("authorization")).toBe(false);
	}
});
it("rejects expired or replaced cookies and explicitly invalid QR codes before accessing data", async () => {
	const cookie = `${reportCookie}=${token}`;
	for (const authorization of ["Bearer invalid", `Bearer ${"x".repeat(43)}`]) {
		const denied = await resume(cookie, authorization);
		expect(denied.status).toBe(403);
		expect(denied.headers.get("set-cookie")).toBeNull();
	}
	for (const changed of [
		{ until: Date.now() },
		{ tokenHash: "0".repeat(64) },
	]) {
		process.env.LIMENI_MOBILE_REPORT = JSON.stringify({
			...config,
			...changed,
		});
		const denied = await resume(cookie);
		expect(denied.status).toBe(403);
		expect(denied.headers.get("set-cookie")).toContain("Max-Age=0");
	}
	expect(prisma.site.findMany).not.toHaveBeenCalled();
});
it("requires a QR code on a device with no cookie and never clears unrelated caches", async () => {
	const denied = await resume("");
	expect(denied.status).toBe(403);
	expect(denied.headers.get("set-cookie")).toBeNull();
	jest.spyOn(global, "fetch").mockResolvedValue(denied);
	const client = await ReportClient.open("");
	await expect(
		client.catalog(new AbortController().signal),
	).rejects.toBeInstanceOf(AccessError);
	expect(prisma.workers.findMany).not.toHaveBeenCalled();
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
