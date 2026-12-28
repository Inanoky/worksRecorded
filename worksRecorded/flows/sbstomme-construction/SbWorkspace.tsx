"use client";

import {
	type ComponentType,
	lazy,
	Suspense,
	useContext,
	useEffect,
	useLayoutEffect,
	useMemo,
	useState,
	useSyncExternalStore,
} from "react";
import { WorkspaceNavigationContext } from "@/components/projects/WorkspaceNavigation";
import type {
	WorkspaceDescriptor,
	WorkspaceRoute,
} from "@/components/projects/workspace-store";
import {
	deviationFilters,
	inspectionFilters,
	inspectionQuery,
} from "./register-query";
import { SbStommeLoading } from "./SbStommeLoading";
import { useSbStommeProjectCache } from "./SbStommeProjectCache";
import { SbStommeReportsLoading } from "./SbStommeReports";
import { SbClientContext } from "./SbWorkspaceData";
import { createSbClient } from "./workspace-client";
import { firstPage, type Section } from "./workspace-sync";

const modules = {
	dashboard: () => import("@/components/sitediary/SiteDiaryList"),
	siteDiary: () =>
		import("./SbStommeDiary").then((m) => ({ default: m.SbStommeDiary })),
	reports: () =>
		import("./SbStommeReportsWorkspace").then((m) => ({
			default: m.SbStommeReportsWorkspace,
		})),
	tools: () =>
		import("./tool-inventory/SbStommeToolInventory").then((m) => ({
			default: m.SbStommeToolInventory,
		})),
	analytics: () =>
		import("./SbStommeForma2").then((m) => ({ default: m.SbStommeForma2 })),
	settings: () =>
		import("./SbWorkspaceSettings").then((m) => ({
			default: m.SbWorkspaceSettings,
		})),
	owner: () =>
		import("./SbWorkspaceOwner").then((m) => ({ default: m.SbWorkspaceOwner })),
};
const Main = lazy(modules.dashboard);
const Review = lazy(modules.siteDiary);
const Budget = lazy(modules.analytics);
const Reports = lazy(modules.reports);
const Tools = lazy(modules.tools);
const Settings = lazy(modules.settings);
const Owner = lazy(modules.owner);
function view(d: WorkspaceDescriptor, route: string) {
	const [name, query] = route.split("?");
	const params = new URLSearchParams(query);
	const props = { siteId: d.siteId, role: d.sbStommeRole, projectName: d.name };
	switch (name) {
		case "dashboard":
		case "legacy-diary": {
			const inspection = inspectionFilters.find(
				(v) => v.key === params.get("pienemsanas"),
			)?.key;
			return (
				<Main
					siteId={d.siteId}
					bisEnabled={false}
					showRecordIds
					sbStommeReview
					sbStommeRole={d.sbStommeRole}
					organizationLanguage={d.sbStomme?.language}
					initialDeviationStatus={
						deviationFilters.find((v) => v.key === params.get("neatbilstibas"))
							?.key
					}
					initialInspectionStatus={inspection}
					initialInspectionWeek={
						inspection && params.has("week")
							? inspectionQuery({ week: params.get("week") }).week
							: undefined
					}
				/>
			);
		}
		case "siteDiary":
			return <Review {...props} initialView="entries" />;
		case "analytics":
			return <Budget {...props} />;
		case "reports":
			return <Reports {...props} />;
		case "tools":
			return <Tools siteId={d.siteId} projectName={d.name} />;
		case "settings":
			return <Settings />;
		case "owner":
			return d.sbStomme?.owner ? <Owner /> : null;
	}
}

export function SbWorkspace({
	descriptor: d,
	href,
	active,
	Retained,
}: {
	descriptor: WorkspaceDescriptor;
	href: string;
	active: boolean;
	Retained: ComponentType<{ route: WorkspaceRoute; active: boolean }>;
}) {
	const nav = useContext(WorkspaceNavigationContext);
	const { siteId } = d;
	const base = `/dashboard/sites/${siteId}/`;
	const current = active ? href.slice(base.length).split("#")[0] : "";
	const route = current.startsWith("dashboard?")
		? current
		: current.split("?")[0];
	const [client] = useState(() =>
		createSbClient(d, () => nav?.denySb?.(siteId)),
	);
	useEffect(() => client.attach(), [client]);
	const [ready, setReady] = useState(false);
	const [visited, setVisited] = useState<string[]>([]);
	const [offline, setOffline] = useState(false);
	const [checkFailed, setCheckFailed] = useState(false);
	const failed = useSyncExternalStore(
		client.subscribe,
		client.failed,
		() => false,
	);
	const cache = useSbStommeProjectCache();
	useLayoutEffect(() => {
		if (active) client.visit();
	}, [active, client]);
	useLayoutEffect(() => {
		if (active)
			setVisited((old) => (old.includes(route) ? old : [...old, route]));
	}, [active, route]);
	useEffect(() => {
		let disposed = false;
		const timer = setTimeout(() => setReady(true), 120);
		void client.restore().then(() => {
			if (disposed) return;
			clearTimeout(timer);
			setReady(true);
		});
		return () => {
			disposed = true;
			clearTimeout(timer);
		};
	}, [client]);
	useEffect(() => {
		const onChange = (id: string) => {
			if (id === siteId)
				client.invalidate("journal", "media", "review", "filters", "owner");
		};
		const unsub = [
			cache.diary.subscribe(onChange),
			cache.forma2.subscribe((id) => {
				if (id === siteId) client.invalidate("forma2", "config");
			}),
			cache.reportPeople.subscribe((id) => {
				if (id === siteId) client.invalidate("people");
			}),
			cache.inspections.subscribe(onChange),
		];
		return () => {
			for (const remove of unsub) remove();
		};
	}, [siteId, client, cache]);
	useEffect(() => {
		if (!active) return;
		let cancelled = false;
		const check = () => {
			setOffline(!navigator.onLine);
			if (!navigator.onLine || document.visibilityState === "hidden") return;
			void nav?.prepareSb?.(siteId, true)?.then(
				() => {
					if (!cancelled) setCheckFailed(false);
				},
				() => {
					if (!cancelled) setCheckFailed(true);
				},
			);
		};
		setOffline(!navigator.onLine);
		const timer = setInterval(check, 30000);
		const events = ["online", "offline", "focus", "pageshow"];
		for (const event of events) window.addEventListener(event, check);
		document.addEventListener("visibilitychange", check);
		return () => {
			cancelled = true;
			clearInterval(timer);
			for (const event of events) window.removeEventListener(event, check);
			document.removeEventListener("visibilitychange", check);
		};
	}, [active, nav, siteId]);
	useEffect(() => {
		if (!ready || !navigator.onLine || document.visibilityState === "hidden")
			return;
		const warm = (section: Section, query = "") =>
			client.load(section, query).catch(() => {});
		if (!active) {
			if (!client.read("journal", firstPage).data) {
				void modules.dashboard().catch(() => {});
				void warm("journal", firstPage);
				void warm("config");
			}
			return;
		}
		let cancelled = false;
		const queue: [keyof typeof modules, Section][] = [
			["dashboard", "journal"],
			["analytics", "forma2"],
			["reports", "people"],
			["settings", "settings"],
			["tools", "tools"],
		];
		if (d.sbStommeRole) queue.push(["settings", "team"]);
		void modules.siteDiary().catch(() => {});
		if (d.sbStomme?.owner) queue.push(["owner", "owner"]);
		async function run() {
			for (const [name, section] of queue) {
				if (
					cancelled ||
					document.visibilityState === "hidden" ||
					!navigator.onLine
				)
					return;
				if (name === route.split("?")[0]) continue;
				await Promise.all([
					modules[name]().catch(() => {}),
					warm(section, section === "journal" ? firstPage : ""),
					section === "journal" ? warm("config") : null,
				]);
			}
		}
		const timer = setTimeout(() => void run(), 400);
		return () => {
			cancelled = true;
			clearTimeout(timer);
		};
	}, [active, ready, route, client, d.sbStomme?.owner, d.sbStommeRole]);
	const paths = useMemo(
		() =>
			visited.map((path) => ({
				href: base + path,
				content: (
					<Suspense
						fallback={
							path === "reports" ? (
								<SbStommeReportsLoading projectName={d.name} />
							) : (
								<SbStommeLoading
									view={path === "analytics" ? "forma2" : "diary"}
									projectName={d.name}
								/>
							)
						}
					>
						{view(d, path)}
					</Suspense>
				),
			})),
		[visited, d, base],
	);
	return (
		<SbClientContext.Provider value={client}>
			{active && (offline || checkFailed || failed) && (
				<output className="mb-2 block text-sm text-amber-700">
					{offline ? "Nav savienojuma." : "Neizdevās atjaunot visus datus."}{" "}
					Saglabātie dati var būt novecojuši.
				</output>
			)}
			{!ready && active ? <output>Ielādē projektu…</output> : null}
			{ready &&
				paths.map((item) => (
					<Retained
						key={item.href}
						active={active && base + route === item.href}
						route={item}
					/>
				))}
		</SbClientContext.Provider>
	);
}
