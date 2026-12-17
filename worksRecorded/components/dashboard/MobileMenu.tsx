"use client";

import { Building2, Check, Menu } from "lucide-react";
import { useSearchParams } from "next/navigation";
import { FimaProjectNavigationLink } from "@/components/fima/FimaProjectNavigationLink";
import { useWorkspaceNavigation } from "@/components/projects/WorkspaceNavigation";
import { Button } from "@/components/ui/button";
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuLabel,
	DropdownMenuSeparator,
	DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { FLOW_MODULE_KEYS, type FlowModuleKey } from "@/lib/flows/types";
import { cn } from "@/lib/utils/utils";
import { DashboardSettingsLink } from "./DashboardSettingsLink";
import {
	getTgemProjectNavigationLabels,
	getTgemWorkspaceNavLinks,
	type TgemWorkspaceNavLink,
} from "./NavLinks";
import {
	type DashboardNavigationProject,
	useDashboardNavigation,
} from "./useDashboardNavigation";

export function MobileMenu({
	fimaCollaborationEnabled = false,
	organizationId,
	organizationLanguage,
	canAccessAiEvals = false,
	canAccessFlowConfigAdmin = false,
	canAccessSbStommeOwner = false,
	flowModuleKey = null,
	availableProjects = [],
}: {
	fimaCollaborationEnabled?: boolean;
	organizationId?: string | null;
	organizationLanguage?: string | null;
	canAccessAiEvals?: boolean;
	canAccessFlowConfigAdmin?: boolean;
	canAccessSbStommeOwner?: boolean;
	flowModuleKey?: FlowModuleKey | null;
	availableProjects?: DashboardNavigationProject[];
}) {
	const {
		globalNavLinks,
		isProjectRoute,
		pathname,
		projectId,
		projectName,
		projectNavLinks,
	} = useDashboardNavigation({
		fimaCollaborationEnabled,
		availableProjects,
		organizationId,
		organizationLanguage,
		canAccessAiEvals,
		canAccessFlowConfigAdmin,
		canAccessSbStommeOwner,
		flowModuleKey,
	});
	const searchParams = useSearchParams();
	const workspace = useWorkspaceNavigation();
	const labels = getMobileMenuLabels(organizationLanguage);
	const isTgem = flowModuleKey === FLOW_MODULE_KEYS.TGEM_INVOICE_APPROVAL;
	const activeTgemView: TgemWorkspaceNavLink["view"] | null =
		pathname === "/dashboard/invoices/settings"
			? "settings"
			: pathname === "/dashboard/invoices" &&
					searchParams.get("view") === "approval"
				? "approval"
				: pathname === "/dashboard/invoices"
					? "register"
					: null;
	const tgemWorkspaceLinks = isTgem
		? getTgemWorkspaceNavLinks(organizationLanguage).map((item) => ({
				...item,
				href: getTgemWorkspaceHref(item.view, searchParams.get("project")),
				isActive: item.view === activeTgemView,
			}))
		: [];
	const tgemProjectLabels =
		getTgemProjectNavigationLabels(organizationLanguage);
	const activeProjectFilter = searchParams.get("project");
	const tgemProjectOptions = [
		{ id: null, name: tgemProjectLabels.allProjects },
		{ id: "unassigned", name: tgemProjectLabels.unassigned },
		...availableProjects,
	];

	return (
		<DropdownMenu>
			<DropdownMenuTrigger asChild>
				<Button
					variant="ghost"
					size="icon"
					className="rounded-full"
					aria-label={labels.workspace}
				>
					<Menu className="h-5 w-5" />
				</Button>
			</DropdownMenuTrigger>
			<DropdownMenuContent
				align="start"
				className="max-h-[80vh] w-72 overflow-y-auto"
			>
				<DropdownMenuLabel>{labels.workspace}</DropdownMenuLabel>
				{fimaCollaborationEnabled ? (
					<>
						<DropdownMenuItem asChild>
							<FimaProjectNavigationLink
								href="/dashboard/all-projects"
								aria-current={
									pathname === "/dashboard/all-projects" ? "page" : undefined
								}
							>
								Visi projekti
							</FimaProjectNavigationLink>
						</DropdownMenuItem>
						{availableProjects.map((project) => (
							<DropdownMenuItem key={project.id} asChild>
								<FimaProjectNavigationLink
									href={workspace?.store.preferredHref(project.id, `/dashboard/sites/${project.id}/dashboard`) ?? `/dashboard/sites/${project.id}/dashboard`}
								>
									{project.name}
								</FimaProjectNavigationLink>
							</DropdownMenuItem>
						))}
						<DropdownMenuSeparator />
					</>
				) : null}
				{isTgem ? (
					<>
						<DropdownMenuSeparator />
						<DropdownMenuLabel>{tgemProjectLabels.projects}</DropdownMenuLabel>
						{tgemProjectOptions.map((project) => {
							const href = getTgemInvoiceProjectHref(
								project.id,
								activeTgemView ?? "register",
							);
							const isSelected = (activeProjectFilter ?? null) === project.id;
							return (
								<DropdownMenuItem key={project.id ?? "all"} asChild>
									<FimaProjectNavigationLink href={href} prefetch={false}>
										<Check
											className={cn(
												"size-4",
												isSelected ? "opacity-100" : "opacity-0",
											)}
										/>
										<span className="min-w-0 truncate">{project.name}</span>
									</FimaProjectNavigationLink>
								</DropdownMenuItem>
							);
						})}
						<DropdownMenuItem asChild>
							<FimaProjectNavigationLink
								href="/dashboard/sites"
								prefetch={false}
							>
								<Building2 className="size-4" />
								{tgemProjectLabels.manageProjects}
							</FimaProjectNavigationLink>
						</DropdownMenuItem>
						<DropdownMenuSeparator />
					</>
				) : null}
				{tgemWorkspaceLinks.map((item) => (
					<DropdownMenuItem key={item.view} asChild>
						<FimaProjectNavigationLink
							href={item.href}
							prefetch={false}
							className={cn(
								"flex w-full items-center gap-2",
								item.isActive
									? "text-green-700 dark:text-emerald-300"
									: "text-muted-foreground",
							)}
						>
							<item.icon className="size-4" />
							<span className="min-w-0 truncate">{item.name}</span>
						</FimaProjectNavigationLink>
					</DropdownMenuItem>
				))}
				{globalNavLinks.map((item) => (
					<DropdownMenuItem key={item.name} asChild>
						<DashboardSettingsLink
							href={item.href}
							prefetch={false}
							aria-current={item.isActive ? "page" : undefined}
							className={cn(
								"flex w-full items-center gap-2",
								item.isActive
									? "text-green-700 dark:text-emerald-300"
									: "text-muted-foreground",
							)}
						>
							<item.icon className="size-4" />
							<span className="min-w-0 truncate">{item.name}</span>
						</DashboardSettingsLink>
					</DropdownMenuItem>
				))}

				{projectNavLinks.length > 0 &&
				(!isProjectRoute || (projectName && projectId)) ? (
					<>
						<DropdownMenuSeparator />
						{isProjectRoute ? (
							<DropdownMenuLabel className="min-w-0">
								<span className="block truncate">{projectName}</span>
							</DropdownMenuLabel>
						) : null}
						{projectNavLinks.map((item) => (
							<DropdownMenuItem key={item.path} asChild>
								<FimaProjectNavigationLink
									href={item.href}
									prefetch={false}
									data-tour={item.dataTour}
									aria-current={item.isActive ? "page" : undefined}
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
					</>
				) : null}
			</DropdownMenuContent>
		</DropdownMenu>
	);
}

function getTgemInvoiceProjectHref(
	projectFilter: string | null,
	view: TgemWorkspaceNavLink["view"],
) {
	return getTgemWorkspaceHref(view, projectFilter);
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

function getMobileMenuLabels(language?: string | null) {
	return String(language ?? "")
		.toLowerCase()
		.startsWith("lv")
		? { workspace: "Darba vide" }
		: { workspace: "Workspace" };
}
