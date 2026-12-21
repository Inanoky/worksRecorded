import { LIMENI_ORGANIZATION_ID } from "@/flows/default-construction/lib/diary-photos";
import {
	createWorkspaceStore,
	retainProjectFlow,
	type WorkspaceDescriptor,
} from "./workspace-store";

const descriptor = (
	siteId: string,
	extra: Partial<WorkspaceDescriptor> = {},
): WorkspaceDescriptor => ({
	siteId,
	name: siteId,
	userId: "user",
	organizationId: "org",
	flowModuleKey: "default-construction",
	...extra,
});
const href = (id: string) => `/dashboard/sites/${id}/dashboard`;

it("opens each SB Stomme workspace once across the diary and Forma 2 journey", () => {
	const store = createWorkspaceStore("user", "org");
	const routeRequests: string[] = [];
	for (const [siteId, tab] of [
		["a", "dashboard"],
		["a", "analytics"],
		["a", "dashboard"],
		["b", "dashboard"],
		["b", "analytics"],
	]) {
		const path = `/dashboard/sites/${siteId}/${tab}`;
		if (!store.hasRoute(path)) {
			routeRequests.push(path);
			store.registerRoute(
				descriptor(siteId, { flowModuleKey: "sbstomme-construction" }),
				path,
				"Standard diary",
			);
		}
		store.visit(path);
	}
	expect(routeRequests).toEqual([href("a"), href("b")]);
	expect(store.hasRoute("/dashboard/sites/a/settings")).toBe(false);
	store.remove("a");
	expect(store.hasRoute(href("a"))).toBe(false);
});

it("waits for the main SB Stomme diary route to be registered and still opens the work review locally", () => {
	const store = createWorkspaceStore("user", "org");
	const sbStomme = descriptor("a", { flowModuleKey: "sbstomme-construction" });
	store.register(sbStomme);
	expect(store.hasRoute(href("a"))).toBe(false);
	expect(store.hasRoute("/dashboard/sites/a/siteDiary")).toBe(true);
	expect(store.hasRoute("/dashboard/sites/a/analytics")).toBe(true);
	expect(store.hasRoute("/dashboard/sites/a/reports")).toBe(true);
	expect(store.hasRoute("/dashboard/sites/a/deviations")).toBe(false);
	expect(
		store.hasRoute("/dashboard/sites/a/deviations?status=open&page=2"),
	).toBe(false);
	expect(
		store.hasRoute(
			"/dashboard/sites/a/inspections?week=2026-12-14&status=pending",
		),
	).toBe(false);
	expect(store.hasRoute("/dashboard/sites/b/inspections")).toBe(false);
	expect(store.hasRoute("/dashboard/sites/b/reports")).toBe(false);
	store.register(descriptor("b"));
	expect(store.hasRoute("/dashboard/sites/b/inspections")).toBe(false);
	expect(store.hasRoute("/dashboard/sites/b/reports")).toBe(false);

	store.registerRoute(sbStomme, href("a"), "Standard diary");
	expect(store.hasRoute(href("a"))).toBe(true);
});

it("retains five recent projects and evicts the least recently used project", () => {
	const store = createWorkspaceStore("user", "org");
	for (const id of ["a", "b", "c", "d", "e"])
		store.registerRoute(descriptor(id), href(id), id);
	store.visit(href("a"));
	store.registerRoute(descriptor("f"), href("f"), "f");
	expect(store.getSnapshot().map((entry) => entry.descriptor.siteId)).toEqual([
		"c",
		"d",
		"e",
		"a",
		"f",
	]);
	expect(store.hasRoute(href("a"))).toBe(true);
	expect(store.hasRoute(href("b"))).toBe(false);
});
it("preserves drafts and evicts another project instead", () => {
	const store = createWorkspaceStore("user", "org");
	for (const id of ["a", "b", "c", "d", "e"])
		store.registerRoute(descriptor(id), href(id), id);
	store.protect("a", "edit", true);
	store.registerRoute(descriptor("f"), href("f"), "f");
	expect(store.hasRoute(href("a"))).toBe(true);
	expect(store.hasRoute(href("b"))).toBe(false);
	expect(store.getSnapshot()).toHaveLength(5);
});
it("pins unsaved projects if all five have drafts and trims after a draft is resolved", () => {
	const store = createWorkspaceStore("user", "org");
	for (const id of ["a", "b", "c", "d", "e"]) {
		store.registerRoute(descriptor(id), href(id), id);
		store.protect(id, "edit", true);
	}
	store.registerRoute(descriptor("f"), href("f"), "f");
	expect(store.hasRoute(href("f"))).toBe(true);
	expect(store.getSnapshot()).toHaveLength(6);
	store.protect("a", "edit", false);
	expect(store.getSnapshot()).toHaveLength(5);
	expect(store.hasRoute(href("a"))).toBe(false);
});
it("retains all visited views, query strings and the last selected view per project", () => {
	const store = createWorkspaceStore("user", "org");
	store.registerRoute(descriptor("a"), href("a"), "diary");
	const analytics = "/dashboard/sites/a/analytics?period=October";
	store.registerRoute(descriptor("a"), analytics, "analytics");
	store.visit(analytics);
	expect(store.preferredHref("a", href("a"))).toBe(analytics);
	expect(store.hasRoute(analytics)).toBe(true);
	expect(store.hasRoute(href("a"))).toBe(true);
	expect(store.hasRoute("/dashboard/sites/a/analytics?period=September")).toBe(
		false,
	);
});
it("does not retain TGEM or ZTC, or mix users and organizations", () => {
	const store = createWorkspaceStore("user", "org");
	for (const flowModuleKey of ["tgem-invoice-approval", "ztc-production"]) {
		expect(retainProjectFlow(flowModuleKey)).toBe(false);
		store.registerRoute(
			descriptor(flowModuleKey, { flowModuleKey }),
			href(flowModuleKey),
			"private",
		);
	}
	store.registerRoute(
		descriptor("another-user", { userId: "another-user" }),
		href("another-user"),
		"private",
	);
	store.registerRoute(
		descriptor("another-org", { organizationId: "another-org" }),
		href("another-org"),
		"private",
	);
	expect(store.getSnapshot()).toEqual([]);
	for (const flowModuleKey of [
		"default-construction",
		"default-production",
		"fima",
		"sprinkler-attendance",
	])
		expect(retainProjectFlow(flowModuleKey)).toBe(true);
});
it("reuses authorized preloaded Limeni and FIMA views without inventing other cached routes", () => {
	const store = createWorkspaceStore("user", "org");
	store.registerRoute(
		descriptor("limeni", { visualPreload: true }),
		href("limeni"),
		null,
	);
	store.registerRoute(
		descriptor("fima", { fimaActs: true, fimaForma2: true }),
		href("fima"),
		null,
	);
	expect(store.hasRoute("/dashboard/sites/limeni/izpildshemas")).toBe(true);
	expect(store.hasRoute("/dashboard/sites/limeni/settings")).toBe(true);
	expect(store.hasRoute("/dashboard/sites/limeni/settings?bis=connected")).toBe(
		true,
	);
	expect(store.hasRoute("/dashboard/sites/fima/acts")).toBe(true);
	expect(store.hasRoute("/dashboard/sites/fima/analytics")).toBe(true);
	expect(store.hasRoute("/dashboard/sites/fima/settings")).toBe(false);
});
it("loads spending through its route before retaining it for later visits", () => {
	const store = createWorkspaceStore("user", "org");
	const project = descriptor("limeni", { visualPreload: true });
	const spending = "/dashboard/sites/limeni/spending";
	store.registerRoute(project, href("limeni"), "diary");
	expect(store.hasRoute(spending)).toBe(false);
	store.registerRoute(project, spending, "financial analytics");
	store.visit(href("limeni"));
	expect(store.hasRoute(spending)).toBe(true);
	expect(store.getSnapshot()[0].routes.get(spending)?.content).toBe(
		"financial analytics",
	);
	expect(store.hasRoute(`${spending}?section=PA1.1`)).toBe(false);
});
it("clears retained content and protections when access is removed or identity ends", () => {
	const store = createWorkspaceStore("user", "org");
	store.registerRoute(descriptor("a"), href("a"), "private");
	store.protect("a", "edit", true);
	store.remove("a");
	expect(store.isProtected("a")).toBe(false);
	store.registerRoute(descriptor("b"), href("b"), "private");
	store.clear();
	expect(store.getSnapshot()).toEqual([]);
});

it("retains the comparison only for Līmeni, from its first authorized visit", () => {
	const path = "/dashboard/project-comparison";
	const limeni = createWorkspaceStore("user", LIMENI_ORGANIZATION_ID);
	const other = createWorkspaceStore("user", "other");
	expect(limeni.hasRoute(path)).toBe(false);
	limeni.registerRoot(path, "comparison");
	other.registerRoot(path, "comparison");
	limeni.visit("/dashboard");
	expect(limeni.hasRoute(path)).toBe(true);
	expect(other.hasRoute(path)).toBe(false);
	limeni.clear();
	expect(limeni.hasRoute(path)).toBe(false);
});
it("opens standard construction diary and Forma 2 from the retained workspace", () => {
	const store = createWorkspaceStore("user", "org");
	store.registerRoute(
		descriptor("standard", { constructionWorkspace: true }),
		href("standard"),
		null,
	);
	expect(store.hasRoute("/dashboard/sites/standard/analytics")).toBe(true);
	expect(store.hasRoute("/dashboard/sites/standard/dashboard")).toBe(true);
	expect(store.hasRoute("/dashboard/sites/standard/izpildshemas")).toBe(false);
});
