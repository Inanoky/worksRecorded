/** @jest-environment node */
import {
	AccessError,
	orderProjects,
	ReportClient,
	visibleTiles,
} from "./report-client";

const levels = [
	{ width: 2048, height: 1024 },
	{ width: 4096, height: 2048 },
];
const plan = {
	key: "first",
	label: "1. stāvs",
	scale: 100,
	width: 1024,
	height: 512,
	levels,
};
const floor = { ...plan, image: "blob:image" };
const site = "test-site";
const now = Date.now();
const controller = new AbortController();

afterEach(() => {
	jest.restoreAllMocks();
	jest.useRealTimers();
	Reflect.deleteProperty(globalThis, "caches");
});
it("loads no tiles for the overview and only visible tiles at each zoom", () => {
	const frame = { x: 0, y: 0, width: 1024, height: 512 };
	expect(visibleTiles(floor, levels, frame, 420)).toEqual([]);
	expect(visibleTiles(floor, levels, frame, 1700).map((t) => t.id)).toEqual([
		"0.0",
		"0.1",
	]);
	const detail = { x: 768, y: 256, width: 256, height: 256 };
	expect(visibleTiles(floor, levels, detail, 1100)).toEqual([
		{ id: "1.7", ...detail },
	]);
	expect(
		visibleTiles(
			floor,
			levels,
			{ x: -20, y: -10, width: 100, height: 100 },
			760,
		).map((t) => t.id),
	).toEqual(["1.0"]);
});
it("adds detail on portrait sheets when zoom passes their smaller overview", () => {
	const portrait = { ...floor, width: 512, height: 1024 };
	const frame = { x: 0, y: 0, width: 512, height: 256 };
	const tall = [{ width: 2048, height: 4096 }];
	expect(visibleTiles(portrait, tall, frame, 900)).toEqual([]);
	expect(visibleTiles(portrait, tall, frame, 1150).map((t) => t.id)).toEqual([
		"0.0",
		"0.1",
	]);
});
it("presents recent projects with plans first", () => {
	const entries = [
		{ id: "a", name: "Anna", hasPlans: false },
		{ id: "b", name: "Beta", hasPlans: true },
		{ id: "c", name: "Zeta", hasPlans: true },
	];
	expect(orderProjects(entries, ["a", "c"]).map((p) => p.id)).toEqual([
		"c",
		"b",
		"a",
	]);
});
it("deduplicates downloads, reuses only matching versions and rejects expired access", async () => {
	jest.useFakeTimers({ now });
	const cached = new Map<string, Response>();
	const storage = {
		match: async (key: string) => cached.get(key)?.clone(),
		put: async (key: string, value: Response) => cached.set(key, value),
		keys: async () => Array.from(cached.keys()),
	};
	Object.assign(globalThis, { caches: { open: async () => storage } });
	const fetcher = jest
		.spyOn(global, "fetch")
		.mockResolvedValueOnce(Response.json({ until: now + 30000 }))
		.mockImplementation(
			async () =>
				new Response("image", { headers: { "Content-Type": "image/webp" } }),
		);
	const client = await ReportClient.open("a".repeat(43));
	const tile = client.assets(site, plan);
	await expect(tile.load()).rejects.toBeInstanceOf(AccessError);
	await client.catalog(controller.signal);
	expect(fetcher).toHaveBeenCalledTimes(1);
	const first = tile.load();
	expect(tile.load()).toBe(first);
	expect((await first).type).toBe("image/webp");
	await tile.load();
	expect(fetcher).toHaveBeenCalledTimes(2);
	await client.assets(site, { ...plan, key: "revision" }).load();
	expect(fetcher).toHaveBeenCalledTimes(3);
	expect(
		fetcher.mock.calls.every(([url]) => !String(url).includes("a".repeat(43))),
	).toBe(true);
	jest.setSystemTime(now + 30001);
	await expect(tile.load()).rejects.toBeInstanceOf(AccessError);
});
it("keeps caches isolated by private link and clears data after access is revoked", async () => {
	const remove = jest.fn().mockResolvedValue(true);
	Object.assign(globalThis, { caches: { delete: remove } });
	const one = await ReportClient.open("a".repeat(43));
	const two = await ReportClient.open("b".repeat(43));
	expect(one.scope).not.toEqual(two.scope);
	jest
		.spyOn(global, "fetch")
		.mockResolvedValue(new Response(null, { status: 403 }));
	await expect(one.catalog(controller.signal)).rejects.toBeInstanceOf(
		AccessError,
	);
	expect(remove).toHaveBeenCalledWith(one.scope);
	expect(remove).not.toHaveBeenCalledWith(two.scope);
});
