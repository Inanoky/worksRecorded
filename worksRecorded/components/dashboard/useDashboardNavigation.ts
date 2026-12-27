"use client";

import { usePathname, useRouter } from "next/navigation";
import { useContext, useEffect, useMemo, useState } from "react";
import { WorkspaceNavigationContext } from "@/components/projects/WorkspaceNavigation";
import { useProject } from "@/components/providers/ProjectProvider";
import { hasInlineDiaryPhotos } from "@/flows/default-construction/lib/diary-photos";
import { getFlowModuleUi } from "@/lib/flows/registry";
import { FLOW_MODULE_KEYS, type FlowModuleKey } from "@/lib/flows/types";
import { getProjectNavigationRuntimeForSite } from "@/lib/production-flow/runtime-server";
import {
	type GlobalNavLink,
	getNavLinks,
	getProjectNavLinks,
	type ProjectNavLink,
} from "./NavLinks";

export type DashboardNavigationProject = {
	id: string;
	name: string;
	fimaActsEnabled?: boolean;
	fimaForma2Enabled?: boolean;
};

type ResolvedGlobalNavLink = GlobalNavLink & {
	isActive: boolean;
};

type ResolvedProjectNavLink = ProjectNavLink & {
	href: string;
	displayName: string;
	isActive: boolean;
};

type DashboardNavigationOptions = {
	retainProject?: boolean;
	fimaCollaborationEnabled?: boolean;
	availableProjects?: readonly DashboardNavigationProject[];
	organizationId?: string | null;
	organizationLanguage?: string | null;
	canAccessAiEvals?: boolean;
	canAccessFlowConfigAdmin?: boolean;
	canAccessSbStommeOwner?: boolean;
	flowModuleKey?: FlowModuleKey | null;
};

type ProjectNavigationRuntime = Awaited<
	ReturnType<typeof getProjectNavigationRuntimeForSite>
>;

const projectNavigationRuntimeCache = new Map<
	string,
	Promise<ProjectNavigationRuntime>
>();

export function useDashboardNavigation({
	retainProject = false,
	fimaCollaborationEnabled = false,
	availableProjects,
	organizationId,
	organizationLanguage,
	canAccessAiEvals = false,
	canAccessFlowConfigAdmin = false,
	canAccessSbStommeOwner = false,
	flowModuleKey = null,
}: DashboardNavigationOptions) {
	const { projectId, projectName, setProject } = useProject();
	const pathname = usePathname();
	const router = useRouter();
	const pathProjectId =
		retainProject && pathname === "/dashboard/sites/new"
			? ""
			: getProjectIdFromPathname(pathname);
	const candidateId = pathProjectId || projectId;
	const knownProject = availableProjects?.find(
		(project) => project.id === candidateId,
	);
	const activeProjectId = retainProject && !knownProject ? "" : candidateId;
	const workspace = useContext(WorkspaceNavigationContext);
	const knownSbStomme =
		workspace?.sbStommeProjectIds?.includes(activeProjectId) === true;
	const [navigationRuntime, setNavigationRuntime] = useState<{
		siteId: string;
		data: ProjectNavigationRuntime;
	} | null>(null);
	const isProjectRoute = !!pathProjectId;
	const showProjectLinks = retainProject ? !!knownProject : isProjectRoute;
	const languageLabel = normalizeLanguageLabel(organizationLanguage);
	const loadingLimeniProject =
		showProjectLinks &&
		!!knownProject &&
		!knownSbStomme &&
		flowModuleKey === FLOW_MODULE_KEYS.DEFAULT_CONSTRUCTION &&
		hasInlineDiaryPhotos(organizationId) &&
		navigationRuntime?.siteId !== activeProjectId;
	const preloadedProjectName =
		knownSbStomme ||
		loadingLimeniProject ||
		knownProject?.fimaActsEnabled ||
		knownProject?.fimaForma2Enabled
			? (knownProject?.name ?? "")
			: "";
	const runtime =
		navigationRuntime?.siteId === activeProjectId
			? navigationRuntime.data
			: null;
	const productionNavigationConfig = runtime?.productionConfig ?? null;
	const activeFlowModuleKey = knownSbStomme
		? FLOW_MODULE_KEYS.SBSTOMME_CONSTRUCTION
		: (runtime?.flowModuleKey ??
			(knownProject?.fimaForma2Enabled || loadingLimeniProject
				? FLOW_MODULE_KEYS.DEFAULT_CONSTRUCTION
				: null));
	const showAnalytics =
		activeFlowModuleKey === FLOW_MODULE_KEYS.DEFAULT_CONSTRUCTION ||
		activeFlowModuleKey === FLOW_MODULE_KEYS.SBSTOMME_CONSTRUCTION;
	const isSbStommeProject =
		activeFlowModuleKey === FLOW_MODULE_KEYS.SBSTOMME_CONSTRUCTION;
	const showSbStommeOwner =
		isProjectRoute &&
		canAccessSbStommeOwner &&
		activeFlowModuleKey === FLOW_MODULE_KEYS.SBSTOMME_CONSTRUCTION;
	const showVisual = runtime?.visualEnabled === true || loadingLimeniProject;
	const showFimaActs =
		fimaCollaborationEnabled && knownProject?.fimaActsEnabled === true;
	const activeProjectName = retainProject
		? (knownProject?.name ?? "")
		: activeProjectId === projectId && projectName
			? projectName
			: runtime?.siteName || preloadedProjectName;

	const globalNavLinks = useMemo<ResolvedGlobalNavLink[]>(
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

	const baseProjectNavLinks = useMemo(
		() =>
			getProjectNavLinks(organizationLanguage, {
				showAnalytics,
				showVisual,
				showFimaActs,
				showSbStommeOwner,
				showSbStommeReports: isSbStommeProject,
			}),
		[
			organizationLanguage,
			showAnalytics,
			showVisual,
			showFimaActs,
			showSbStommeOwner,
			isSbStommeProject,
		],
	);

	useEffect(() => {
		if (!activeProjectId || !isProjectRoute || knownSbStomme) return;
		let cancelled = false;

		getProjectNavigationRuntime(activeProjectId)
			.then((runtime) => {
				if (cancelled) return;
				setNavigationRuntime({ siteId: activeProjectId, data: runtime });
				if (runtime?.siteName && activeProjectId !== projectId && !projectId) {
					setProject(activeProjectId, runtime.siteName);
				}
			})
			.catch(() => {
				if (cancelled) return;
				setNavigationRuntime({ siteId: activeProjectId, data: null });
			});

		return () => {
			cancelled = true;
		};
	}, [activeProjectId, isProjectRoute, knownSbStomme, projectId, setProject]);

	const flowModuleUi = getFlowModuleUi(activeFlowModuleKey);
	const flowHiddenProjectNavPaths = flowModuleUi.hiddenProjectNavPaths;
	const hiddenProjectNavPaths = useMemo(
		() =>
			new Set([
				...(productionNavigationConfig?.navigation.hiddenProjectNavPaths ?? []),
				...(flowHiddenProjectNavPaths ?? []),
			]),
		[flowHiddenProjectNavPaths, productionNavigationConfig],
	);

	const configuredProductionJournalLabel = productionNavigationConfig
		? languageLabel === "lv"
			? productionNavigationConfig.labels.navigationTitleLv
			: productionNavigationConfig.labels.navigationTitle
		: languageLabel === "lv"
			? "Būvdarbu žurnāls"
			: "Construction journal";
	const flowProjectNavigation = flowModuleUi.projectNavigation;

	const projectNavLinks = useMemo<ResolvedProjectNavLink[]>(
		() =>
			baseProjectNavLinks
				.filter(
					({ path }) => showProjectLinks && !hiddenProjectNavPaths.has(path),
				)
				.map((item) => {
					const href = `/dashboard/sites/${activeProjectId}/${item.path}`;
					const flowNavigationItem = flowProjectNavigation?.[item.path];
					const flowLabel = flowNavigationItem
						? languageLabel === "lv"
							? flowNavigationItem.labelLv || flowNavigationItem.label
							: flowNavigationItem.label
						: null;
					const flowDescription = flowNavigationItem
						? languageLabel === "lv"
							? flowNavigationItem.descriptionLv ||
								flowNavigationItem.description
							: flowNavigationItem.description
						: null;
					const displayName =
						flowLabel ??
						(item.path === "dashboard"
							? configuredProductionJournalLabel
							: item.name);
					return {
						...item,
						description: flowDescription || item.description,
						href,
						displayName,
						isActive: pathname === href,
					};
				}),
		[
			baseProjectNavLinks,
			configuredProductionJournalLabel,
			flowProjectNavigation,
			hiddenProjectNavPaths,
			showProjectLinks,
			languageLabel,
			pathname,
			activeProjectId,
		],
	);

	const primaryProjectNavLinks = useMemo(
		() => projectNavLinks.filter((item) => item.priority === "primary"),
		[projectNavLinks],
	);

	const utilityProjectNavLinks = useMemo(
		() => projectNavLinks.filter((item) => item.priority === "utility"),
		[projectNavLinks],
	);

	useEffect(() => {
		if (retainProject) {
			if (
				pathProjectId &&
				knownProject &&
				(projectId !== pathProjectId || projectName !== knownProject.name)
			) {
				setProject(pathProjectId, knownProject.name);
			}
			return;
		}
		const isAboveProject =
			pathname === "/dashboard" ||
			pathname === "/dashboard/sites" ||
			pathname === "/dashboard/owner";
		if (isAboveProject && (projectId || projectName)) setProject("", "");
	}, [
		pathname,
		projectId,
		projectName,
		setProject,
		retainProject,
		pathProjectId,
		knownProject,
	]);

	return {
		globalNavLinks,
		isProjectRoute,
		pathname,
		primaryProjectNavLinks,
		projectId: activeProjectId,
		projectName: activeProjectName,
		projectNavLinks,
		router,
		utilityProjectNavLinks,
	};
}

function getProjectIdFromPathname(pathname: string) {
	return /^\/dashboard\/sites\/([^/]+)/.exec(pathname)?.[1] ?? "";
}

function getProjectNavigationRuntime(projectId: string) {
	const cached = projectNavigationRuntimeCache.get(projectId);
	if (cached) return cached;

	const runtime = getProjectNavigationRuntimeForSite(projectId).catch(
		(error) => {
			projectNavigationRuntimeCache.delete(projectId);
			throw error;
		},
	);
	projectNavigationRuntimeCache.set(projectId, runtime);
	return runtime;
}

function normalizeLanguageLabel(language?: string | null) {
	return String(language ?? "")
		.toLowerCase()
		.startsWith("lv")
		? "lv"
		: "en";
}
