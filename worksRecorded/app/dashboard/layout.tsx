import { FimaProjectProvider } from "@/components/fima/FimaProjectProvider";
import { RegisterWorkspaceRoot } from "@/components/projects/ProjectRegistration";
import { CachedLimeniGantt } from "@/flows/default-construction/frontend/CachedLimeniGantt";
import { CachedLimeniProjectComparison } from "@/flows/default-construction/frontend/CachedLimeniProjectComparison";
import { ProjectWorkspaceProvider, ProjectWorkspaceViewport } from "@/components/projects/ProjectWorkspaces";
// worksRecorded\app\dashboard\layout.tsx

import { LogoutLink } from "@kinde-oss/kinde-auth-nextjs/components";
import { BadgeQuestionMark, CircleUser, X } from "lucide-react";
import { headers } from "next/headers";
import Link from "next/link";
import type { ReactNode } from "react";
import { BbbuveSuiteLogo } from "@/components/dashboard/BbbuveSuiteLogo";
import { BbbuveSuiteTheme } from "@/components/dashboard/BbbuveSuiteTheme";
import {
	DashboardItems,
	DashboardProjectNavigation,
} from "@/components/dashboard/DashboardItems";
import {
	DashboardSettingsContent,
	DashboardSettingsProvider,
} from "@/components/dashboard/DashboardSettingsProvider";
import { LanguageFlagSwitcher } from "@/components/dashboard/LanguageFlagSwitcher";
import { LimeniSuiteLogo } from "@/components/dashboard/LimeniSuiteLogo";
import { LimeniSuiteTheme } from "@/components/dashboard/LimeniSuiteTheme";
import { OceltSuiteLogo } from "@/components/dashboard/OceltSuiteLogo";
import { OceltSuiteTheme } from "@/components/dashboard/OceltSuiteTheme";
import { DEMO_SITE_ID } from "@/flows/demo/constants";
import { ProdevSuiteLogo } from "@/components/dashboard/ProdevSuiteLogo";
import { ProdevSuiteTheme } from "@/components/dashboard/ProdevSuiteTheme";
import { SbStommeSuiteLogo } from "@/components/dashboard/SbStommeSuiteLogo";
import { SbStommeSuiteTheme } from "@/components/dashboard/SbStommeSuiteTheme";
import { ThemeToggle } from "@/components/dashboard/ThemeToggle";
import { clearUserTourAction } from "@/components/joyride/user-tour-action";
import {
	workspaceCatalogRevision,
	workspaceCatalogScope,
} from "@/components/projects/workspace-catalog";
import { WorkspaceCatalogRefresh } from "@/components/projects/WorkspaceCatalogRefresh";
import { ProjectLoadingProgressProvider } from "@/components/providers/ProjectLoadingProgressProvider";
import { ProjectProvider } from "@/components/providers/ProjectProvider";
import { FimaSuiteLogo } from "@/components/sitediary/FimaSuiteLogo";
import { FimaSuiteTheme } from "@/components/sitediary/FimaSuiteTheme";
import {
	FimaProjectWarehousePreload,
	FimaWarehouseProvider,
} from "@/components/sitediary/FimaWarehouseProvider";
import { Button } from "@/components/ui/button";
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { DiarySaveProvider } from "@/flows/default-construction/frontend/DiarySaveProvider";
import { LIMENI_ORGANIZATION_ID } from "@/flows/default-construction/lib/diary-photos";
import { SB_STOMME_ORGANIZATION_ID } from "@/flows/default-construction/sb-stomme-inline-plan/model";
import { getSbStommeOwnerAccess } from "@/flows/sbstomme-construction/owner-access";
import { ProjectSidebarFrame, type ProjectSidebarOptions } from "@/components/dashboard/ProjectSidebarFrame";
import { type SbStommeFrameOptions, SbStommeProjectFrame } from "@/flows/sbstomme-construction/SbStommeProjectFrame";
import { SbStommeProjectCacheProvider } from "@/flows/sbstomme-construction/SbStommeProjectCache";
import { ZtcNavigationProvider, ZtcNavigationViewport } from "@/flows/ztc-production/frontend/ZtcNavigation";
import { isAiEvalUiEnabled } from "@/lib/ai-evals/local-gate";
import { isBbbuveOrganization } from "@/lib/branding/bbbuve";
import { isOceltOrganization } from "@/lib/branding/ocelt";
import { isProdevOrganization } from "@/lib/branding/prodev";
import {
	loadDashboardRequestData,
} from "@/lib/dashboard/dashboard-request-data";
import { getDashboardMessages } from "@/lib/dashboard-i18n";
import { isFimaDiary } from "@/lib/fima/diary-collaboration";
import { FLOW_MODULE_KEYS } from "@/lib/flows/types";
import { canAccessFlowConfigAdmin } from "@/lib/production-flow/config";
import {
	loadTgemAccessScope,
	visibleTgemSites,
} from "@/lib/tgem-invoice-approval/access";
import { hasAiEvalAccess } from "@/lib/utils/ai-context-access";
import { prisma } from "@/lib/utils/db";
import { MobileMenu } from "../../components/dashboard/MobileMenu";
import { requireUser } from "../../lib/utils/requireUser";

export default async function DashboardLayout({
	children,
}: {
	children: ReactNode;
}) {
	const user = await requireUser();
	const userId = user.id;
	const dashboardData = await loadDashboardRequestData(userId);
	const { account, flowModuleKey, isSuperUser, organizationId } = dashboardData;
	const email = account?.email ?? null;
	const organizationLanguage = account?.organization?.orgLanguage ?? "en";
	const accountOrganizationId = account?.organizationId ?? null;
	const projectCacheScope = workspaceCatalogScope(userId, accountOrganizationId);
	const sbStommeOwnerAccess = await getSbStommeOwnerAccess(userId, accountOrganizationId);
	const canAccessSbStommeOwner = Boolean(sbStommeOwnerAccess);
	const sbStommeOrganizationId = flowModuleKey === FLOW_MODULE_KEYS.SBSTOMME_CONSTRUCTION
		? organizationId
		: sbStommeOwnerAccess?.organizationId;
	const projectWorkspaceKey = JSON.stringify([
		projectCacheScope, flowModuleKey, canAccessSbStommeOwner,
	]);
	const t = getDashboardMessages(organizationLanguage);
	const canAccessAiEvals = hasAiEvalAccess(userId) && isAiEvalUiEnabled();
	const requestHeaders = await headers();
	const canAccessFlowConfigs = canAccessFlowConfigAdmin(
		userId,
		requestHeaders.get("x-forwarded-host") ?? requestHeaders.get("host"),
	);
	const allHeaderProjects = dashboardData.sites;
	const sbStommeProjectIds = sbStommeOrganizationId
		? allHeaderProjects.filter((project) => project.organizationId === sbStommeOrganizationId).map(({ id }) => id)
		: undefined;
	const limeniProjectIds = allHeaderProjects
		.filter((project) => project.organizationId === LIMENI_ORGANIZATION_ID && !sbStommeProjectIds?.includes(project.id))
		.map(({ id }) => id);
	const sbStommeSuiteEnabled =
		!isSuperUser && organizationId === SB_STOMME_ORGANIZATION_ID;
	const brandingName =
		isSuperUser || sbStommeSuiteEnabled ? undefined : account?.organization?.name;
	const fimaCollaborationEnabled = !isSuperUser && flowModuleKey !== FLOW_MODULE_KEYS.SBSTOMME_CONSTRUCTION && allHeaderProjects.some((project) => project.id !== DEMO_SITE_ID && isFimaDiary(project.siteDiaryRecordsMap));
	const oceltSuiteEnabled = isOceltOrganization(brandingName);
	const fimaSuiteEnabled =
		fimaCollaborationEnabled && !oceltSuiteEnabled && !sbStommeSuiteEnabled;
	const limeniSuiteEnabled =
		!isSuperUser &&
		!fimaCollaborationEnabled &&
		organizationId === LIMENI_ORGANIZATION_ID;
	const prodevSuiteEnabled =
		!isSuperUser &&
		!fimaCollaborationEnabled &&
		!limeniSuiteEnabled &&
		isProdevOrganization(brandingName);
	const bbbuveSuiteEnabled =
		!isSuperUser &&
		!fimaCollaborationEnabled &&
		!limeniSuiteEnabled &&
		!prodevSuiteEnabled &&
		isBbbuveOrganization(brandingName);
	const suiteClassName = oceltSuiteEnabled
		? "ocelt-suite"
		: fimaSuiteEnabled
			? "fima-suite"
			: limeniSuiteEnabled
				? "limeni-suite"
				: prodevSuiteEnabled
					? "prodev-suite"
					: bbbuveSuiteEnabled
						? "bbbuve-suite"
						: sbStommeSuiteEnabled
							? "sb-stomme-suite"
							: "";
	const suiteLabel = oceltSuiteEnabled
		? "WorksRecorded — Ocelt business suite"
		: limeniSuiteEnabled
			? "WorksRecorded — Līmenī business suite"
			: prodevSuiteEnabled
				? "WorksRecorded — ProDev business suite"
				: bbbuveSuiteEnabled
					? "WorksRecorded — BB BŪVE business suite"
					: sbStommeSuiteEnabled
						? "WorksRecorded — SB STOMME business suite"
						: undefined;
	let headerProjects = allHeaderProjects.map(({ siteDiaryRecordsMap, bisCaseId, ...project }) => {
		const fima = !sbStommeProjectIds?.includes(project.id) && isFimaDiary(siteDiaryRecordsMap);
		return {
			...project,
			fimaActsEnabled: Boolean(bisCaseId && fima),
			...(fima && flowModuleKey === FLOW_MODULE_KEYS.DEFAULT_CONSTRUCTION
				? { fimaForma2Enabled: true }
				: {}),
		};
	});
	if (
		flowModuleKey === FLOW_MODULE_KEYS.TGEM_INVOICE_APPROVAL &&
		organizationId
	) {
		const access = await loadTgemAccessScope(prisma, {
			userId,
			organizationId,
		});
		headerProjects = access ? visibleTgemSites(access, headerProjects) : [];
	}

	const fimaActProjectIds = headerProjects.filter(project => project.fimaActsEnabled).map(project => project.id);
	const fimaForma2ProjectIds = headerProjects
		.filter((project) => project.fimaForma2Enabled)
		.map((project) => project.id);
	const fimaActCacheScope = JSON.stringify([
		projectCacheScope,
		allHeaderProjects.filter(project => fimaActProjectIds.includes(project.id) || fimaForma2ProjectIds.includes(project.id)).map(project => [project.id, project.bisCaseId]),
	]);

	return (
		<ProjectProvider userId={userId}>
			<ProjectLoadingProgressProvider
				key={projectCacheScope}
				enabled={flowModuleKey === FLOW_MODULE_KEYS.DEFAULT_CONSTRUCTION}
				cacheScope={projectCacheScope}
				fimaActPreloadSites={fimaActProjectIds}
				fimaForma2PreloadSites={fimaForma2ProjectIds}
				visualPreloadSites={limeniProjectIds}
			>
			<ZtcNavigationProvider enabled={flowModuleKey === FLOW_MODULE_KEYS.ZTC_PRODUCTION} userId={userId} organizationId={organizationId} projects={allHeaderProjects.map(({ id, name, description, imageUrl }) => ({ id, name, description, imageUrl }))} language={organizationLanguage}>
			<FimaWarehouseProvider key={`${userId}-${organizationId ?? ""}`}>
				<FimaSuiteTheme enabled={fimaSuiteEnabled} />
				{sbStommeSuiteEnabled ? <SbStommeSuiteTheme /> : null}
				<ProdevSuiteTheme enabled={prodevSuiteEnabled} />
				<LimeniSuiteTheme enabled={limeniSuiteEnabled} />
				<BbbuveSuiteTheme enabled={bbbuveSuiteEnabled} />
				<OceltSuiteTheme enabled={oceltSuiteEnabled} />
				{fimaCollaborationEnabled ? (
					<FimaProjectWarehousePreload
						siteIds={allHeaderProjects.filter(project => project.bisCaseId && isFimaDiary(project.siteDiaryRecordsMap)).map(project => project.id)}
					/>
				) : null}
			<FimaProjectProvider key={fimaActCacheScope} siteIds={fimaActProjectIds} forma2SiteIds={fimaForma2ProjectIds} cacheScope={projectCacheScope} projectCases={Object.fromEntries(allHeaderProjects.map(project => [project.id, project.bisCaseId]))}>
			<DiarySaveProvider key={userId} userId={userId} projects={headerProjects} language={organizationLanguage}>
			<DashboardSettingsProvider
				key={JSON.stringify([userId, accountOrganizationId, organizationLanguage, flowModuleKey, canAccessFlowConfigs])}
				canAccessFlowConfigs={canAccessFlowConfigs}
				organizationLanguage={organizationLanguage}
			>
			<ProjectWorkspaceProvider
				key={projectWorkspaceKey}
				userId={userId}
				organizationId={organizationId}
				sbStommeProjectIds={sbStommeProjectIds}
			>
			{organizationId === LIMENI_ORGANIZATION_ID && flowModuleKey === FLOW_MODULE_KEYS.DEFAULT_CONSTRUCTION && (
				<>
				<RegisterWorkspaceRoot href="/dashboard/grafiks">
					<CachedLimeniGantt key={projectWorkspaceKey} scope={`${userId}:${organizationId}`} />
				</RegisterWorkspaceRoot>
				<RegisterWorkspaceRoot href="/dashboard/project-comparison">
					<CachedLimeniProjectComparison key={projectWorkspaceKey} scope={`${userId}:${organizationId}`} />
				</RegisterWorkspaceRoot>
				</>
			)}
			{(isSuperUser || flowModuleKey === FLOW_MODULE_KEYS.DEFAULT_CONSTRUCTION) && (
				<WorkspaceCatalogRefresh
					scope={projectCacheScope}
					revision={workspaceCatalogRevision(
						allHeaderProjects,
						isSuperUser ? "en" : organizationLanguage,
					)}
				/>
			)}
			<section className={`${suiteClassName} min-h-screen w-full flex flex-col`}>
				{/* CSS-only modal (hash :target) */}
				<style>{`
          #contact-modal {
            opacity: 0;
            pointer-events: none;
            transform: translateY(6px);
            transition: opacity 160ms ease, transform 160ms ease;
          }
          #contact-modal:target {
            opacity: 1;
            pointer-events: auto;
            transform: translateY(0);
          }
        `}</style>

				<DashboardFrame
					limeni={limeniSuiteEnabled && flowModuleKey === FLOW_MODULE_KEYS.DEFAULT_CONSTRUCTION ? {
						projectIds: limeniProjectIds,
						availableProjects: headerProjects.filter(({ id }) => limeniProjectIds.includes(id)),
						organizationLanguage,
						canAccessAiEvals,
						canAccessFlowConfigAdmin: canAccessFlowConfigs,
						canAccessSbStommeOwner: false,
					} : undefined}
					sbStomme={sbStommeSuiteEnabled && sbStommeProjectIds?.length ? {
						projectIds: sbStommeProjectIds,
						availableProjects: headerProjects,
						organizationLanguage,
						canAccessAiEvals,
						canAccessFlowConfigAdmin: canAccessFlowConfigs,
						canAccessSbStommeOwner,
					} : undefined}
					primary={
						<div className="flex min-w-0 flex-1 items-center gap-3">
							<div className="lg:hidden">
								<MobileMenu
									organizationId={organizationId}
									organizationLanguage={organizationLanguage}
									canAccessAiEvals={canAccessAiEvals}
									canAccessFlowConfigAdmin={canAccessFlowConfigs}
									canAccessSbStommeOwner={canAccessSbStommeOwner}
									flowModuleKey={flowModuleKey}
									availableProjects={headerProjects}
									fimaCollaborationEnabled={fimaCollaborationEnabled}
								/>
							</div>

							<Link
								href="/"
								aria-label={suiteLabel}
								className="flex items-center gap-2 font-semibold shrink-0"
							>
								{oceltSuiteEnabled ? (
									<OceltSuiteLogo />
								) : limeniSuiteEnabled ? (
									<LimeniSuiteLogo />
								) : prodevSuiteEnabled ? (
									<ProdevSuiteLogo />
								) : bbbuveSuiteEnabled ? (
									<BbbuveSuiteLogo />
								) : sbStommeSuiteEnabled ? (
									<SbStommeSuiteLogo />
								) : (
									<FimaSuiteLogo enabled={fimaCollaborationEnabled} />
								)}
							</Link>

							<nav className="ml-2 hidden min-w-0 flex-1 items-center lg:flex">
								<DashboardItems
									userEmail={email}
									organizationId={organizationId}
									organizationLanguage={organizationLanguage}
									canAccessAiEvals={canAccessAiEvals}
									canAccessFlowConfigAdmin={canAccessFlowConfigs}
									flowModuleKey={flowModuleKey}
								/>
							</nav>
						</div>
					}
					controls={
						<div className="flex items-center gap-x-2 lg:gap-x-3 shrink-0">
							<div className="hidden md:block max-w-[220px] truncate rounded-full border bg-muted/40 px-3 py-1 text-xs text-muted-foreground">
								{email}
							</div>
							<LanguageFlagSwitcher currentLanguage={organizationLanguage} />
							<ThemeToggle />

							<DropdownMenu>
								<DropdownMenuTrigger asChild>
									<Button
										variant="secondary"
										size="icon"
										className="rounded-full size-8 lg:size-10"
									>
										<CircleUser className="h-4 w-4 lg:h-5 lg:w-5" />
									</Button>
								</DropdownMenuTrigger>
								<DropdownMenuContent align="end">
									<DropdownMenuItem asChild>
										<LogoutLink>{t.logOut}</LogoutLink>
									</DropdownMenuItem>
								</DropdownMenuContent>
							</DropdownMenu>

							<DropdownMenu>
								<DropdownMenuTrigger asChild>
									<Button
										variant="secondary"
										size="icon"
										className="rounded-full size-8 lg:size-10"
									>
										<BadgeQuestionMark className="h-4 w-4 lg:h-5 lg:w-5" />
									</Button>
								</DropdownMenuTrigger>

								<DropdownMenuContent align="end">
									<DropdownMenuItem asChild>
										<form action={clearUserTourAction}>
											<button type="submit" className="w-full text-left">
												Repeat Tutorial
											</button>
										</form>
									</DropdownMenuItem>

									<DropdownMenuItem asChild>
										<a href="#contact-modal" className="w-full text-left">
											Contact us
										</a>
									</DropdownMenuItem>
								</DropdownMenuContent>
							</DropdownMenu>
						</div>
					}
					projectNavigation={
						<DashboardProjectNavigation
							availableProjects={headerProjects}
							searchProjects={limeniSuiteEnabled}
							fimaCollaborationEnabled={fimaCollaborationEnabled}
							organizationLanguage={organizationLanguage}
							canAccessAiEvals={canAccessAiEvals}
							canAccessFlowConfigAdmin={canAccessFlowConfigs}
							canAccessSbStommeOwner={canAccessSbStommeOwner}
							flowModuleKey={flowModuleKey}
							constructionBootstrapClickOnly={
								flowModuleKey === FLOW_MODULE_KEYS.DEFAULT_CONSTRUCTION &&
								!limeniSuiteEnabled
							}
						/>
					}
				>

				{/* Contact modal */}
				<div
					id="contact-modal"
					className="fixed inset-0 z-[999] flex items-center justify-center bg-black/50 p-4"
					aria-label="Contact us dialog"
					role="dialog"
					aria-modal="true"
				>
					<div className="w-full max-w-md max-h-[85vh] overflow-y-auto rounded-xl border bg-background shadow-lg">
						<div className="flex items-center justify-between border-b px-4 py-3">
							<div className="font-semibold">Contact us</div>
							<a
								href="#"
								aria-label="Close"
								className="inline-flex items-center justify-center rounded-md p-2 hover:bg-muted"
							>
								<X className="h-4 w-4" />
							</a>
						</div>

						<div className="space-y-3 px-4 py-4 sm:px-5">
							<div className="text-sm leading-relaxed text-muted-foreground">
								Contact us any time if you have any questions or problems.
							</div>
							<div className="space-y-2">
								<div className="text-sm">
									<div className="text-muted-foreground">Email</div>
									<a
										className="block max-w-full break-all text-sm font-medium underline underline-offset-4 sm:break-words"
										href="mailto:vjaceslavs.gromatovics@buvconsult.com"
									>
										vjaceslavs.gromatovics@buvconsult.com
									</a>
								</div>

								<div className="text-sm">
									<div className="text-muted-foreground">Phone</div>
									<a
										className="font-medium underline underline-offset-4"
										href="tel:+37124885690"
									>
										+37124885690
									</a>
								</div>
							</div>

							<div className="flex flex-col-reverse gap-2 pt-2 sm:flex-row sm:justify-end">
								<a href="#" className="inline-flex">
									<Button variant="secondary" className="w-full sm:w-auto">
										Close
									</Button>
								</a>
								<a
									href="mailto:vjaceslavs.gromatovics@buvconsult.com"
									className="inline-flex"
								>
									<Button className="w-full sm:w-auto">Email us</Button>
								</a>
							</div>
						</div>
					</div>
				</div>

				{/* Main content */}
				<main className="flex flex-1 flex-col gap-4 p-4 lg:gap-6 lg:p-6">
					<SbStommeProjectCacheProvider
						key={JSON.stringify([
							userId,
							organizationId,
							accountOrganizationId,
							canAccessSbStommeOwner,
						])}
					>
						<ZtcNavigationViewport>
							<ProjectWorkspaceViewport>
								<DashboardSettingsContent>{children}</DashboardSettingsContent>
							</ProjectWorkspaceViewport>
						</ZtcNavigationViewport>
					</SbStommeProjectCacheProvider>
				</main>
				</DashboardFrame>
			</section>
			</ProjectWorkspaceProvider>
			</DashboardSettingsProvider>
			</DiarySaveProvider>
			</FimaProjectProvider>
			</FimaWarehouseProvider>
			</ZtcNavigationProvider>
		</ProjectLoadingProgressProvider>
		</ProjectProvider>
	);
}

function DashboardFrame({ limeni, sbStomme, primary, controls, projectNavigation, children }: {
	limeni?: ProjectSidebarOptions;
	sbStomme?: SbStommeFrameOptions;
	primary: ReactNode;
	controls: ReactNode;
	projectNavigation: ReactNode;
	children: ReactNode;
}) {
	const header = (
		<header data-dashboard-header className="sticky top-0 z-40 flex flex-col border-b bg-background/85 backdrop-blur supports-[backdrop-filter]:bg-background/70">
			<div className="flex h-14 w-full items-center justify-between gap-3 px-4 lg:px-8">
				{primary}
				{controls}
			</div>
			{projectNavigation}
		</header>
	);
	if (limeni) return (
		<ProjectSidebarFrame suite="limeni" options={limeni} defaultHeader={header} controls={controls}>
			{children}
		</ProjectSidebarFrame>
	);
	if (!sbStomme) return <>{header}{children}</>;
	return (
		<SbStommeProjectFrame options={sbStomme} defaultHeader={header} controls={controls}>
			{children}
		</SbStommeProjectFrame>
	);
}
