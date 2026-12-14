import { FLOW_MODULE_KEYS, type FlowModuleDefinition } from "@/lib/flows/types";

export const sbStommeConstructionFlowModule = {
  key: FLOW_MODULE_KEYS.SBSTOMME_CONSTRUCTION,
  name: "SB Stomme Construction",
  description:
    "Deivida organizācijas izmēģinājums ar darbu žurnālu, Forma 2 darba laika analīzi un projekta lomām.",
  category: "construction",
  clientFlowId: "default",
  configurableAreas: [
    "Forma 2 darba laika analīze",
    "Projekta lomas",
    "Darbinieku apstiprināšana",
  ],
  ui: {
    showDashboardAiWidget: false,
    showSiteDiaryAiWidget: false,
    hideBisSettings: true,
    hiddenProjectNavPaths: [
      "acts",
      "izpildshemas",
      "spending",
      "analytics",
      "timesheets",
      "BIS",
      "settings",
    ],
    projectNavigation: {
      dashboard: {
        label: "Work diary",
        labelLv: "Darbu žurnāls",
        description: "Task hours, diary entries and team access",
        descriptionLv: "Darba laiks pa Forma 2 pozīcijām, ieraksti un komanda",
      },
    },
  },
  entryPoints: {
    frontend: ["flows/sbstomme-construction/frontend.ts"],
    backend: ["flows/sbstomme-construction/backend.ts"],
  },
} satisfies FlowModuleDefinition;
