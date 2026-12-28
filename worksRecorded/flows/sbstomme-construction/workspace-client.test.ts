/** @jest-environment node */
import { indexedDB } from "fake-indexeddb";
import {
	createWorkspaceStore,
	type WorkspaceDescriptor,
} from "@/components/projects/workspace-store";
import { createSbClient } from "./workspace-client";
import {
	identityKey,
	projectDisk,
	purgeSites,
	recentSites,
} from "./workspace-disk";
import { journalDelta, sectionResponse } from "./workspace-response";
import { firstPage, type JournalPage } from "./workspace-sync";

const descriptor: WorkspaceDescriptor = {
	siteId: "alpha",
	userId: "one",
	organizationId: "org",
	flowModuleKey: "sbstomme-construction",
	name: "Alpha",
	sbStommeRole: "foreman",
	sbStomme: { language: "lv", owner: false },
};
const env = { indexedDB: globalThis.indexedDB, fetch: globalThis.fetch };
const identity = identityKey("one", "org");
function page(...rows: [string, string][]): JournalPage {
	return {
		rows: rows.map(([id, Works]) => ({ id, Works })) as JournalPage["rows"],
		page: 1,
		pageSize: 75,
		totalPages: 1,
		totalCount: rows.length,
	};
}
beforeEach(() => {
	Object.assign(globalThis, { indexedDB });
});
afterEach(async () => {
	await purgeSites(identity);
	Object.assign(globalThis, env);
});

it("resolves every project section, enforces summary access and drops old route content on role changes", () => {
	const store = createWorkspaceStore("one", "org");
	const root = "/dashboard/sites/alpha/";
	const path = `${root}dashboard`;
	expect(store.hasRoute(path)).toBe(false);
	store.register(descriptor);
	for (const tab of [
		"dashboard",
		"analytics",
		"reports",
		"siteDiary",
		"settings?section=team",
		"legacy-diary",
		"tools",
		"dashboard?pienemsanas=approved&week=2026-12-10",
	])
		expect(store.hasRoute(root + tab)).toBe(true);
	expect(store.hasRoute(`${root}owner`)).toBe(false);
	expect(
		store.resolveHref(`${root}inspections?week=2026-12-17&status=pending`),
	).toBe(`${root}dashboard?pienemsanas=pending&week=2026-12-14`);
	expect(store.resolveHref(`${root}deviations?status=open`)).toBe(
		`${root}dashboard?neatbilstibas=open`,
	);
	expect(store.hasRoute(`${root}tools/export`)).toBe(false);
	const owner = { ...descriptor, sbStomme: { language: "lv", owner: true } };
	store.registerRoute(owner, `${root}owner`, "summary");
	expect(store.hasRoute(`${root}owner`)).toBe(true);
	store.register(descriptor);
	expect(store.hasRoute(`${root}owner`)).toBe(false);
	expect(store.getSnapshot()[0].routes.size).toBe(0);
});

it("sends changed rows only, reconciles order and removals, and has no response body for unchanged pages", async () => {
	const original = page(["a", "A"], ["b", "B"], ["c", "C"]);
	const updated = page(["c", "C"], ["a", "edited"], ["d", "new"]);
	const replies = [original, updated, updated];
	const parts: unknown[] = [];
	globalThis.fetch = jest.fn(
		async (_url: RequestInfo | URL, init?: RequestInit) => {
			const request = new Request("http://localhost", init);
			const next = replies.shift();
			if (!next) throw new Error("Unexpected request");
			const { known } = await request.json();
			const response = sectionResponse(request, next, next, known);
			parts.push(await response.clone().text());
			return response;
		},
	);
	const client = createSbClient(descriptor, jest.fn());
	const pending = client.load("journal", firstPage);
	expect(client.load("journal", firstPage)).toBe(pending);
	expect(await pending).toEqual(original);
	expect(await client.load("journal", firstPage, true)).toEqual(updated);
	expect(
		JSON.parse(String(parts[1])).delta.changed.map(
			(row: { id: string }) => row.id,
		),
	).toEqual(["a", "d"]);
	const existing = client.read("journal", firstPage).data;
	expect(await client.load("journal", firstPage, true)).toBe(existing);
	expect(parts[2]).toBe("");
	expect(await client.load("journal", firstPage)).toBe(existing);
	expect(globalThis.fetch).toHaveBeenCalledTimes(3);
});

it("restores a revalidated snapshot after invalidation even if the server responds unchanged", async () => {
	const client = createSbClient(descriptor, jest.fn());
	const original = page(["a", "saved"]);
	globalThis.fetch = jest
		.fn()
		.mockResolvedValueOnce(
			Response.json(journalDelta(original), { headers: { ETag: '"v1"' } }),
		)
		.mockResolvedValueOnce(new Response(null, { status: 304 }));
	client.visit();
	await client.load("journal", firstPage);
	client.invalidate("journal");
	expect((await projectDisk(descriptor).restore())?.journal).toBeUndefined();
	await client.load("journal", firstPage);
	const next = createSbClient(descriptor, jest.fn());
	await next.restore();
	expect(next.read("journal", firstPage).data).toEqual(original);
});

it("never restores another identity, project or role, retains five visited sites and clears revoked projects", async () => {
	const disk = projectDisk(descriptor);
	await disk.visit();
	const value = { value: page(["a", "A"]), version: "v1" };
	await disk.save("journal", value);
	const fresh = createSbClient(descriptor, jest.fn());
	await fresh.restore();
	expect(fresh.read("journal", firstPage).data).toEqual(value.value);
	expect(fresh.read("journal", firstPage).freshUntil).toBe(0);
	expect(
		await projectDisk({ ...descriptor, userId: "other" }).restore(),
	).toBeUndefined();
	expect(
		await projectDisk({ ...descriptor, organizationId: "different" }).restore(),
	).toBeUndefined();
	expect(
		await projectDisk({
			...descriptor,
			sbStommeRole: "project_manager",
		}).restore(),
	).toBeUndefined();
	expect(await disk.restore()).toBeUndefined();
	await disk.visit();
	await disk.save("journal", value);
	for (const siteId of ["b", "c", "d", "e", "f"])
		await projectDisk({ ...descriptor, siteId }).visit();
	expect(await recentSites(identity)).toEqual(["f", "e", "d", "c", "b"]);
	expect(await disk.restore()).toBeUndefined();
	await purgeSites(identity, "f");
	expect(await recentSites(identity)).toEqual(["e", "d", "c", "b"]);
	await purgeSites(identity);
	expect(await recentSites(identity)).toEqual([]);
});

it("restores even on a failed background check, rejects superseded responses and stops on denial", async () => {
	const deny = jest.fn();
	const client = createSbClient(descriptor, deny);
	const deferred = Promise.withResolvers<Response>();
	const initial = page(["a", "old"]);
	const fresh = page(["a", "new"]);
	globalThis.fetch = jest
		.fn()
		.mockResolvedValueOnce(Response.json(journalDelta(initial)))
		.mockRejectedValueOnce(new Error("offline"))
		.mockReturnValueOnce(deferred.promise)
		.mockResolvedValueOnce(Response.json(journalDelta(fresh)))
		.mockResolvedValueOnce(new Response(null, { status: 403 }));
	await client.load("journal", firstPage);
	await expect(client.load("journal", firstPage, true)).rejects.toThrow(
		"offline",
	);
	expect(client.read("journal", firstPage).data).toEqual(initial);
	expect(client.failed()).toBe(true);
	const delayed = client.load("journal", firstPage, true);
	client.invalidate("journal");
	await client.load("journal", firstPage);
	deferred.resolve(Response.json(journalDelta(initial)));
	await expect(delayed).rejects.toMatchObject({ name: "AbortError" });
	expect(client.read("journal", firstPage).data).toEqual(fresh);
	expect(client.failed()).toBe(false);
	await expect(client.load("owner")).rejects.toThrow();
	expect(deny).not.toHaveBeenCalled();
	await expect(client.load("settings")).rejects.toThrow();
	expect(deny).toHaveBeenCalledTimes(1);
});
