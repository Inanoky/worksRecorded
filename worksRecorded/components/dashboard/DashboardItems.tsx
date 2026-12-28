"use client";

import {
	Building2,
	Check,
	ChevronDown,
	MoreHorizontal,
	Search,
} from "lucide-react";
import { usePathname, useSearchParams } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { FimaProjectNavigationLink } from "@/components/fima/FimaProjectNavigationLink";
import { useWorkspaceNavigation } from "@/components/projects/WorkspaceNavigation";
import { useProjectCacheScope } from "@/components/providers/ProjectLoadingProgressProvider";
import { useProject } from "@/components/providers/ProjectProvider";
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuLabel,
	DropdownMenuSeparator,
	DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import {
	Tooltip,
	TooltipContent,
	TooltipTrigger,
} from "@/components/ui/tooltip";
import { prefetchConstructionProjectBootstrap } from "@/flows/default-construction/visual/project-sync-client";
import { FLOW_MODULE_KEYS, type FlowModuleKey } from "@/lib/flows/types";
import { cn } from "@/lib/utils/utils";
import { DashboardSettingsLink } from "./DashboardSettingsLink";
import {
	getNavLinks,
	getTgemProjectNavigationLabels,
	getTgemWorkspaceNavLinks,
	type TgemWorkspaceNavLink,
} from "./NavLinks";
import {
	type DashboardNavigationProject,
	useDashboardNavigation,
} from "./useDashboardNavigation";

export function DashboardItems({
	organizationId,
	organizationLanguage,
	canAccessAiEvals = false,
	canAccessFlowConfigAdmin = false,
	flowModuleKey = null,
}: {
	userEmail?: string | null;
	organizationId?: string | null;
	organizationLanguage?: string | null;
	canAccessAiEvals?: boolean;
	canAccessFlowConfigAdmin?: boolean;
	flowModuleKey?: FlowModuleKey | null;
}) {
	const pathname = usePathname();

	const globalNavLinks = useMemo(
		() =>
			getNavLinks(organizationLanguage, {
				canAccessAiEvals,
				canAccessFlowConfigAdmin,
				flowModuleKey,
				organizationId,
			}).map((item) => ({
				...item,
				isActive: pathname === item.href,
			})),
		[
			canAccessAiEvals,
			canAccessFlowConfigAdmin,
			flowModuleKey,
			organizationId,
			organizationLanguage,
			pathname,
		],
	);

	return (
		<div className="flex min-w-0 items-center gap-1">
			{globalNavLinks.map((item) => (
				<Tooltip key={item.name}>
					<TooltipTrigger asChild>
						<DashboardSettingsLink
							href={item.href}
							prefetch={false}
							aria-label={item.name}
							aria-current={item.isActive ? "page" : undefined}
							title={item.name}
							className={cn(
								item.isActive
									? "border-green-300 bg-green-50 text-green-700 dark:border-emerald-500/45 dark:bg-emerald-500/12 dark:text-emerald-300"
									: "border-transparent bg-transparent text-muted-foreground hover:bg-muted/60 hover:text-foreground",
								"flex h-9 max-w-[240px] shrink-0 items-center gap-2 rounded-md border px-2.5 text-sm transition-colors focus-visible:border-green-500 focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-green-500/20 dark:focus-visible:border-emerald-400 dark:focus-visible:ring-emerald-400/25",
							)}
						>
							<item.icon className="size-4 shrink-0" />
							<span className="hidden min-w-0 truncate xl:inline-block">
								{item.name}
							</span>
						</DashboardSettingsLink>
					</TooltipTrigger>
					<TooltipContent className="xl:hidden">{item.name}</TooltipContent>
				</Tooltip>
			))}
		</div>
	);
}

export function DashboardProjectNavigation({
	fimaCollaborationEnabled = false,
	availableProjects = [],
	organizationLanguage,
	canAccessAiEvals = false,
	canAccessFlowConfigAdmin = false,
	canAccessSbStommeOwner = false,
	flowModuleKey = null,
	constructionBootstrapClickOnly = false,
	searchProjects = false,
}: {
	fimaCollaborationEnabled?: boolean;
	availableProjects?: ProjectSwitcherOption[];
	organizationLanguage?: string | null;
	canAccessAiEvals?: boolean;
	canAccessFlowConfigAdmin?: boolean;
	canAccessSbStommeOwner?: boolean;
	flowModuleKey?: FlowModuleKey | null;
	constructionBootstrapClickOnly?: boolean;
	searchProjects?: boolean;
}) {
	const {
		isProjectRoute,
		pathname,
		primaryProjectNavLinks,
		projectId,
		projectName,
		router,
		utilityProjectNavLinks,
	} = useDashboardNavigation({
		fimaCollaborationEnabled,
		availableProjects,
		organizationLanguage,
		canAccessAiEvals,
		canAccessFlowConfigAdmin,
		canAccessSbStommeOwner,
		flowModuleKey,
	});
	const searchParams = useSearchParams();
	const labels = getProjectNavigationLabels(organizationLanguage);
	const { setProject } = useProject();
	const cacheScope = useProjectCacheScope();
	const isTgem = flowModuleKey === FLOW_MODULE_KEYS.TGEM_INVOICE_APPROVAL;
	const prefetchProjectBootstrap =
		flowModuleKey === FLOW_MODULE_KEYS.DEFAULT_CONSTRUCTION
			? (siteId: string) => {
					void prefetchConstructionProjectBootstrap(
						siteId,
						constructionBootstrapClickOnly ? undefined : cacheScope,
					);
				}
			: undefined;
	const prefetchProjectRoute = prefetchProjectBootstrap
		? undefined
		: (href: string) => router.prefetch(href);

	if (isTgem) {
		const activeView: TgemWorkspaceNavLink["view"] | null =
			pathname === "/dashboard/invoices/settings"
				? "settings"
				: pathname === "/dashboard/invoices" &&
						searchParams.get("view") === "approval"
					? "approval"
					: pathname === "/dashboard/invoices"
						? "register"
						: null;
		const activeProjectFilter = searchParams.get("project");

		return (
			<div className="hidden min-h-[54px] w-full items-center gap-1.5 border-t bg-muted/25 px-4 py-1.5 lg:flex lg:px-8">
				<TgemProjectSwitcher
					activeProjectFilter={activeProjectFilter}
					availableProjects={availableProjects}
					isProjectManagementActive={pathname.startsWith("/dashboard/sites")}
					workspaceView={activeView ?? "register"}
					organizationLanguage={organizationLanguage}
					onPrefetch={(href) => router.prefetch(href)}
				/>
				{getTgemWorkspaceNavLinks(organizationLanguage).map((item) => (
					<FimaProjectNavigationLink
						key={item.view}
						href={getTgemWorkspaceHref(item.view, activeProjectFilter)}
						prefetch={false}
						aria-current={activeView === item.view ? "page" : undefined}
						onMouseEnter={() =>
							router.prefetch(
								getTgemWorkspaceHref(item.view, activeProjectFilter),
							)
						}
						className={cn(
							projectNavItemClasses,
							activeView === item.view
								? projectNavItemActiveClasses
								: projectNavItemIdleClasses,
							"w-auto max-w-[300px] shrink-0",
						)}
					>
						<item.icon className={projectNavIconClasses} />
						<span className={projectNavLabelClasses}>{item.name}</span>
					</FimaProjectNavigationLink>
				))}
			</div>
		);
	}

	if (fimaCollaborationEnabled && pathname === "/dashboard/all-projects")
		return (
			<div className="hidden min-h-[54px] w-full items-center gap-2 border-t bg-muted/25 px-4 py-1.5 lg:flex lg:px-8">
				<ProjectSwitcher
					activeProjectId="__all__"
					activeProjectName="Visi projekti"
					availableProjects={availableProjects}
					isActive
					labels={labels}
					onProjectIntent={prefetchProjectBootstrap}
					onRoutePrefetch={prefetchProjectRoute}
					onSelectProject={setProject}
					pathname={pathname}
					showAllProjects
					prefetchOnIntent={!constructionBootstrapClickOnly}
				/>
			</div>
		);
	const activeProjectName =
		projectName ||
		(searchProjects
			? (availableProjects.find((project) => project.id === projectId)?.name ??
				"")
			: "");
	const showProjectSwitcher = Boolean(
		activeProjectName && projectId && isProjectRoute,
	);
	if (
		!showProjectSwitcher &&
		(isProjectRoute || !primaryProjectNavLinks.length)
	)
		return null;

	return (
		<div className="hidden min-h-[54px] w-full items-center gap-2 border-t bg-muted/25 px-4 py-1.5 lg:flex lg:px-8">
			{showProjectSwitcher ? (
				<ProjectSwitcher
					showAllProjects={fimaCollaborationEnabled}
					activeProjectId={projectId}
					activeProjectName={activeProjectName}
					availableProjects={availableProjects}
					isActive={isProjectOverviewRoute(projectId, pathname)}
					labels={labels}
					onProjectIntent={prefetchProjectBootstrap}
					onRoutePrefetch={prefetchProjectRoute}
					onSelectProject={setProject}
					pathname={pathname}
					prefetchOnIntent={!constructionBootstrapClickOnly}
					searchable={searchProjects}
					recentScope={searchProjects ? (cacheScope ?? undefined) : undefined}
				/>
			) : null}

			<div className="flex min-w-0 flex-1 items-center gap-1.5 overflow-hidden">
				{primaryProjectNavLinks.map((item) => (
					<ProjectNavLink
						key={item.path}
						item={item}
						onPrefetch={() => router.prefetch(item.href)}
					/>
				))}
			</div>

			{utilityProjectNavLinks.length > 0 ? (
				<div className="hidden shrink-0 items-center gap-1.5 2xl:flex">
					{utilityProjectNavLinks.map((item) => (
						<ProjectNavLink
							key={item.path}
							item={item}
							onPrefetch={() => router.prefetch(item.href)}
							compact
						/>
					))}
				</div>
			) : null}

			{utilityProjectNavLinks.length > 0 ? (
				<ProjectMoreMenu
					labels={labels}
					links={utilityProjectNavLinks}
					onPrefetch={(href) => router.prefetch(href)}
				/>
			) : null}
		</div>
	);
}

function TgemProjectSwitcher({
	activeProjectFilter,
	availableProjects,
	isProjectManagementActive,
	organizationLanguage,
	onPrefetch,
	workspaceView,
}: {
	activeProjectFilter: string | null;
	availableProjects: ProjectSwitcherOption[];
	isProjectManagementActive: boolean;
	organizationLanguage?: string | null;
	onPrefetch: (href: string) => void;
	workspaceView: TgemWorkspaceNavLink["view"];
}) {
	const labels = getTgemProjectNavigationLabels(organizationLanguage);
	const selectedProject = availableProjects.find(
		(project) => project.id === activeProjectFilter,
	);
	const activeLabel = selectedProject?.name
		? selectedProject.name
		: activeProjectFilter === "unassigned"
			? labels.unassigned
			: labels.allProjects;
	const options = [
		{ id: null, name: labels.allProjects },
		{ id: "unassigned", name: labels.unassigned },
		...availableProjects,
	];

	return (
		<DropdownMenu>
			<DropdownMenuTrigger asChild>
				<button
					type="button"
					aria-label={`${labels.projects}: ${activeLabel}`}
					className={cn(
						projectNavItemClasses,
						isProjectManagementActive
							? projectNavItemActiveClasses
							: projectNavItemIdleClasses,
						"w-auto max-w-[320px] shrink-0",
					)}
				>
					<Building2 className={projectNavIconClasses} />
					<span className="text-muted-foreground">{labels.projects}:</span>
					<span className={projectNavLabelClasses}>{activeLabel}</span>
					<ChevronDown className="size-3.5 shrink-0" />
				</button>
			</DropdownMenuTrigger>
			<DropdownMenuContent align="start" className="w-72">
				<DropdownMenuLabel>{labels.switchProject}</DropdownMenuLabel>
				<DropdownMenuSeparator />
				{options.map((project) => {
					const isSelected = (activeProjectFilter ?? null) === project.id;
					const href = getTgemWorkspaceHref(workspaceView, project.id);
					return (
						<DropdownMenuItem key={project.id ?? "all"} asChild>
							<FimaProjectNavigationLink
								href={href}
								prefetch={false}
								onMouseEnter={() => onPrefetch(href)}
								className="flex w-full min-w-0 items-center gap-2"
							>
								<Check
									className={cn(
										"size-4 shrink-0",
										isSelected ? "opacity-100" : "opacity-0",
									)}
								/>
								<span className="min-w-0 truncate">{project.name}</span>
							</FimaProjectNavigationLink>
						</DropdownMenuItem>
					);
				})}
				<DropdownMenuSeparator />
				<DropdownMenuItem asChild>
					<FimaProjectNavigationLink
						href="/dashboard/sites"
						prefetch={false}
						onMouseEnter={() => onPrefetch("/dashboard/sites")}
					>
						<Building2 className="size-4" />
						{labels.manageProjects}
					</FimaProjectNavigationLink>
				</DropdownMenuItem>
			</DropdownMenuContent>
		</DropdownMenu>
	);
}

function getTgemWorkspaceHref(
	view: TgemWorkspaceNavLink["view"],
	projectFilter: string | null,
) {
	const searchParams = new URLSearchParams();
	if (projectFilter) searchParams.set("project", projectFilter);
	if (view === "approval") searchParams.set("view", "approval");
	const query = searchParams.toString();
	const pathname =
		view === "settings"
			? "/dashboard/invoices/settings"
			: "/dashboard/invoices";
	return `${pathname}${query ? `?${query}` : ""}`;
}

type ResolvedProjectLink = ReturnType<
	typeof useDashboardNavigation
>["projectNavLinks"][number];

type ProjectSwitcherOption = DashboardNavigationProject;

const projectNavItemClasses =
	"inline-flex h-10 min-w-0 items-center gap-2 rounded-lg border px-3.5 text-[13px] font-medium leading-none whitespace-nowrap transition-[background-color,border-color,color,box-shadow,transform] duration-150 ease-out focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-green-500/20 focus-visible:border-green-500 active:translate-y-px dark:focus-visible:ring-emerald-400/25 dark:focus-visible:border-emerald-400";
const projectNavItemIdleClasses =
	"border-gray-300 bg-transparent text-gray-600 hover:border-gray-400 hover:bg-transparent hover:text-gray-800 dark:border-slate-600 dark:bg-transparent dark:text-slate-300 dark:hover:border-slate-500 dark:hover:bg-transparent dark:hover:text-slate-100";
const projectNavItemLabelClasses =
	"border-gray-300 bg-transparent text-gray-600 dark:border-slate-600 dark:bg-transparent dark:text-slate-400";
const projectNavItemActiveClasses =
	"border-green-300 bg-green-50 text-green-700 shadow-[inset_0_1px_0_rgba(255,255,255,0.65)] dark:border-emerald-500/45 dark:bg-emerald-500/12 dark:text-emerald-300 dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.05)]";
const projectNavIconClasses = "size-4 shrink-0";
const projectNavLabelClasses = "min-w-0 overflow-hidden text-ellipsis";

export function ProjectSwitcher({
	sidebar,
	showAllProjects = false,
	activeProjectId,
	activeProjectName,
	availableProjects,
	isActive,
	labels,
	onProjectIntent,
	onRoutePrefetch,
	onSelectProject,
	pathname,
	prefetchOnIntent = true,
	searchable = false,
	recentScope,
}: {
	sidebar?: "expanded" | "compact";
	showAllProjects?: boolean;
	activeProjectId: string;
	activeProjectName: string;
	availableProjects: ProjectSwitcherOption[];
	isActive: boolean;
	labels: ReturnType<typeof getProjectNavigationLabels>;
	onProjectIntent?: (siteId: string) => void;
	onRoutePrefetch?: (href: string) => void;
	onSelectProject: (id: string, name: string) => void;
	pathname: string;
	prefetchOnIntent?: boolean;
	searchable?: boolean;
	recentScope?: string;
}) {
	const [open, setOpen] = useState(false);
	const [search, setSearch] = useState("");
	const searchInput = useRef<HTMLInputElement>(null);
	const menu = useRef<HTMLDivElement>(null);
	const intentTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
	const preparedProjects = useRef(new Set<string>());
	const workspace = useWorkspaceNavigation();
	const [recent, setRecent] = useState<{ scope: string; ids: string[] } | null>(
		null,
	);
	useEffect(() => {
		if (!recentScope) return;
		const key = `project-switcher:recent:${recentScope}`;
		let ids: string[] = activeProjectId ? [activeProjectId] : [];
		try {
			const stored: unknown = JSON.parse(localStorage.getItem(key) ?? "[]");
			if (Array.isArray(stored)) {
				ids = ids
					.concat(
						stored.filter(
							(item): item is string =>
								typeof item === "string" && item !== activeProjectId,
						),
					)
					.slice(0, 20);
			}
			if (activeProjectId) localStorage.setItem(key, JSON.stringify(ids));
		} catch {}
		setRecent({ scope: recentScope, ids });
	}, [activeProjectId, recentScope]);
	const projects = normalizeProjectSwitcherOptions(
		showAllProjects
			? [{ id: "__all__", name: "Visi projekti" }, ...availableProjects]
			: availableProjects,
		activeProjectId,
		activeProjectName,
	);
	if (recentScope) {
		const visited = recent?.scope === recentScope ? recent.ids : [];
		const priority = new Map(
			[activeProjectId, ...visited.filter((id) => id !== activeProjectId)].map(
				(id, index) => [id, index],
			),
		);
		projects.sort(
			(first, second) =>
				(priority.get(first.id) ?? priority.size) -
				(priority.get(second.id) ?? priority.size),
		);
	}
	const query = normalizeProjectSearch(search.trim());
	const visibleProjects = query
		? projects.filter(({ name }) =>
				normalizeProjectSearch(name).includes(query),
			)
		: projects;
	const clearIntentTimer = () => {
		if (!intentTimer.current) return;
		clearTimeout(intentTimer.current);
		intentTimer.current = null;
	};
	const prepareProject = (projectId: string, href: string) => {
		clearIntentTimer();
		if (
			projectId === "__all__" ||
			projectId === activeProjectId ||
			preparedProjects.current.has(projectId) ||
			workspace?.store.hasRoute(href)
		)
			return;
		if (workspace?.sbStommeProjectIds?.includes(projectId)) {
			void workspace.prepareSb?.(projectId)?.catch(() => {});
			return;
		}
		if (
			!prefetchOnIntent &&
			!projects.find((project) => project.id === projectId)?.fimaActsEnabled
		)
			return;
		if (!onProjectIntent && !onRoutePrefetch) return;
		preparedProjects.current.add(projectId);
		if (onProjectIntent) onProjectIntent(projectId);
		else onRoutePrefetch?.(href);
	};
	const scheduleProject = (project: ProjectSwitcherOption, href: string) => {
		clearIntentTimer();
		if (!prefetchOnIntent && !project.fimaActsEnabled) return;
		intentTimer.current = setTimeout(
			() => prepareProject(project.id, href),
			180,
		);
	};
	const getPreferredProjectHref = (projectId: string) => {
		const fallback = getProjectSwitchHref(
			projectId,
			pathname,
			workspace?.sbStommeProjectIds,
		);
		return workspace?.store.preferredHref(projectId, fallback) ?? fallback;
	};
	const handleOpenChange = (nextOpen: boolean) => {
		setOpen(nextOpen);
		if (!nextOpen) {
			clearIntentTimer();
			setSearch("");
			return;
		}
		if (!onProjectIntent) return;
		const alternatives = projects.filter(
			(project) => project.id !== "__all__" && project.id !== activeProjectId,
		);
		if (alternatives.length !== 1) return;
		const project = alternatives[0];
		if (!project) return;
		if (!prefetchOnIntent && !project.fimaActsEnabled) return;
		prepareProject(project.id, getPreferredProjectHref(project.id));
	};
	useEffect(
		() => () => {
			if (intentTimer.current) clearTimeout(intentTimer.current);
		},
		[],
	);
	useEffect(() => {
		if (!searchable || !open) return;
		const frame = requestAnimationFrame(() => searchInput.current?.focus());
		return () => cancelAnimationFrame(frame);
	}, [open, searchable]);

	const sidebarClasses = sidebar && cn(
		"h-10 w-full max-w-full gap-2 rounded-md border-border bg-background px-2.5 text-sm text-foreground hover:bg-accent focus-visible:ring-ring/40 [&>span]:flex-1 [&>span]:text-left",
		sidebar === "compact" && "justify-center px-0 [&>span]:sr-only [&>svg:last-child]:hidden",
	);
	if (projects.length === 0 || (projects.length === 1 && (!sidebar || activeProjectId))) {
		return (
			<div
				className={cn(
					projectNavItemClasses,
					isActive ? projectNavItemActiveClasses : projectNavItemLabelClasses,
					"w-auto max-w-[320px] shrink-0 cursor-default justify-start",
					sidebarClasses,
				)}
				title={sidebar ? activeProjectName : undefined}
				aria-current={isActive ? "page" : undefined}
			>
				<Building2 className={projectNavIconClasses} />
				<span className={projectNavLabelClasses}>{activeProjectName}</span>
			</div>
		);
	}

	return (
		<DropdownMenu open={open} onOpenChange={handleOpenChange}>
			<DropdownMenuTrigger asChild>
				<button
					type="button"
					className={cn(
						projectNavItemClasses,
						isActive ? projectNavItemActiveClasses : projectNavItemIdleClasses,
						"w-auto max-w-[320px] shrink-0 justify-start",
						sidebarClasses,
					)}
					title={sidebar ? activeProjectName : undefined}
					aria-label={labels.switchProject}
					aria-current={isActive ? "page" : undefined}
				>
					<Building2 className={projectNavIconClasses} />
					<span className={projectNavLabelClasses}>{activeProjectName}</span>
					<ChevronDown
						className={cn(
							"size-3.5 shrink-0 transition-transform duration-150 ease-out",
							open ? "rotate-180" : "rotate-0",
						)}
					/>
				</button>
			</DropdownMenuTrigger>
			<DropdownMenuContent ref={menu} align="start" className="w-72">
				<DropdownMenuLabel>{labels.switchProject}</DropdownMenuLabel>
				{searchable ? (
					<div className="sticky top-0 z-10 bg-popover px-1 pb-1">
						<Search
							aria-hidden="true"
							className="pointer-events-none absolute left-3 top-2 size-4 text-muted-foreground"
						/>
						<Input
							ref={searchInput}
							value={search}
							onFocus={clearIntentTimer}
							onChange={(event) => setSearch(event.target.value)}
							aria-label={labels.searchProjects}
							placeholder={labels.searchProjects}
							autoComplete="off"
							className="h-8 pl-8"
							onKeyDown={(event) => {
								if (event.key === "Escape" || event.key === "Tab") return;
								event.stopPropagation();
								if (
									event.nativeEvent.isComposing ||
									!["ArrowDown", "ArrowUp", "Enter"].includes(event.key)
								)
									return;
								event.preventDefault();
								const items =
									menu.current?.querySelectorAll<HTMLElement>(
										'[role="menuitem"]',
									);
								if (event.key === "Enter") {
									items?.[0]?.click();
								} else {
									(event.key === "ArrowUp"
										? items?.[items.length - 1]
										: items?.[0]
									)?.focus();
								}
							}}
						/>
					</div>
				) : null}
				<DropdownMenuSeparator />
				{!visibleProjects.length ? (
					<p className="px-2 py-2 text-sm text-muted-foreground">
						{labels.noProjects}
					</p>
				) : null}
				{visibleProjects.map((project) => {
					const href =
						project.id === "__all__"
							? "/dashboard/all-projects"
							: getPreferredProjectHref(project.id);
					return (
						<DropdownMenuItem key={project.id} asChild>
							<FimaProjectNavigationLink
								href={href}
								prefetch={false}
								aria-current={
									project.id === activeProjectId ? "page" : undefined
								}
								onClick={() => {
									if (project.id !== "__all__") {
										prepareProject(project.id, href);
										onSelectProject(project.id, project.name);
									}
									if (searchable) handleOpenChange(false);
								}}
								onFocus={() => scheduleProject(project, href)}
								onMouseEnter={() => scheduleProject(project, href)}
								onMouseLeave={clearIntentTimer}
								onTouchStart={() => {
									if (prefetchOnIntent || project.fimaActsEnabled)
										prepareProject(project.id, href);
								}}
								className={cn(
									"flex w-full min-w-0 items-center gap-2",
									project.id === activeProjectId
										? "text-green-700 dark:text-emerald-300"
										: "text-muted-foreground",
								)}
							>
								<Building2 className="size-4 shrink-0" />
								<span className="min-w-0 truncate">{project.name}</span>
							</FimaProjectNavigationLink>
						</DropdownMenuItem>
					);
				})}
			</DropdownMenuContent>
		</DropdownMenu>
	);
}

function ProjectNavLink({
	compact = false,
	item,
	onPrefetch,
}: {
	compact?: boolean;
	item: ResolvedProjectLink;
	onPrefetch: () => void;
}) {
	return (
		<Tooltip delayDuration={700}>
			<TooltipTrigger asChild>
				<FimaProjectNavigationLink
					href={item.href}
					prefetch={false}
					aria-label={item.displayName}
					onMouseEnter={onPrefetch}
					data-tour={item.dataTour}
					aria-current={item.isActive ? "page" : undefined}
					className={cn(
						projectNavItemClasses,
						item.isActive
							? projectNavItemActiveClasses
							: projectNavItemIdleClasses,
						compact
							? "w-auto max-w-[220px] shrink-0"
							: "w-auto max-w-[300px] shrink",
					)}
				>
					<item.icon className={projectNavIconClasses} />
					<span className={projectNavLabelClasses}>{item.displayName}</span>
				</FimaProjectNavigationLink>
			</TooltipTrigger>
			<TooltipContent
				side="bottom"
				align="start"
				sideOffset={8}
				className="max-w-[260px] text-balance px-3 py-2 text-xs leading-relaxed"
			>
				{item.description}
			</TooltipContent>
		</Tooltip>
	);
}

function ProjectMoreMenu({
	labels,
	links,
	onPrefetch,
}: {
	labels: { more: string; project: string };
	links: ResolvedProjectLink[];
	onPrefetch: (href: string) => void;
}) {
	return (
		<DropdownMenu>
			<DropdownMenuTrigger asChild>
				<button
					type="button"
					className={cn(
						projectNavItemClasses,
						projectNavItemIdleClasses,
						"shrink-0 2xl:hidden",
					)}
					aria-label={labels.more}
				>
					<MoreHorizontal className={projectNavIconClasses} />
					<span className={projectNavLabelClasses}>{labels.more}</span>
					<ChevronDown className="size-4 shrink-0" />
				</button>
			</DropdownMenuTrigger>
			<DropdownMenuContent align="end" className="w-56">
				<DropdownMenuLabel>{labels.project}</DropdownMenuLabel>
				<DropdownMenuSeparator />
				{links.map((item) => (
					<DropdownMenuItem key={item.path} asChild>
						<FimaProjectNavigationLink
							href={item.href}
							prefetch={false}
							onMouseEnter={() => onPrefetch(item.href)}
							className={cn(
								"flex w-full items-center gap-2",
								item.isActive
									? "text-green-700 dark:text-emerald-300"
									: "text-muted-foreground",
							)}
						>
							<item.icon className="size-4" />
							<span className="min-w-0 truncate">{item.displayName}</span>
						</FimaProjectNavigationLink>
					</DropdownMenuItem>
				))}
			</DropdownMenuContent>
		</DropdownMenu>
	);
}

function getProjectSwitchHref(
	projectId: string,
	pathname: string,
	sbStommeProjectIds?: readonly string[],
) {
	const projectPath = /^\/dashboard\/sites\/[^/]+(?:\/([^?#]+))?/.exec(
		pathname,
	)?.[1];
	const destination =
		projectPath === "legacy-diary" ||
		(projectPath === "owner" && !sbStommeProjectIds?.includes(projectId))
			? "dashboard"
			: projectPath;
	return `/dashboard/sites/${projectId}/${destination || "dashboard"}`;
}

function isProjectOverviewRoute(projectId: string, pathname: string) {
	return pathname === `/dashboard/sites/${projectId}`;
}

function normalizeProjectSwitcherOptions(
	availableProjects: ProjectSwitcherOption[],
	activeProjectId: string,
	activeProjectName: string,
) {
	const projects = availableProjects.some(
		(project) => project.id === activeProjectId,
	)
		? availableProjects
		: [{ id: activeProjectId, name: activeProjectName }, ...availableProjects];
	return projects.filter((project) => project.id && project.name);
}

function normalizeProjectSearch(value: string) {
	return value.normalize("NFD").replace(/\p{M}/gu, "").toLocaleLowerCase("lv");
}

export function getProjectNavigationLabels(language?: string | null) {
	return String(language ?? "")
		.toLowerCase()
		.startsWith("lv")
		? {
				more: "Vairāk",
				project: "Projekts",
				switchProject: "Mainīt projektu",
				searchProjects: "Meklēt projektu",
				noProjects: "Nav atrasts neviens projekts.",
			}
		: {
				more: "More",
				project: "Project",
				switchProject: "Switch project",
				searchProjects: "Search projects",
				noProjects: "No matching projects.",
			};
}
