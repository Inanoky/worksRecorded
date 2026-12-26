import { defaultConstructionFlowModule } from "@/flows/default-construction/module";
import { FLOW_MODULE_KEYS, type FlowModuleDefinition } from "@/lib/flows/types";

export const demoFlowModule = {
	...defaultConstructionFlowModule,
	key: FLOW_MODULE_KEYS.DEMO,
	name: "Žurnāls un izpildshēmas",
	description:
		"Ozolu dzīvojamā nama darbu uzskaite, dokumenti un finanšu pārvaldība.",
	entryPoints: {
		frontend: ["flows/demo/frontend.ts"],
		backend: ["flows/default-construction/backend.ts"],
	},
} satisfies FlowModuleDefinition;
