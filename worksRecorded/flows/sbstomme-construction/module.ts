import { FLOW_MODULE_KEYS, type FlowModuleDefinition } from "@/lib/flows/types";

export const sbStommeConstructionFlowModule = {
  key: FLOW_MODULE_KEYS.SBSTOMME_CONSTRUCTION,
  name: "SB Stomme Construction",
  description:
    "Darbu žurnāls, Forma 2, komandas piekļuves pārvaldība un WhatsApp darba atskaites visos organizācijas projektos.",
  category: "construction",
  clientFlowId: "default",
  configurableAreas: [
    "Forma 2 darba laika analīze",
    "Projekta lomas",
    "Pieņemšanas kontroles norīkojumi",
  ],
  ui: {
    showDashboardAiWidget: false,
    showSiteDiaryAiWidget: false,
    hideBisSettings: true,
    hideOrganizationMaterialSettings: true,
    showWorkerWhatsappLanguage: true,
    hideWorkerProjectAssignment: true,
    hiddenProjectNavPaths: [
      "acts",
      "izpildshemas",
      "spending",
      "timesheets",
      "BIS",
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
