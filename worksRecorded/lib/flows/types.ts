export const FLOW_MODULE_KEYS = {
	DEPROM_QA: "deprom-qa",
	DEMO: "demo",
	SBSTOMME_CONSTRUCTION: "sbstomme-construction",
	DEFAULT_CONSTRUCTION: "default-construction",
	DEFAULT_PRODUCTION: "default-production",
	ZTC_PRODUCTION: "ztc-production",
	TGEM_INVOICE_APPROVAL: "tgem-invoice-approval",
	SPRINKLER_ATTENDANCE: "sprinkler-attendance",
	FIMA: "fima",
} as const;

export type BuiltInFlowModuleKey =
	(typeof FLOW_MODULE_KEYS)[keyof typeof FLOW_MODULE_KEYS];
export type FlowModuleKey = BuiltInFlowModuleKey | (string & {});

export type FlowModuleCategory =
	| "construction"
	| "production"
	| "invoice-approval";

export type FlowModuleClientFlowId = "default" | "ztc" | "tgem";

export type FlowModuleProjectNavigationItem = {
	label: string;
	labelLv?: string;
	description?: string;
	descriptionLv?: string;
};

export type FlowModuleDefinition = {
	key: FlowModuleKey;
	name: string;
	description: string;
	category: FlowModuleCategory;
	clientFlowId: FlowModuleClientFlowId;
	productionConfigKey?: string;
	configurableAreas: string[];
	ui?: {
		showDashboardAiWidget?: boolean;
		showSiteDiaryAiWidget?: boolean;
		hideCreateProject?: boolean;
		hideOrganizationMaterialSettings?: boolean;
		hideBisSettings?: boolean;
		hideSiteAreaSettings?: boolean;
		hideMemberReminderSettings?: boolean;
		hideMemberPhoneSettings?: boolean;
		hideMemberRoleSettings?: boolean;
		showWorkerWhatsappLanguage?: boolean;
		hideWorkerProjectAssignment?: boolean;
		showPhotoExport?: boolean;
		settingsTitleVariant?: "default" | "adminPanel";
		hiddenProjectNavPaths?: string[];
		projectNavigation?: Record<string, FlowModuleProjectNavigationItem>;
	};
	entryPoints: {
		frontend: string[];
		backend: string[];
	};
};
