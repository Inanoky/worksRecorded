import type { LucideIcon } from "lucide-react";
import {
	ChartNoAxesCombined,
	ClipboardCheck,
	ClipboardList,
	Clock8,
	FileCheck2,
	FileSpreadsheet,
	HardHat,
	Layers,
	ListChecks,
	Package,
	ReceiptText,
	SlidersHorizontal,
	Wrench,
} from "lucide-react";
import { LIMENI_ORGANIZATION_ID } from "@/flows/default-construction/lib/diary-photos";
import {
	getNavigationMessages,
	normalizeOrganizationLanguage,
} from "@/lib/dashboard-i18n";
import { FLOW_MODULE_KEYS, type FlowModuleKey } from "@/lib/flows/types";

export type GlobalNavLink = {
	name: string;
	href: string;
	icon: LucideIcon;
};

export type TgemWorkspaceNavLink = GlobalNavLink & {
	view: "register" | "approval" | "settings";
};

export type TgemProjectNavigationLabels = {
	projects: string;
	allProjects: string;
	unassigned: string;
	manageProjects: string;
	switchProject: string;
};

export type ProjectNavLink = {
	name: string;
	description: string;
	href: string;
	path: string;
	icon: LucideIcon;
	priority: "primary" | "utility";
	dataTour?: string;
};

export function getNavLinks(
	language?: string | null,
	options?: {
		canAccessAiEvals?: boolean;
		canAccessFlowConfigAdmin?: boolean;
		flowModuleKey?: FlowModuleKey | null;
		organizationId?: string | null;
	},
): GlobalNavLink[] {
	const t = getNavigationMessages(normalizeOrganizationLanguage(language));
	const isTgem =
		options?.flowModuleKey === FLOW_MODULE_KEYS.TGEM_INVOICE_APPROVAL;
	const isLimeniConstruction =
		options?.flowModuleKey === FLOW_MODULE_KEYS.DEFAULT_CONSTRUCTION &&
		options.organizationId === LIMENI_ORGANIZATION_ID;

	const links: GlobalNavLink[] = [
		...(isTgem
			? []
			: [{ name: t.projects, href: "/dashboard", icon: HardHat }]),
		...(options?.flowModuleKey === FLOW_MODULE_KEYS.ZTC_PRODUCTION ||
		isLimeniConstruction
			? [
					{
						name: "Projektu salīdzinājums",
						href: "/dashboard/project-comparison",
						icon: ChartNoAxesCombined,
					},
				]
			: []),
		...(isLimeniConstruction
			? [
					{
						name:
							normalizeOrganizationLanguage(language) === "lv"
								? "Materiālu patēriņš"
								: "Material consumption",
						href: "/dashboard/material-consumption",
						icon: Package,
					},
				]
			: []),
		{ name: t.organizationSettings, href: "/dashboard/settings", icon: Wrench },
	];

	if (options?.canAccessAiEvals) {
		links.push({
			name: "AI Evals",
			href: "/dev/ai-evals",
			icon: ChartNoAxesCombined,
		});
	}

	if (options?.canAccessFlowConfigAdmin) {
		links.push({
			name: "Flow configs",
			href: "/dashboard/admin/flow-configs",
			icon: SlidersHorizontal,
		});
	}

	return links;
}

export function getTgemWorkspaceNavLinks(
	language?: string | null,
): TgemWorkspaceNavLink[] {
	const languageKey = getTgemLanguageKey(language);
	const labels =
		languageKey === "lv"
			? {
					allInvoices: "Visi rēķini",
					approvalFlow: "Apstiprināšana",
					projectSettings: "Projekta iestatījumi",
				}
			: languageKey === "ru"
				? {
						allInvoices: "Все счета",
						approvalFlow: "Маршрут согласования",
						projectSettings: "Настройки проекта",
					}
				: {
						allInvoices: "All invoices",
						approvalFlow: "Approval flow",
						projectSettings: "Project settings",
					};

	return [
		{
			name: labels.allInvoices,
			href: "/dashboard/invoices",
			icon: ReceiptText,
			view: "register",
		},
		{
			name: labels.approvalFlow,
			href: "/dashboard/invoices?view=approval",
			icon: ListChecks,
			view: "approval",
		},
		{
			name: labels.projectSettings,
			href: "/dashboard/invoices/settings",
			icon: Wrench,
			view: "settings",
		},
	];
}

export function getTgemProjectNavigationLabels(
	language?: string | null,
): TgemProjectNavigationLabels {
	const languageKey = getTgemLanguageKey(language);
	if (languageKey === "lv") {
		return {
			projects: "Projekti",
			allProjects: "Visi projekti",
			unassigned: "Bez projekta",
			manageProjects: "Pārvaldīt projektus",
			switchProject: "Izvēlēties projektu",
		};
	}
	if (languageKey === "ru") {
		return {
			projects: "Проекты",
			allProjects: "Все проекты",
			unassigned: "Без проекта",
			manageProjects: "Управление проектами",
			switchProject: "Выбрать проект",
		};
	}
	return {
		projects: "Projects",
		allProjects: "All projects",
		unassigned: "Unassigned",
		manageProjects: "Manage projects",
		switchProject: "Select project",
	};
}

function getTgemLanguageKey(language?: string | null) {
	const normalizedLanguage = String(language ?? "").toLowerCase();
	if (normalizedLanguage.startsWith("lv")) return "lv";
	if (normalizedLanguage.startsWith("ru")) return "ru";
	return "en";
}

export function getProjectNavLinks(
	language?: string | null,
	options?: {
		showAnalytics?: boolean;
		showVisual?: boolean;
		showFimaActs?: boolean;
		showSbStommeOwner?: boolean;
		showSbStommeDeviations?: boolean;
		showSbStommeReports?: boolean;
	},
): ProjectNavLink[] {
	const organizationLanguage = normalizeOrganizationLanguage(language);
	const t = getNavigationMessages(organizationLanguage);
	const descriptions = getProjectNavigationDescriptions(organizationLanguage);

	const links: ProjectNavLink[] = [
		{
			name: t.siteDiary,
			description: descriptions.siteDiary,
			href: "/dashboard/dashboard",
			path: "dashboard",
			icon: ReceiptText,
			priority: "primary",
			dataTour: "nav-site-diary",
		},
		...(options?.showFimaActs
			? [
					{
						name: organizationLanguage === "lv" ? "Akti" : "Acts",
						description:
							organizationLanguage === "lv"
								? "BIS akti, izmantotie paraugi un ikdienas ieraksti."
								: "BIS Acts, reference Acts and daily work records.",
						href: "/dashboard/acts",
						path: "acts",
						icon: FileCheck2,
						priority: "primary" as const,
					},
				]
			: []),
		...(options?.showVisual
			? [
					{
						name: "Izpildshēmas",
						description: "Apskatiet paveiktos darbus projekta rasējumos.",
						href: "/dashboard/izpildshemas",
						path: "izpildshemas",
						icon: Layers,
						priority: "primary" as const,
					},
				]
			: []),
		...(options?.showVisual
			? [
					{
						name: "Izmaksu dinamika",
						description:
							"Projekta izmaksu un izmērītās darbu izpildes analītika.",
						href: "/dashboard/spending",
						path: "spending",
						icon: ChartNoAxesCombined,
						priority: "primary" as const,
					},
				]
			: []),
		...(options?.showAnalytics
			? [
					{
						name: t.analytics,
						description: descriptions.analytics,
						href: "/dashboard/analytics",
						path: "analytics",
						icon: ChartNoAxesCombined,
						priority: "primary" as const,
					},
				]
			: []),
		...(options?.showSbStommeOwner
			? [
					{
						name: "Kopsavilkums",
						description:
							"Darbu izpilde un apstiprinājumi visos organizācijas projektos.",
						href: "/dashboard/owner",
						path: "owner",
						icon: ChartNoAxesCombined,
						priority: "primary" as const,
					},
				]
			: []),
		...(options?.showSbStommeReports
			? [
					{
						name: "Atskaites",
						description:
							"Darba laika, izpildes un efektivitātes Excel atskaites.",
						href: "/dashboard/reports",
						path: "reports",
						icon: FileSpreadsheet,
						priority: "primary" as const,
					},
				]
			: []),
		...(options?.showSbStommeDeviations
			? [
					{
						name: "Novirzes",
						description: "Projekta noviržu ziņojumi un to statuss.",
						href: "/dashboard/deviations",
						path: "deviations",
						icon: ClipboardList,
						priority: "primary" as const,
					},
					{
						name: "Pieņemšanas kontrole",
						description: "Piegāžu un paveikto darbu pieņemšanas pārbaudes.",
						href: "/dashboard/inspections",
						path: "inspections",
						icon: ClipboardCheck,
						priority: "primary" as const,
					},
				]
			: []),
		{
			name: t.timesheets,
			description: descriptions.timesheets,
			href: "/dashboard/timesheets",
			path: "timesheets",
			icon: Clock8,
			priority: "primary",
		},
		{
			name: t.warehouse,
			description: descriptions.warehouse,
			href: "/dashboard/BIS",
			path: "BIS",
			icon: Package,
			priority: "primary",
		},
		{
			name:
				organizationLanguage === "lv"
					? "Projekta iestatījumi"
					: "Project settings",
			description: descriptions.settings,
			href: "/dashboard/settings",
			path: "settings",
			icon: Wrench,
			priority: "utility",
		},
	];

	return links;
}

function getProjectNavigationDescriptions(language: "en" | "lv") {
	return language === "lv"
		? {
				siteDiary:
					"Pārskatiet, pievienojiet un pārvaldiet šī projekta ikdienas būvdarbu ierakstus.",
				analytics:
					"Sagatavojiet un pārskatiet Forma 2 apjomus un projekta progresa kopsavilkumus.",
				timesheets:
					"Sekojiet darbinieku stundām, apmeklējumam un darba laika ierakstiem.",
				warehouse:
					"Pārvaldiet projekta materiālus, noliktavas kustību un BIS materiālu ierakstus.",
				settings:
					"Konfigurējiet šo projektu, integrācijas un projekta iestatījumus.",
			}
		: {
				siteDiary:
					"Review, add, and manage daily construction journal records for this project.",
				analytics:
					"Prepare and review Forma 2 production quantities and project progress summaries.",
				timesheets:
					"Track worker hours, attendance, and time records for this project.",
				warehouse:
					"Manage project materials, warehouse movements, and BIS-related material records.",
				settings:
					"Configure this project, integrations, and project-specific preferences.",
			};
}
