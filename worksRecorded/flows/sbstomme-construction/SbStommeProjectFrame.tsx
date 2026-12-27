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
import { SbStommeSuiteLogo } from "@/components/dashboard/SbStommeSuiteLogo";
import {
	type DashboardNavigationProject,
	useDashboardNavigation,
} from "@/components/dashboard/useDashboardNavigation";
import { FimaProjectNavigationLink } from "@/components/fima/FimaProjectNavigationLink";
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
import { FLOW_MODULE_KEYS } from "@/lib/flows/types";
import { cn } from "@/lib/utils/utils";
import { SbStommeNavigationScope } from "./SbStommeNavigationScope";

export type SbStommeFrameOptions = {
	projectIds: string[];
	availableProjects: DashboardNavigationProject[];
	organizationLanguage: string;
	canAccessSbStommeOwner: boolean;
	canAccessAiEvals: boolean;
	canAccessFlowConfigAdmin: boolean;
};

const preference = "sb-stomme:sidebar-collapsed";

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
	options,
	controls,
	collapsed,
	toggle,
}: {
	options: SbStommeFrameOptions;
	controls: ReactNode;
	collapsed: boolean;
	toggle: () => void;
}) {
	const { availableProjects, organizationLanguage } = options;
	const {
		globalNavLinks,
		primaryProjectNavLinks,
		utilityProjectNavLinks,
		projectId,
		projectName,
		pathname,
		router,
	} = useDashboardNavigation({
		...options,
		flowModuleKey: FLOW_MODULE_KEYS.SBSTOMME_CONSTRUCTION,
	});
	const { setProject } = useProject();
	const labels = getProjectNavigationLabels(organizationLanguage);
	const lv = organizationLanguage === "lv";
	const sections = lv ? "Projekta sadaļas" : "Project sections";
	const [mobileOpen, setMobileOpen] = useState(false);
	const close = () => setMobileOpen(false);
	const section = pathname.split("/")[4];
	const home = globalNavLinks.find((item) => item.href === "/dashboard");
	const currentName =
		projectName ||
		availableProjects.find((project) => project.id === projectId)?.name ||
		labels.project;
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
		const projectLink = (item: (typeof primaryProjectNavLinks)[number]) => {
			const Icon =
				item.path === "owner"
					? LayoutDashboard
					: item.path === "settings"
						? Settings2
						: item.icon;
			const diary =
				item.path === "dashboard" &&
				["siteDiary", "legacy-diary", "deviations", "inspections"].includes(
					section,
				);
			return (
				<NavItem
					key={item.path}
					{...linkProps}
					project
					href={item.href}
					icon={<Icon />}
					label={item.path === "analytics" ? "Budget" : item.displayName}
					active={item.isActive || diary}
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
							aria-label="SB STOMME"
							onNavigate={close}
						>
							<SbStommeSuiteLogo sidebar />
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
				<div className="flex flex-col gap-1 p-3">
					{home && (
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
							setProject(id, name);
							close();
						}}
						pathname={pathname}
						searchable
					/>
				</div>
				<div className="mx-3 flex flex-col gap-1 border-t py-3">
					{primaryProjectNavLinks.map(projectLink)}
				</div>
				<div className="mx-3 mt-auto flex flex-col gap-1 border-t py-3">
					{utilityProjectNavLinks.map(projectLink)}
					{globalNavLinks
						.filter((item) => item.href !== "/dashboard")
						.map((item) => (
							<NavItem
								key={item.href}
								{...linkProps}
								label={item.name}
								icon={
									item.href === "/dashboard/settings" ? (
										<Settings />
									) : (
										<item.icon />
									)
								}
								href={item.href}
							/>
						))}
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
								className="sb-stomme-suite top-0 left-0 flex h-dvh w-72 max-w-[90vw] translate-x-0 translate-y-0 flex-col gap-0 rounded-none border-0 p-0 data-[state=open]:slide-in-from-left data-[state=closed]:slide-out-to-left"
							>
								<DialogTitle className="sr-only">{sections}</DialogTitle>
								{navigation(false, true)}
							</DialogContent>
						)}
					</Dialog>
				</div>
				<div className="flex min-w-0 flex-1 items-center gap-2 font-sans text-sm">
					<span className="hidden text-muted-foreground lg:inline">
						{labels.project}
					</span>
					<ChevronRight className="hidden size-3.5 shrink-0 text-muted-foreground lg:inline" />
					<span className="truncate font-medium" title={currentName}>
						{currentName}
					</span>
				</div>
				{controls}
			</header>
		</>
	);
}

export function SbStommeProjectFrame({
	options,
	defaultHeader,
	controls,
	children,
}: {
	options: SbStommeFrameOptions;
	defaultHeader: ReactNode;
	controls: ReactNode;
	children: ReactNode;
}) {
	const pathname = usePathname();
	const id = /^\/dashboard\/sites\/([^/]+)/.exec(pathname)?.[1];
	const active = id && options.projectIds.includes(id);
	const [collapsed, setCollapsed] = useState(false);
	useEffect(() => {
		try {
			setCollapsed(localStorage.getItem(preference) === "true");
		} catch {}
	}, []);
	const toggle = () => {
		setCollapsed(!collapsed);
		try {
			localStorage.setItem(preference, String(!collapsed));
		} catch {}
	};
	return (
		<SbStommeNavigationScope.Provider value={options.projectIds}>
			<div
				className={
					active
						? "grid min-w-0 flex-1 grid-cols-[minmax(0,1fr)] grid-rows-[auto_1fr] lg:grid-cols-[auto_minmax(0,1fr)] lg:[&>aside]:row-span-2 [&>main]:min-w-0 [&>main]:p-2 sm:[&>main]:p-4"
						: "contents"
				}
			>
				{active ? (
					<ProjectNavigation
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
		</SbStommeNavigationScope.Provider>
	);
}
