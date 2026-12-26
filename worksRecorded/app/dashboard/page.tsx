// C:\Users\user\MainProjects\Buvconsult-deploy\buvconsult\app\dashboard\page.tsx

import { FolderKanban, PlusCircle } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { redirect } from "next/navigation";
import {
	BuvconsultProjectAmount,
	BuvconsultStageBadge,
	buvconsultProjectStage,
} from "@/components/dashboard/BuvconsultStageBadge";
import { EmptyState } from "@/components/dashboard/EmptyState";
import { getJoyRideSteps } from "@/components/joyride/JoyRideSteps";
import TourRunner from "@/components/joyride/TourRunner";
import { RegisterWorkspaceRoot } from "@/components/projects/ProjectRegistration";
import OpenProjectButton from "@/components/providers/ButtonClient";
import { Button } from "@/components/ui/button";
import {
	Card,
	CardDescription,
	CardFooter,
	CardHeader,
	CardTitle,
} from "@/components/ui/card";
import { LIMENI_ORGANIZATION_ID } from "@/flows/default-construction/lib/diary-photos";
import { DEMO_PROJECT_NAME, DEMO_SITE_ID } from "@/flows/demo/constants";
import {
	loadDashboardFlowModuleKey,
	loadDashboardRequestData,
} from "@/lib/dashboard/dashboard-request-data";
import { getDashboardMessages } from "@/lib/dashboard-i18n";
import { isFimaDiary } from "@/lib/fima/diary-collaboration";
import { getFlowModuleUi } from "@/lib/flows/registry";
import { FLOW_MODULE_KEYS } from "@/lib/flows/types";
import { requireUser } from "@/lib/utils/requireUser";
import DefaultImage from "@/public/default.png";

export default async function DashboardIndexPage({
	searchParams,
}: {
	searchParams: Promise<{ view?: string | string[] }>;
}) {
	const user = await requireUser();
	const query = await searchParams;
	if (query.view === "projects") redirect("/dashboard");

	const dashboardData = await loadDashboardRequestData(user.id);
	const dbUser = dashboardData.account;
	const tour = (
		dbUser?.userTour && typeof dbUser.userTour === "object"
			? dbUser.userTour
			: {}
	) as Record<string, unknown>;
	if (!dbUser?.phone) redirect("/dashboard/welcome");
	if (!tour.onboardingLanguageSelected) redirect("/dashboard/welcome/language");

	const isSuperUser = dashboardData.isSuperUser;
	const selectedOrganizationId = dbUser?.organizationId ?? null;
	const selectedFlow = selectedOrganizationId
		? isSuperUser
			? await loadDashboardFlowModuleKey(selectedOrganizationId, false)
			: dashboardData.flowModuleKey
		: null;
	if (selectedFlow === FLOW_MODULE_KEYS.FIMA) redirect("/dashboard/fima");
	const org = dashboardData.organizationId;
	const organizationLanguage = isSuperUser
		? "en"
		: (dbUser?.organization?.orgLanguage ?? "en");
	const t = getDashboardMessages(organizationLanguage);

	const sites = dashboardData.sites;
	const flowModuleKey = isSuperUser
		? await loadDashboardFlowModuleKey(org, false)
		: (dashboardData.flowModuleKey ?? FLOW_MODULE_KEYS.DEFAULT_CONSTRUCTION);
	const flowUi = getFlowModuleUi(flowModuleKey);
	const hideCreateProject = Boolean(flowUi.hideCreateProject);
	const showAllProjects =
		flowModuleKey === FLOW_MODULE_KEYS.DEFAULT_CONSTRUCTION &&
		Boolean(org) &&
		sites.length > 0;
	const showAllInvoices =
		flowModuleKey === FLOW_MODULE_KEYS.TGEM_INVOICE_APPROVAL &&
		Boolean(org) &&
		sites.length > 0;
	const allProjectsTitle = showAllInvoices
		? organizationLanguage === "lv"
			? "Visi rēķini"
			: "All invoices"
		: organizationLanguage === "lv"
			? "Visi projekti"
			: "All projects";
	const allProjectsDescription = showAllInvoices
		? organizationLanguage === "lv"
			? "Visu projektu rēķini un apstiprināšanas statuss vienā skatā."
			: "Invoices and approval status from every project in one view."
		: organizationLanguage === "lv"
			? "Visu projektu darbu ieraksti vienā hronoloģiskā skatā."
			: "Work records from every project in one chronological view.";
	const tourSteps =
		sites.length > 0
			? getJoyRideSteps(organizationLanguage).steps_dashboard_sites_open_project
			: hideCreateProject
				? []
				: getJoyRideSteps(organizationLanguage)
						.steps_dashboard_create_project_cta;
	const tourStepName =
		sites.length > 0
			? "steps_dashboard_sites_open_project"
			: "steps_dashboard_create_project_cta";

	return (
		<RegisterWorkspaceRoot
			href="/dashboard"
			enabled={
				flowModuleKey === FLOW_MODULE_KEYS.DEFAULT_CONSTRUCTION &&
				Object.keys(query).length === 0
			}
		>
			{tourSteps.length ? (
				<TourRunner steps={tourSteps} stepName={tourStepName} />
			) : null}

			{!hideCreateProject ? (
				<div className="flex w-full justify-end">
					<Button asChild>
						<Link href={"/dashboard/sites/new"} data-tour="create-project">
							<PlusCircle className="mr-2 size-4" /> {t.createProject}
						</Link>
					</Button>
				</div>
			) : null}

			<div data-performance-ready="projects-list">
				<h1 className="text-2xl font-semibold mb-5">{t.yourSites}</h1>

				{sites.length > 0 ? (
					<div className="grid grid-cols-1 gap-4 sm:grid-cols-2 md:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5 auto-rows-fr">
						{showAllProjects || showAllInvoices ? (
							<Card className="pt-0 flex flex-col h-full min-h-[380px] border-primary/30">
								<div className="flex h-[200px] w-full items-center justify-center rounded-t-lg bg-gradient-to-br from-primary/20 via-primary/10 to-muted">
									<FolderKanban
										className="size-20 text-primary"
										aria-hidden="true"
									/>
								</div>
								<CardHeader>
									<CardTitle className="truncate">{allProjectsTitle}</CardTitle>
									<CardDescription className="line-clamp-3">
										{allProjectsDescription}
									</CardDescription>
								</CardHeader>

								<CardFooter>
									<OpenProjectButton
										href={
											showAllInvoices
												? "/dashboard/invoices"
												: "/dashboard/all-projects"
										}
										label={t.openProject}
										loadingLabel={t.openingProject}
									/>
								</CardFooter>
							</Card>
						) : null}
						{sites.map((item) => {
							const stage = buvconsultProjectStage(
								selectedOrganizationId,
								item,
							);
							const name =
								stage && item.id === DEMO_SITE_ID
									? DEMO_PROJECT_NAME
									: item.name;
							return (
								<Card
									key={item.id}
									className={
										stage
											? "relative pt-0 flex flex-col h-full min-h-[380px]"
											: "pt-0 flex flex-col h-full min-h-[380px]"
									}
								>
									<Image
										src={item.imageUrl ?? DefaultImage}
										alt={name}
										className="rounded-t-lg object-cover w-full h-[200px]"
										width={400}
										height={200}
									/>
									{stage && <BuvconsultStageBadge stage={stage} />}
									<CardHeader>
										<CardTitle className="truncate">{name}</CardTitle>
										{stage && (
											<BuvconsultProjectAmount cents={stage.amountCents} />
										)}
										<CardDescription className="line-clamp-3">
											{item.description}
										</CardDescription>
									</CardHeader>

									<CardFooter data-tour="dashboard/page">
										<OpenProjectButton
											projectId={item.id}
											projectName={name}
											prefetchConstructionBootstrap={
												flowModuleKey === FLOW_MODULE_KEYS.DEFAULT_CONSTRUCTION
											}
											constructionBootstrapClickOnly={
												flowModuleKey ===
													FLOW_MODULE_KEYS.DEFAULT_CONSTRUCTION &&
												item.organizationId !== LIMENI_ORGANIZATION_ID &&
												!(
													item.bisCaseId &&
													isFimaDiary(item.siteDiaryRecordsMap)
												)
											}
											href={
												showAllInvoices
													? `/dashboard/invoices?project=${encodeURIComponent(item.id)}`
													: undefined
											}
											label={t.openProject}
											loadingLabel={t.openingProject}
										/>
									</CardFooter>
								</Card>
							);
						})}
					</div>
				) : hideCreateProject ? (
					<div className="flex flex-col items-center justify-center rounded-md border border-dashed p-8 text-center animate-in fade-in-50">
						<h2 className="mt-2 text-xl font-semibold">{t.emptyTitle}</h2>
						<p className="mt-2 max-w-sm text-center text-sm leading-tight text-muted-foreground">
							{t.emptyDescription}
						</p>
					</div>
				) : (
					<EmptyState
						title={t.emptyTitle}
						description={t.emptyDescription}
						href="/dashboard/sites/new"
						buttonText={t.createProject}
					/>
				)}
			</div>
		</RegisterWorkspaceRoot>
	);
}
