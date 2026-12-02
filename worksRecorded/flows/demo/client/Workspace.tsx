"use client";
import {
	BookOpen,
	ChartNoAxesCombined,
	ChartSpline,
	ClipboardList,
	Clock3,
	Layers,
	Package,
	Settings2,
} from "lucide-react";
import {
	useCallback,
	useEffect,
	useMemo,
	useRef,
	useState,
	useSyncExternalStore,
} from "react";
import { Toaster } from "sonner";
import { WorkspaceView } from "@/components/projects/WorkspaceActivity";
import {
	ProjectProvider,
	ProjectScope,
} from "@/components/providers/ProjectProvider";
import { SiteSchemaProvider } from "@/components/providers/SiteSchemaProvider";
import { FimaSuiteLogo } from "@/components/sitediary/FimaSuiteLogo";
import SiteDiary from "@/components/sitediary/SiteDiaryList";
import { FrontendTable } from "@/components/timesheets/FrontendTable";
import { Button } from "@/components/ui/button";
import { DefaultConstructionForma2View } from "@/flows/default-construction/frontend/DefaultConstructionForma2View";
import { DefaultConstructionSpendingPreview } from "@/flows/default-construction/frontend/DefaultConstructionSpendingPreview";
import { DiarySaveProvider } from "@/flows/default-construction/frontend/DiarySaveProvider";
import { Forma2RefreshContext } from "@/flows/default-construction/frontend/forma2-client-refresh";
import VisualView from "@/flows/default-construction/visual/VisualView";
import {
	DEMO_BIS_PRODUCTION_ORIGIN,
	isProductionDemoBisScope,
} from "../bis-settings";
import {
	DEMO_ORGANIZATION_ID,
	DEMO_PROJECT_NAME,
	DEMO_SITE_ID,
} from "../constants";
import { type DemoBisStatus, demoBisAvailable } from "./bis";
import { navigate, useView, type ViewName } from "./navigation";
import { OzoluProjectSettings } from "./OzoluProjectSettings";
import { OzoluWarehouse } from "./OzoluWarehouse";
import { ozoluSpendingInput } from "./spending";
import {
	getData,
	getDiarySnapshot,
	getTimeRows,
	getWorkPositionCodes,
	restoreData,
	subscribe,
} from "./store";

const tabs = [
	{ view: "bis", label: "BIS žurnāls", Icon: BookOpen },
	{ view: "diary", label: "Būvdarbu žurnāls", Icon: ClipboardList },
	{ view: "visual", label: "Izpildshēmas", Icon: Layers },
	{ view: "forma2", label: "Forma 2", Icon: ChartNoAxesCombined },
	{ view: "spending", label: "Finanšu analītika", Icon: ChartSpline },
	{ view: "hours", label: "Darba laika uzskaites lapas", Icon: Clock3 },
	{ view: "warehouse", label: "Noliktava", Icon: Package },
	{ view: "settings", label: "Projekta iestatījumi", Icon: Settings2 },
] as const;
const projects = [
	{
		id: DEMO_SITE_ID,
		name: DEMO_PROJECT_NAME,
		organizationId: DEMO_ORGANIZATION_ID,
	},
];
function OzoluSpending() {
	const data = useSyncExternalStore(subscribe, getData, getData);
	const input = useMemo(() => ozoluSpendingInput(data), [data]);
	return (
		<DefaultConstructionSpendingPreview {...input} as="div" demonstration />
	);
}

export default function OzoluWorkspace() {
	const data = useSyncExternalStore(subscribe, getData, getData);
	const workPositionCodes = useMemo(() => getWorkPositionCodes(data), [data]);
	const active = useView();
	const [bisConnection, setBisConnection] = useState<DemoBisStatus | null>(
		null,
	);
	const bisScope = bisConnection?.scope ?? null;
	const linkedBisRows = useMemo(
		() =>
			bisConnection?.copiedWorks?.map((record) => ({
				id: record.id,
				Date: record.date,
				Location: record.location,
				Works: record.work,
				Amounts: record.quantity,
				Units: record.unit,
				Comments: record.description,
				WorkersInvolved: record.workers,
				TimeInvolved: record.hours,
				BISId: record.bisId,
				bisStatus: record.bisStatus,
				externalBisRecordUrl: `${DEMO_BIS_PRODUCTION_ORIGIN}/bisp/lv/portal/logbooks/performed_works/${encodeURIComponent(record.bisId)}/edit`,
			})),
		[bisConnection?.copiedWorks],
	);
	const bisStatusRequest = useRef<AbortController | null>(null);
	const refreshBisStatus = useCallback(() => {
		bisStatusRequest.current?.abort();
		const controller = new AbortController();
		bisStatusRequest.current = controller;
		void demoBisAvailable(controller.signal)
			.then((connection) => {
				if (!controller.signal.aborted) setBisConnection(connection);
			})
			.catch(() => {
				if (!controller.signal.aborted)
					setBisConnection((current) =>
						current?.copiedWorks
							? { ...current, copiedWorks: undefined }
							: current,
					);
			});
	}, []);
	useEffect(() => {
		refreshBisStatus();
		window.addEventListener("focus", refreshBisStatus);
		return () => {
			window.removeEventListener("focus", refreshBisStatus);
			bisStatusRequest.current?.abort();
		};
	}, [refreshBisStatus]);
	const [openedViews, setOpenedViews] = useState<ReadonlySet<ViewName>>(
		() => new Set([active]),
	);
	useEffect(() => {
		restoreData();
	}, []);
	useEffect(() => {
		setOpenedViews((previous) =>
			previous.has(active) ? previous : new Set([...previous, active]),
		);
	}, [active]);
	return (
		<ProjectProvider userId="ozolu-user">
			<ProjectScope id={DEMO_SITE_ID} name={DEMO_PROJECT_NAME}>
				<DiarySaveProvider
					userId="ozolu-user"
					projects={projects}
					language="lv"
				>
					<header className="border-b bg-background px-4 py-3">
						<a
							href="/dashboard"
							aria-label="WorksRecorded"
							onClick={(event) => {
								if (window.history.state?.ozoluFrom) {
									event.preventDefault();
									window.history.back();
								}
							}}
						>
							<FimaSuiteLogo enabled={false} />
						</a>
					</header>
					<nav
						className="flex flex-wrap items-center gap-1 border-b bg-background px-4 py-2"
						aria-label="Projekta sadaļas"
					>
						<span className="mr-2 rounded-md border px-3 py-2 text-sm font-medium">
							{DEMO_PROJECT_NAME}
						</span>
						{tabs.map(({ view, label, Icon }) => (
							<Button
								key={view}
								variant="outline"
								aria-current={active === view ? "page" : undefined}
								className={
									active === view
										? "border-green-500 bg-green-50 text-green-700"
										: ""
								}
								onClick={() => navigate(view)}
							>
								<Icon className="mr-2 size-4" />
								{label}
							</Button>
						))}
					</nav>
					<main className="px-4 py-6">
						{tabs
							.filter(({ view }) => view === active || openedViews.has(view))
							.map(({ view, label }) => (
								<section
									key={view}
									hidden={active !== view}
									inert={active !== view}
									aria-label={label}
								>
									<WorkspaceView active={active === view || view === "visual"}>
										{view === "bis" || view === "diary" ? (
											<SiteDiary
												siteId={DEMO_SITE_ID}
												organizationLanguage="lv"
												bisEnabled={view === "diary" && Boolean(bisScope)}
												constructionBisTools={
													view === "diary" && Boolean(bisScope)
												}
												bisActCreation={false}
												bisApprovalEnabled={!isProductionDemoBisScope(bisScope)}
												bisSendDestination={
													view === "diary"
														? bisConnection?.destination
														: undefined
												}
												bisConnectionScope={
													view === "diary" ? (bisScope ?? undefined) : undefined
												}
												linkedBisRows={
													view === "diary" ? linkedBisRows : undefined
												}
												sourceSidebar
												limeniClientDiary
												batchEditing
												workPositionCodes={
													view === "diary" ? workPositionCodes : undefined
												}
												initialLimeniProject={getDiarySnapshot(
													view === "bis",
													bisScope,
												)}
												active={active === view}
											/>
										) : null}
										{view === "visual" ? (
											<VisualView
												siteId={DEMO_SITE_ID}
												active={active === view}
												overlayOpacityScale={0.24}
												preload
											/>
										) : null}
										{view === "forma2" ? (
											<Forma2RefreshContext.Provider value={() => {}}>
												<DefaultConstructionForma2View
													siteId={DEMO_SITE_ID}
													data={data.snapshot.forma2.data as any}
													organizationLanguage="lv"
												/>
											</Forma2RefreshContext.Provider>
										) : null}
										{view === "spending" ? <OzoluSpending /> : null}
										{view === "hours" ? (
											<SiteSchemaProvider
												siteId={DEMO_SITE_ID}
												schemaLocations={data.snapshot.index.locations}
												schemaWorks={data.snapshot.drawings[0].planning.workOptions.map(
													(item: any) => item.work,
												)}
											>
												<h1 className="mb-6 text-2xl font-semibold">
													Darba laika uzskaites lapas
												</h1>
												<FrontendTable
													siteId={DEMO_SITE_ID}
													workers={data.workers as any}
													data={getTimeRows() as any}
													pageSize={20}
													organizationLanguage="lv"
												/>
											</SiteSchemaProvider>
										) : null}
										{view === "settings" ? (
											<OzoluProjectSettings onChange={refreshBisStatus} />
										) : null}
										{view === "warehouse" ? (
											<OzoluWarehouse data={data} connection={bisConnection} />
										) : null}
									</WorkspaceView>
								</section>
							))}
					</main>
					<Toaster richColors />
				</DiarySaveProvider>
			</ProjectScope>
		</ProjectProvider>
	);
}
