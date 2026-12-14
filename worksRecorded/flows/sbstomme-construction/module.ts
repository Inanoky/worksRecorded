import { FLOW_MODULE_KEYS, type FlowModuleDefinition } from "@/lib/flows/types";

export const sbStommeConstructionFlowModule = {
  key: FLOW_MODULE_KEYS.SBSTOMME_CONSTRUCTION,
  name: "SB Stomme Construction",
  description:
    "Darbu žurnāls ar Forma 2 darba laika analīzi visos organizācijas projektos. WhatsApp testa projektā pieejama komandas piekļuves pārvaldība un darba ievades priekšskatījums.",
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
        description: "Task hours and diary entries",
        descriptionLv: "Darba laiks pa Forma 2 pozīcijām un žurnāla ieraksti",
      },
    },
  },
  entryPoints: {
    frontend: ["flows/sbstomme-construction/frontend.ts"],
    backend: ["flows/sbstomme-construction/backend.ts"],
  },
} satisfies FlowModuleDefinition;
