"use client";
import {
	BookOpen,
	Calculator,
	ChartNoAxesCombined,
	ChartSpline,
	ClipboardList,
	Clock3,
	DraftingCompass,
	FolderOpen,
	Images,
	Layers,
	LayoutDashboard,
	Package,
	ReceiptText,
	Settings2,
	ShieldCheck,
	Users,
	Wallet,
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
import { FimaActsPage } from "@/components/fima/FimaActsPage";
import { WorkspaceView } from "@/components/projects/WorkspaceActivity";
import {
	ProjectProvider,
	ProjectScope,
} from "@/components/providers/ProjectProvider";
import { SiteSchemaProvider } from "@/components/providers/SiteSchemaProvider";
import SiteDiary from "@/components/sitediary/SiteDiaryList";
import { FrontendTable } from "@/components/timesheets/FrontendTable";
import { Button } from "@/components/ui/button";
import { DefaultConstructionForma2View } from "@/flows/default-construction/frontend/DefaultConstructionForma2View";
import { DefaultConstructionSpendingPreview } from "@/flows/default-construction/frontend/DefaultConstructionSpendingPreview";
import { DiarySaveProvider } from "@/flows/default-construction/frontend/DiarySaveProvider";
import { Forma2RefreshContext } from "@/flows/default-construction/frontend/forma2-client-refresh";
import {
	DEMO_BIS_PRODUCTION_ORIGIN,
	isProductionDemoBisScope,
} from "../bis-settings";
import {
	DEMO_ORGANIZATION_ID,
	DEMO_PROJECT_NAME,
	DEMO_SITE_ID,
} from "../constants";
import { ozoluActs } from "./acts";
import { type DemoBisStatus, demoBisAvailable } from "./bis";
import {
	openDiaryTab,
	useDiaryActs,
	useView,
	type ViewName,
} from "./navigation";
import { OzoluAccounting } from "./OzoluAccounting";
import { OzoluContracts } from "./OzoluContracts";
import { ozoluDiaryLayout } from "./OzoluDiaryToolbar";
import { OzoluDrawings } from "./OzoluDrawings";
import { OzoluEstimate } from "./OzoluEstimate";
import { OzoluGallery } from "./OzoluGallery";
import { OzoluInvoices } from "./OzoluInvoices";
import { OzoluLayout } from "./OzoluLayout";
import { OzoluOverview } from "./OzoluOverview";
import { OzoluPlanning } from "./OzoluPlanning";
import { OzoluProjectSettings } from "./OzoluProjectSettings";
import { OzoluTeam } from "./OzoluTeam";
import { OzoluWarehouse } from "./OzoluWarehouse";
import { OzoluWarranty } from "./OzoluWarranty";
import { ozoluSpendingInput } from "./spending";
import {
	getData,
	getDiarySnapshot,
	getTimeRows,
	getWorkPositionCodes,
	restoreData,
	saveAccounting,
	subscribe,
} from "./store";

const tabs = [
	{ view: "overview", label: "Pārskats", Icon: LayoutDashboard },
	{ view: "estimate", label: "Pārdošana", Icon: Calculator },
	{ view: "contracts", label: "Dokumenti", Icon: FolderOpen },
	{ view: "project", label: "Projekts", Icon: DraftingCompass },
	{ view: "forma2", label: "Budžets", Icon: ChartNoAxesCombined },
	{ view: "team", label: "Komanda", Icon: Users },
	{ view: "visual", label: "Plānošana", Icon: Layers },
	{ view: "bis", label: "BIS žurnāls", Icon: BookOpen },
	{ view: "diary", label: "Būvdarbu žurnāls", Icon: ClipboardList },
	{ view: "gallery", label: "Galerija", Icon: Images },
	{ view: "spending", label: "Finanšu analītika", Icon: ChartSpline },
	{ view: "hours", label: "Darba laika uzskaites lapas", Icon: Clock3 },
	{ view: "invoices", label: "Rēķini", Icon: ReceiptText },
	{ view: "warehouse", label: "Noliktava", Icon: Package },
	{ view: "accounting", label: "Grāmatvedība", Icon: Wallet },
	{ view: "warranty", label: "Garantija", Icon: ShieldCheck },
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
	return <DefaultConstructionSpendingPreview {...input} as="div" />;
}

export default function OzoluWorkspace() {
	const data = useSyncExternalStore(subscribe, getData, getData);
	const workPositionCodes = useMemo(() => getWorkPositionCodes(data), [data]);
	const active = useView();
	const actsOpen = useDiaryActs();
	const acts = useMemo(
		() => (actsOpen ? ozoluActs(data) : null),
		[actsOpen, data],
	);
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
					<OzoluLayout title={projects[0].name} tabs={tabs}>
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
										{view === "overview" && <OzoluOverview data={data} />}
										{view === "team" && <OzoluTeam active={active === view} />}
										{view === "gallery" && (
											<OzoluGallery data={data} active={active === view} />
										)}
										{view === "estimate" && (
											<OzoluEstimate active={active === view} />
										)}
										{view === "contracts" && (
											<OzoluContracts active={active === view} />
										)}
										{view === "bis" || view === "diary" ? (
											<>
												{view === "diary" && (
													<nav
														aria-label="Būvdarbu žurnāla sadaļas"
														className="mt-4 ml-3 inline-flex gap-1 rounded-lg bg-muted p-1 sm:ml-6"
													>
														{[
															{ label: "Ieraksti", acts: false },
															{ label: "Akti", acts: true },
														].map(({ label, acts }) => (
															<Button
																key={label}
																size="sm"
																variant={
																	actsOpen === acts ? "outline" : "ghost"
																}
																aria-current={
																	actsOpen === acts ? "page" : undefined
																}
																onClick={() => openDiaryTab(acts)}
															>
																{label}
															</Button>
														))}
													</nav>
												)}
												{view === "diary" && acts && (
													<FimaActsPage initial={acts} />
												)}
												<div
													hidden={view === "diary" && actsOpen}
													inert={view === "diary" && actsOpen}
												>
													<WorkspaceView active={active === view && !actsOpen}>
														<SiteDiary
															journalLayout={ozoluDiaryLayout}
															siteId={DEMO_SITE_ID}
															organizationLanguage="lv"
															bisEnabled={view === "diary" && Boolean(bisScope)}
															constructionBisTools={
																view === "diary" && Boolean(bisScope)
															}
															bisActCreation={false}
															bisApprovalEnabled={
																!isProductionDemoBisScope(bisScope)
															}
															bisSendDestination={
																view === "diary"
																	? bisConnection?.destination
																	: undefined
															}
															bisConnectionScope={
																view === "diary"
																	? (bisScope ?? undefined)
																	: undefined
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
															active={active === view && !actsOpen}
														/>
													</WorkspaceView>
												</div>
											</>
										) : null}
										{view === "visual" ? (
											<OzoluPlanning data={data} active={active === view} />
										) : null}
										{view === "forma2" ? (
											<Forma2RefreshContext.Provider value={() => {}}>
												<DefaultConstructionForma2View
													pageTitle="Budžets"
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
										{view === "invoices" && <OzoluInvoices data={data} />}
										{view === "warranty" && (
											<OzoluWarranty active={active === view} />
										)}
										{view === "settings" ? (
											<OzoluProjectSettings onChange={refreshBisStatus} />
										) : null}
										{view === "project" && (
											<OzoluDrawings data={data} active={active === view} />
										)}
										{view === "warehouse" && (
											<OzoluWarehouse data={data} connection={bisConnection} />
										)}
										{view === "accounting" && (
											<OzoluAccounting
												data={data}
												active={active === view}
												save={saveAccounting}
											/>
										)}
									</WorkspaceView>
								</section>
							))}
					</OzoluLayout>
					<Toaster richColors />
				</DiarySaveProvider>
			</ProjectScope>
		</ProjectProvider>
	);
}
