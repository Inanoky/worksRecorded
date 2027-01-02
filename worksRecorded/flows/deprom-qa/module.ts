import { FLOW_MODULE_KEYS, type FlowModuleDefinition } from "@/lib/flows/types";
export const depromQaModule: FlowModuleDefinition = {
	key: FLOW_MODULE_KEYS.DEPROM_QA,
	name: "DEPROM · Factory QA",
	category: "production",
	clientFlowId: "default",
	description:
		"Panel inspections for enabled factory QA projects. Other sites keep the construction workflow.",
	configurableAreas: ["Panel QA"],
	ui: {
		showDashboardAiWidget: false,
		hideBisSettings: true,
		projectNavigation: {
			dashboard: { label: "Panel quality", labelLv: "Paneļu kvalitāte" },
		},
	},
	entryPoints: {
		frontend: ["flows/deprom-qa/frontend.ts"],
		backend: ["flows/deprom-qa/backend.ts"],
	},
};
