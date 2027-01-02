"use client";

import dynamic from "next/dynamic";
import type { ComponentType } from "react";
import { ProjectOpeningOverlay } from "@/components/providers/ProjectOpeningOverlay";
import type { FimaProjectDiary } from "@/lib/fima/project-diary";
import { FLOW_MODULE_KEYS, type FlowModuleKey } from "@/lib/flows/types";

export type FlowDashboardProps = {
	initialFimaDiary?: FimaProjectDiary | null;
	siteId: string;
	bisEnabled: boolean;
	organizationLanguage?: string | null;
};

export type FlowSiteDiaryProps = {
	siteId: string;
	batchEditing?: boolean;
};

export type FlowFrontendModule = {
	Dashboard: ComponentType<FlowDashboardProps>;
	SiteDiary: ComponentType<FlowSiteDiaryProps>;
};

const flowLoading = () => <ProjectOpeningOverlay label="Ielādē projektu…" />;

const diaryLoading = () => (
	<ProjectOpeningOverlay label="Ielādē būvdarbu žurnālu…" />
);

const DefaultConstructionDashboardFlow = dynamic<FlowDashboardProps>(
	() =>
		import("@/flows/default-construction/frontend/DefaultProductionFlow").then(
			(module) => module.DefaultProductionFlow,
		),
	{ loading: diaryLoading },
);
const DefaultConstructionSiteDiaryFlow = dynamic<FlowSiteDiaryProps>(
	() =>
		import("@/flows/default-construction/frontend/DefaultSiteDiaryFlow").then(
			(module) => module.DefaultSiteDiaryFlow,
		),
	{ loading: diaryLoading },
);
const DefaultProductionFlow = dynamic<FlowDashboardProps>(
	() =>
		import("@/flows/default-production/frontend/DefaultProductionFlow").then(
			(module) => module.DefaultProductionFlow,
		),
	{ loading: diaryLoading },
);
const DefaultSiteDiaryFlow = dynamic<FlowSiteDiaryProps>(
	() =>
		import("@/flows/default-production/frontend/DefaultSiteDiaryFlow").then(
			(module) => module.DefaultSiteDiaryFlow,
		),
	{ loading: diaryLoading },
);
const ZtcProductionFlow = dynamic<FlowDashboardProps>(
	() =>
		import("@/flows/ztc-production/frontend/ZtcProductionFlow").then(
			(module) => module.ZtcProductionFlow,
		),
	{ loading: diaryLoading },
);
const ZtcSiteDiaryFlow = dynamic<FlowSiteDiaryProps>(
	() =>
		import("@/flows/ztc-production/frontend/ZtcSiteDiaryFlow").then(
			(module) => module.ZtcSiteDiaryFlow,
		),
	{ loading: diaryLoading },
);
const TgemInvoiceApprovalDashboard = dynamic<FlowDashboardProps>(
	() =>
		import("@/flows/tgem-invoice-approval/frontend").then(
			(module) => module.TgemInvoiceApprovalDashboard,
		),
	{ loading: flowLoading },
);
const TgemInvoiceApprovalSiteDiary = dynamic<FlowSiteDiaryProps>(
	() =>
		import("@/flows/tgem-invoice-approval/frontend").then(
			(module) => module.TgemFlowPlaceholder,
		),
	{ loading: flowLoading },
);
const SprinklerAttendanceDashboard = dynamic<FlowDashboardProps>(
	() =>
		import("@/flows/sprinkler-attendance/frontend").then(
			(module) => module.SprinklerAttendanceDashboard,
		),
	{ loading: flowLoading },
);

const SbStommeDiary = dynamic<{
	siteId: string;
	initialView?: "tasks" | "entries";
}>(
	() =>
		import("@/flows/sbstomme-construction/frontend").then(
			(module) => module.SbStommeDiary,
		),
	{ loading: diaryLoading },
);

const FimaDashboard = dynamic<FlowDashboardProps>(
	() => import("@/flows/fima/frontend").then((module) => module.FimaDashboard),
	{ loading: flowLoading },
);

function TgemDashboard(props: FlowDashboardProps) {
	return <TgemInvoiceApprovalDashboard {...props} />;
}

function TgemSiteDiary(props: FlowSiteDiaryProps) {
	return <TgemInvoiceApprovalSiteDiary {...props} />;
}

function DefaultConstructionDiary(props: FlowSiteDiaryProps) {
	return <DefaultConstructionSiteDiaryFlow {...props} batchEditing />;
}

const DepromPanelBoard = dynamic<FlowSiteDiaryProps>(
	() => import("@/flows/deprom-qa/frontend").then((m) => m.PanelBoard),
	{ loading: flowLoading },
);

export const FLOW_FRONTEND_MODULES: Record<string, FlowFrontendModule> = {
	[FLOW_MODULE_KEYS.DEPROM_QA]: {
		Dashboard: ({siteId}) => <DepromPanelBoard siteId={siteId} />,
		SiteDiary: DepromPanelBoard,
	},
	[FLOW_MODULE_KEYS.SBSTOMME_CONSTRUCTION]: {
		Dashboard: ({ siteId }) => <SbStommeDiary siteId={siteId} />,
		SiteDiary: ({ siteId }) => (
			<SbStommeDiary siteId={siteId} initialView="entries" />
		),
	},
	[FLOW_MODULE_KEYS.DEMO]: {
		Dashboard: DefaultConstructionDashboardFlow,
		SiteDiary: DefaultConstructionDiary,
	},
	[FLOW_MODULE_KEYS.FIMA]: {
		Dashboard: FimaDashboard,
		SiteDiary: DefaultConstructionSiteDiaryFlow,
	},
	[FLOW_MODULE_KEYS.DEFAULT_CONSTRUCTION]: {
		Dashboard: DefaultConstructionDashboardFlow,
		SiteDiary: DefaultConstructionDiary,
	},
	[FLOW_MODULE_KEYS.DEFAULT_PRODUCTION]: {
		Dashboard: DefaultProductionFlow,
		SiteDiary: DefaultSiteDiaryFlow,
	},
	[FLOW_MODULE_KEYS.ZTC_PRODUCTION]: {
		Dashboard: ZtcProductionFlow,
		SiteDiary: ZtcSiteDiaryFlow,
	},
	[FLOW_MODULE_KEYS.TGEM_INVOICE_APPROVAL]: {
		Dashboard: TgemDashboard,
		SiteDiary: TgemSiteDiary,
	},
	[FLOW_MODULE_KEYS.SPRINKLER_ATTENDANCE]: {
		Dashboard: SprinklerAttendanceDashboard,
		SiteDiary: DefaultConstructionSiteDiaryFlow,
	},
};

export function getFlowFrontendModule(
	flowModuleKey?: FlowModuleKey | string | null,
) {
	return (
		FLOW_FRONTEND_MODULES[String(flowModuleKey ?? "")] ??
		FLOW_FRONTEND_MODULES[FLOW_MODULE_KEYS.DEFAULT_CONSTRUCTION]
	);
}
