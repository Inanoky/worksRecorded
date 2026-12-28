import { useSyncExternalStore } from "react";
import { DEMO_SITE_ID } from "../constants";

const paths = {
	overview: "overview",
	team: "team",
	gallery: "gallery",
	estimate: "estimate",
	contracts: "contracts",
	project: "project",
	accounting: "accounting",
	invoices: "invoices",
	warranty: "warranty",
	bis: "dashboard",
	diary: "siteDiary",
	visual: "izpildshemas",
	forma2: "analytics",
	spending: "spending",
	hours: "timesheets",
	warehouse: "BIS",
	settings: "settings",
} as const;
export type ViewName = keyof typeof paths;
export const viewNames = Object.keys(paths) as ViewName[];
const listeners = new Set<() => void>();
export function currentView(): ViewName {
	if (typeof window === "undefined") return "bis";
	const view = window.location.hash.slice(1).split("?")[0];
	if (view === "warehouse") {
		const tab = new URLSearchParams(window.location.hash.split("?")[1]).get(
			"tab",
		);
		if (tab === "income" || tab === "expenses" || tab === "summary")
			return "accounting";
	}
	return viewNames.includes(view as ViewName) ? (view as ViewName) : "bis";
}
export function navigate(view: ViewName, invoice?: string) {
	const suffix = invoice ? `?invoice=${encodeURIComponent(invoice)}` : "";
	writeRoute(view, suffix);
}
export type AccountingTab = "summary" | "income" | "expenses";
export function openAccounting(tab: AccountingTab, entry?: string) {
	const params = new URLSearchParams({ tab });
	if (entry) params.set("entry", entry);
	const closing =
		!entry &&
		currentView() === "accounting" &&
		new URLSearchParams(window.location.hash.split("?")[1]).has("entry");
	writeRoute("accounting", `?${params.toString()}`, closing);
}
export function useAccountingRoute(): {
	tab: AccountingTab;
	entry: string | null;
} {
	const raw = useSyncExternalStore(
		subscribeNavigation,
		() => window.location.hash.split("?")[1] ?? "",
		() => "",
	);
	const params = new URLSearchParams(raw);
	const tab = params.get("tab");
	return {
		tab: tab === "expenses" || tab === "income" ? tab : "summary",
		entry: params.get("entry"),
	};
}
function writeRoute(view: ViewName, suffix: string, replace = false) {
	const path = `/demo#${view}${suffix}`;
	if (replace) window.history.replaceState(null, "", path);
	else window.history.pushState(null, "", path);
	for (const listener of listeners) listener();
}
export function useDiaryActs() {
	return useSyncExternalStore(
		subscribeNavigation,
		() =>
			currentView() === "diary" &&
			new URLSearchParams(window.location.hash.split("?")[1]).get("tab") ===
				"acts",
		() => false,
	);
}
export function openDiaryTab(acts: boolean) {
	writeRoute("diary", acts ? "?tab=acts" : "");
}
export function openPlanningTab(gantt: boolean) {
	writeRoute("visual", gantt ? "?tab=gantt" : "?tab=drawings");
}
export function usePlanningTab() {
	return useSyncExternalStore(
		subscribeNavigation,
		() =>
			currentView() === "visual"
				? new URLSearchParams(window.location.hash.split("?")[1]).get("tab")
				: null,
		() => null,
	);
}
export function useInvoiceId() {
	return useSyncExternalStore(
		subscribeNavigation,
		() =>
			new URLSearchParams(window.location.hash.split("?")[1]).get("invoice"),
		() => null,
	);
}
export async function loadOzoluClient() {}
export function openOzoluProject() {
	navigate("bis");
}
export function subscribeNavigation(listener: () => void) {
	listeners.add(listener);
	window.addEventListener("popstate", listener);
	window.addEventListener("hashchange", listener);
	return () => {
		listeners.delete(listener);
		window.removeEventListener("popstate", listener);
		window.removeEventListener("hashchange", listener);
	};
}
export function useView() {
	return useSyncExternalStore(
		subscribeNavigation,
		currentView,
		() => "bis" as ViewName,
	);
}
export function usePathname() {
	const view = useView();
	return `/dashboard/sites/${DEMO_SITE_ID}/${paths[view]}`;
}
export function useParams() {
	return { siteId: DEMO_SITE_ID, locale: "lv" };
}
export function useSearchParams() {
	return new URLSearchParams();
}
export function useRouter() {
	return {
		refresh() {
			for (const listener of listeners) listener();
		},
		push(href: string) {
			const { pathname, hash } = new URL(href, window.location.href);
			const target = pathname.split("/").filter(Boolean).at(-1);
			const view = viewNames.find(
				(name) =>
					target === paths[name] || (target === "demo" && hash === `#${name}`),
			);
			navigate(view ?? "bis");
		},
		replace(href: string) {
			this.push(href);
		},
		prefetch: async () => {},
		back() {
			window.history.back();
		},
	};
}
