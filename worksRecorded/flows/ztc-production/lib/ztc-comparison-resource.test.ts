import { ZtcComparisonResource } from "./ztc-comparison-resource";
import {
	mergeZtcComparisonResult,
	ZTC_PROJECT_COMPARISON_VERSION,
	type ZtcComparisonData,
	type ZtcComparisonResult,
} from "./ztc-project-comparison";

const site = (siteId = "a", revision = "first") => ({
	siteId,
	revision,
	name: siteId,
	projects: [],
	unassignedAdditionalHours: 0,
});
const cached = (): ZtcComparisonData => ({
	version: ZTC_PROJECT_COMPARISON_VERSION,
	scope: "user:org",
	sites: [site()],
	checkedAt: "2026-11-30T12:00:00Z",
});
const update = (patch = {}): ZtcComparisonResult => ({
	status: "ok",
	scope: "user:org",
	changedSites: [],
	siteIds: ["a"],
	checkedAt: "2026-11-30T12:01:00Z",
	...patch,
});

it("shows persistent data while synchronization is pending and deduplicates requests", async () => {
	let resolve: (value: ZtcComparisonResult) => void = () => {};
	const load = jest.fn(
		() =>
			new Promise<ZtcComparisonResult>((done) => {
				resolve = done;
			}),
	);
	const storage = {
		read: jest.fn(async () => cached()),
		write: jest.fn(async () => {}),
	};
	const resource = new ZtcComparisonResource("user:org", storage, load);
	const first = resource.refresh();
	expect(resource.refresh()).toBe(first);
	await resource.hydrate();
	await Promise.resolve();
	expect(resource.getSnapshot().data).toEqual(cached());
	expect(load).toHaveBeenCalledWith({ a: "first" });
	resolve(update());
	await first;
	expect(resource.getSnapshot()).toMatchObject({
		refreshing: false,
		error: null,
	});
	expect(resource.getSnapshot().data?.sites[0]).toEqual(site());
});

it("replaces changed site summaries and removes deleted sites and projects", () => {
	const data = cached();
	data.sites[0].projects.push({
		key: "old",
		name: "Dzēsts projekts",
		tasks: [],
		additionalHours: 0,
		additionalPay: 0,
		summary: {
			elementM2: null,
			technicalHours: 0,
			hours: 0,
			money: 0,
			costPerM2: null,
			laborNormTotal: {
				hours: 0,
				amount: 0,
				plannedHours: null,
				hoursDifference: null,
				actual: null,
				planned: null,
				difference: null,
			},
		},
	});
	data.sites.push(site("b"));
	const result = update({
		changedSites: [site("a", "second")],
		siteIds: ["a"],
	});
	if (result.status !== "ok") throw new Error("Expected update");
	const next = mergeZtcComparisonResult(data, result);
	expect(next.sites).toEqual([site("a", "second")]);
});

it("retains cached data on connection failure", async () => {
	const resource = new ZtcComparisonResource(
		"user:org",
		{ read: async () => cached(), write: async () => {} },
		async () => {
			throw new Error("offline");
		},
	);
	await resource.refresh();
	expect(resource.getSnapshot().data).toEqual(cached());
	expect(resource.getSnapshot().error).toContain("Neizdevās");
});

it.each([update({ scope: "other:org" }), { status: "denied" } as const])(
	"clears cached data when access or identity changes",
	async (result) => {
		const storage = {
			read: async () => cached(),
			write: jest.fn(async () => {}),
		};
		const resource = new ZtcComparisonResource(
			"user:org",
			storage,
			async () => result,
		);
		await resource.refresh();
		await Promise.resolve();
		expect(resource.getSnapshot()).toMatchObject({ data: null, denied: true });
		expect(storage.write).toHaveBeenCalledWith(null);
	},
);

it("does not hydrate another user's cache", async () => {
	const resource = new ZtcComparisonResource(
		"other:org",
		{ read: async () => cached(), write: async () => {} },
		async () => update(),
	);
	await resource.hydrate();
	expect(resource.getSnapshot().data).toBeNull();
});

it("reloads legacy cached summaries that lack the Project Kopsavilkums fields", async () => {
	const legacy = JSON.parse(JSON.stringify(cached()));
	legacy.version = 1;
	const load = jest.fn(async () => update({ changedSites: [site()] }));
	const resource = new ZtcComparisonResource(
		"user:org",
		{ read: async () => legacy, write: async () => {} },
		load,
	);
	await resource.hydrate();
	expect(resource.getSnapshot().data).toBeNull();
	await resource.refresh();
	expect(load).toHaveBeenCalledWith({});
	expect(resource.getSnapshot().data?.version).toBe(
		ZTC_PROJECT_COMPARISON_VERSION,
	);
});

it("ignores a late response after the resource is released", async () => {
	let resolve: (value: ZtcComparisonResult) => void = () => {};
	const write = jest.fn(async () => {});
	const resource = new ZtcComparisonResource(
		"user:org",
		{ read: async () => cached(), write },
		() =>
			new Promise((done) => {
				resolve = done;
			}),
	);
	const pending = resource.refresh();
	await resource.hydrate();
	await Promise.resolve();
	resource.release();
	resolve(update({ changedSites: [site("a", "late")] }));
	await pending;
	expect(resource.getSnapshot().data?.sites[0].revision).toBe("first");
	expect(write).not.toHaveBeenCalled();
});
