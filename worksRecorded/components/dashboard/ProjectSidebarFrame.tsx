"use client";

import {
	ArrowLeft,
	ChevronRight,
	LayoutDashboard,
	Menu,
	PanelLeftClose,
	PanelLeftOpen,
	Settings,
	Settings2,
} from "lucide-react";
import { usePathname } from "next/navigation";
import { type ReactNode, useEffect, useState } from "react";
import {
	getProjectNavigationLabels,
	ProjectSwitcher,
} from "@/components/dashboard/DashboardItems";
import { DashboardSettingsLink } from "@/components/dashboard/DashboardSettingsLink";
import { LimeniSuiteLogo } from "@/components/dashboard/LimeniSuiteLogo";
import { SbStommeSuiteLogo } from "@/components/dashboard/SbStommeSuiteLogo";
import {
	type DashboardNavigationProject,
	useDashboardNavigation,
} from "@/components/dashboard/useDashboardNavigation";
import { FimaProjectNavigationLink } from "@/components/fima/FimaProjectNavigationLink";
import { useProjectCacheScope } from "@/components/providers/ProjectLoadingProgressProvider";
import { useProject } from "@/components/providers/ProjectProvider";
import { Button } from "@/components/ui/button";
import {
	Dialog,
	DialogContent,
	DialogTitle,
	DialogTrigger,
} from "@/components/ui/dialog";
import {
	Tooltip,
	TooltipContent,
	TooltipTrigger,
} from "@/components/ui/tooltip";
import { LIMENI_ORGANIZATION_ID } from "@/flows/default-construction/lib/diary-photos";
import { prefetchConstructionProjectBootstrap } from "@/flows/default-construction/visual/project-sync-client";
import { FLOW_MODULE_KEYS } from "@/lib/flows/types";
import { cn } from "@/lib/utils/utils";
export type ProjectSidebarOptions = {
	projectIds: string[];
	availableProjects: DashboardNavigationProject[];
	organizationLanguage: string;
	canAccessSbStommeOwner: boolean;
	canAccessAiEvals: boolean;
	canAccessFlowConfigAdmin: boolean;
};

export type ProjectSidebarProps = {
	options: ProjectSidebarOptions;
	defaultHeader: ReactNode;
	controls: ReactNode;
	children: ReactNode;
};

type Suite = "sb-stomme" | "limeni";

const limeniMainLinks = new Set([
	"/dashboard",
	"/dashboard/grafiks",
	"/dashboard/project-comparison",
	"/dashboard/material-consumption",
]);

function dashboardTitle(pathname: string, lv: boolean) {
	switch (pathname) {
		case "/dashboard/sites/new":
			return lv ? "Jauns projekts" : "New project";
		case "/dashboard/all-projects":
			return lv ? "Visi projekti" : "All projects";
		case "/dashboard/pricing":
			return lv ? "Cenas" : "Pricing";
		case "/dashboard/payment/success":
		case "/dashboard/payment/cancelled":
			return lv ? "Maksājums" : "Payment";
		case "/dashboard/welcome/language":
			return lv ? "Valoda" : "Language";
		case "/dashboard/welcome":
			return lv ? "Laipni lūdzam" : "Welcome";
		default:
			return undefined;
	}
}

function NavItem({
	href,
	label,
	icon,
	active,
	compact,
	project,
	tour,
	close,
	prefetch,
}: {
	href: string;
	label: string;
	icon: ReactNode;
	active?: boolean;
	compact: boolean;
	project?: boolean;
	tour?: string;
	close: () => void;
	prefetch?: () => void;
}) {
	const Link = project ? FimaProjectNavigationLink : DashboardSettingsLink;
	const link = (
		<Link
			href={href}
			aria-label={label}
			aria-current={active ? "page" : undefined}
			data-tour={tour}
			onNavigate={close}
			onMouseEnter={prefetch}
			onFocus={prefetch}
			className={cn(
				"flex min-h-10 shrink-0 items-center gap-3 rounded-md px-3 text-sm transition-colors focus-visible:outline-2 focus-visible:outline-ring [&_svg]:size-4 [&_svg]:shrink-0",
				compact && "justify-center px-0",
				active
					? "bg-primary font-semibold text-primary-foreground"
					: "text-muted-foreground hover:bg-accent hover:text-accent-foreground",
			)}
		>
			{icon}
			{!compact && label}
		</Link>
	);
	if (!compact) return link;
	return (
		<Tooltip>
			<TooltipTrigger asChild>{link}</TooltipTrigger>
			<TooltipContent side="right">{label}</TooltipContent>
		</Tooltip>
	);
}

function ProjectNavigation({
	suite,
	options,
	controls,
	collapsed,
	toggle,
}: {
	suite: Suite;
	options: ProjectSidebarOptions;
	controls: ReactNode;
	collapsed: boolean;
	toggle: () => void;
}) {
	const { availableProjects, organizationLanguage } = options;
	const limeni = suite === "limeni";
	const scope = useProjectCacheScope();
	const {
		globalNavLinks,
		isProjectRoute,
		projectNavLinks,
		primaryProjectNavLinks,
		utilityProjectNavLinks,
		projectId,
		projectName,
		pathname,
		router,
	} = useDashboardNavigation({
		...options,
		retainProject: limeni,
		flowModuleKey: limeni
			? FLOW_MODULE_KEYS.DEFAULT_CONSTRUCTION
			: FLOW_MODULE_KEYS.SBSTOMME_CONSTRUCTION,
		organizationId: limeni ? LIMENI_ORGANIZATION_ID : undefined,
	});
	const { setProject } = useProject();
	const labels = getProjectNavigationLabels(organizationLanguage);
	const lv = organizationLanguage === "lv";
	const sections = limeni
		? lv
			? "Navigācija"
			: "Navigation"
		: lv
			? "Projekta sadaļas"
			: "Project sections";
	const [mobileOpen, setMobileOpen] = useState(false);
	const close = () => setMobileOpen(false);
	const section = pathname.split("/")[4];
	const home = globalNavLinks.find((item) => item.href === "/dashboard");
	const activeGlobal =
		globalNavLinks.find((item) => item.isActive) ??
		([
			"/dashboard/sites",
			"/dashboard/sites/new",
			"/dashboard/all-projects",
		].includes(pathname)
			? home
			: undefined);
	const diarySection =
		isProjectRoute &&
		(["siteDiary", "legacy-diary", "deviations", "inspections"].includes(
			section,
		) ||
			(limeni && section === "diary-review"));
	const activeSection = projectNavLinks.find(
		(item) => item.isActive || (diarySection && item.path === "dashboard"),
	);
	const currentName =
		projectName ||
		availableProjects.find((project) => project.id === projectId)?.name ||
		(limeni ? (lv ? "Izvēlēties projektu" : "Select project") : labels.project);
	const title = !limeni
		? currentName
		: isProjectRoute
			? (activeSection?.displayName ?? currentName)
			: (dashboardTitle(pathname, lv) ?? activeGlobal?.name ?? "Līmenī");
	useEffect(() => {
		if (!mobileOpen) return;
		const desktop = window.matchMedia?.("(min-width: 64rem)");
		function resize() {
			if (desktop?.matches) setMobileOpen(false);
		}
		function onBack() {
			setMobileOpen(false);
		}
		window.addEventListener("popstate", onBack);
		desktop?.addEventListener("change", resize);
		return () => {
			window.removeEventListener("popstate", onBack);
			desktop?.removeEventListener("change", resize);
		};
	}, [mobileOpen]);
	function navigation(compact: boolean, mobile: boolean) {
		const linkProps = { compact, close };
		const globalLink = (item: (typeof globalNavLinks)[number]) => (
			<NavItem
				key={item.href}
				{...linkProps}
				label={item.name}
				icon={
					item.href === "/dashboard/settings" ? <Settings /> : <item.icon />
				}
				href={item.href}
				active={limeni && item === activeGlobal}
			/>
		);
		const projectLink = (item: (typeof primaryProjectNavLinks)[number]) => {
			const Icon =
				item.path === "owner"
					? LayoutDashboard
					: item.path === "settings"
						? Settings2
						: item.icon;
			return (
				<NavItem
					key={item.path}
					{...linkProps}
					project
					href={item.href}
					icon={<Icon />}
					label={
						!limeni && item.path === "analytics" ? "Budget" : item.displayName
					}
					active={item === activeSection}
					tour={item.dataTour}
					prefetch={() => router.prefetch(item.href)}
				/>
			);
		};
		return (
			<nav
				aria-label={sections}
				className="flex h-full min-h-0 flex-col overflow-y-auto overscroll-contain bg-muted/25"
			>
				<div
					className={cn(
						"flex h-16 shrink-0 items-center justify-between gap-1 border-b px-3",
						compact && "justify-center px-0",
					)}
				>
					{!compact && (
						<DashboardSettingsLink
							href="/dashboard"
							aria-label={
								limeni ? "WorksRecorded — Līmenī business suite" : "SB STOMME"
							}
							onNavigate={close}
						>
							{limeni ? (
								<LimeniSuiteLogo sidebar />
							) : (
								<SbStommeSuiteLogo sidebar />
							)}
						</DashboardSettingsLink>
					)}
					{!mobile && (
						<Button
							variant="ghost"
							size="icon"
							aria-expanded={!compact}
							aria-label={
								compact
									? lv
										? "Izvērst izvēlni"
										: "Expand menu"
									: lv
										? "Sakļaut izvēlni"
										: "Collapse menu"
							}
							onClick={toggle}
						>
							{compact ? <PanelLeftOpen /> : <PanelLeftClose />}
						</Button>
					)}
				</div>
				{limeni && (
					<div className="mx-3 flex shrink-0 flex-col gap-1 border-b py-3">
						{globalNavLinks
							.filter((item) => limeniMainLinks.has(item.href))
							.map(globalLink)}
					</div>
				)}
				{(!limeni || availableProjects.length > 0) && (
					<div className="flex shrink-0 flex-col gap-1 p-3">
						{!limeni && home && (
							<NavItem
								{...linkProps}
								href={home.href}
								icon={<ArrowLeft />}
								label={home.name}
							/>
						)}
						<ProjectSwitcher
							sidebar={compact ? "compact" : "expanded"}
							activeProjectId={projectId}
							activeProjectName={currentName}
							availableProjects={availableProjects}
							isActive={false}
							labels={labels}
							onSelectProject={(id, name) => {
								if (!limeni) setProject(id, name);
								close();
							}}
							pathname={pathname}
							recentScope={limeni ? (scope ?? undefined) : undefined}
							onProjectIntent={
								limeni
									? (siteId) => {
											void prefetchConstructionProjectBootstrap(siteId, scope);
										}
									: undefined
							}
							searchable
						/>
					</div>
				)}
				{primaryProjectNavLinks.length > 0 && (
					<div className="mx-3 flex shrink-0 flex-col gap-1 border-t py-3">
						{primaryProjectNavLinks.map(projectLink)}
					</div>
				)}
				<div className="mx-3 mt-auto flex shrink-0 flex-col gap-1 border-t py-3">
					{utilityProjectNavLinks.map(projectLink)}
					{globalNavLinks
						.filter((item) =>
							limeni
								? !limeniMainLinks.has(item.href)
								: item.href !== "/dashboard",
						)
						.map(globalLink)}
				</div>
			</nav>
		);
	}

	return (
		<>
			<aside
				className={cn(
					"sticky top-0 hidden h-dvh shrink-0 self-start border-r bg-background lg:block",
					collapsed ? "w-16" : "w-64",
				)}
			>
				{navigation(collapsed, false)}
			</aside>
			<header
				data-dashboard-header
				className="sticky top-0 z-40 flex h-14 min-w-0 items-center gap-2 border-b bg-background/95 px-2 backdrop-blur lg:h-16 lg:gap-4 lg:px-5"
			>
				<div className="lg:hidden">
					<Dialog open={mobileOpen} onOpenChange={setMobileOpen}>
						<DialogTrigger asChild>
							<Button
								size="icon"
								variant="ghost"
								aria-label={
									lv ? "Atvērt projekta izvēlni" : "Open project menu"
								}
							>
								<Menu />
							</Button>
						</DialogTrigger>
						{mobileOpen && (
							<DialogContent
								aria-describedby={undefined}
								className={cn(
									limeni ? "limeni-suite" : "sb-stomme-suite",
									"top-0 left-0 flex h-dvh w-72 max-w-[90vw] translate-x-0 translate-y-0 flex-col gap-0 rounded-none border-0 p-0 data-[state=open]:slide-in-from-left data-[state=closed]:slide-out-to-left",
								)}
							>
								<DialogTitle className="sr-only">{sections}</DialogTitle>
								{navigation(false, true)}
							</DialogContent>
						)}
					</Dialog>
				</div>
				<div className="flex min-w-0 flex-1 items-center gap-2 font-sans text-sm">
					{(!limeni || (isProjectRoute && activeSection)) && (
						<>
							<span className="hidden max-w-[50%] truncate text-muted-foreground lg:inline">
								{limeni ? currentName : labels.project}
							</span>
							<ChevronRight className="hidden size-3.5 shrink-0 text-muted-foreground lg:inline" />
						</>
					)}
					<span className="truncate font-medium" title={title}>
						{title}
					</span>
				</div>
				{controls}
			</header>
		</>
	);
}

export function ProjectSidebarFrame({
	suite,
	options,
	defaultHeader,
	controls,
	children,
}: ProjectSidebarProps & { suite: Suite }) {
	const preference = `${suite}:sidebar-collapsed`;
	const pathname = usePathname();
	const id = /^\/dashboard\/sites\/([^/]+)/.exec(pathname)?.[1];
	const active =
		id && id !== "new" ? options.projectIds.includes(id) : suite === "limeni";
	const [collapsed, setCollapsed] = useState(false);
	useEffect(() => {
		try {
			setCollapsed(localStorage.getItem(preference) === "true");
		} catch {}
	}, [preference]);
	const toggle = () => {
		setCollapsed(!collapsed);
		try {
			localStorage.setItem(preference, String(!collapsed));
		} catch {}
	};
	return (
		<div
			className={
				active
					? "grid min-w-0 flex-1 grid-cols-[minmax(0,1fr)] grid-rows-[auto_1fr] lg:grid-cols-[auto_minmax(0,1fr)] lg:[&>aside]:row-span-2 [&>main]:min-w-0 [&>main]:p-2 sm:[&>main]:p-4"
					: "contents"
			}
		>
			{active ? (
				<ProjectNavigation
					suite={suite}
					options={options}
					controls={controls}
					collapsed={collapsed}
					toggle={toggle}
				/>
			) : (
				defaultHeader
			)}
			{children}
		</div>
	);
}
