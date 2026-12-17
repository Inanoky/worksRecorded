"use server";

import { revalidatePath } from "next/cache";
import defaultConfig from "@/components/sitediary/configs/defaultConfig.json";
import {
  DEFAULT_CONSTRUCTION_FORMA2_WORK_SYNC_KEY,
  normalizeForma2WorkOptionKey,
} from "@/flows/default-construction/lib/forma2-work-options-manifest";
import { reconcileForma2WorkManifestAfterOptionsSave } from "@/flows/default-construction/lib/forma2-work-options-sync";
import {
  assertDefaultConstructionSystemWorksPreserved,
  DEFAULT_CONSTRUCTION_PRODUCTIVITY_SETTINGS_KEY,
  type DefaultConstructionWorkProductivitySetting,
  getDefaultConstructionOptionValues,
  normalizeDefaultConstructionWorkSettings,
  setDefaultConstructionWorkDropdownOptions,
} from "@/flows/default-construction/lib/site-diary-productivity-settings";
import { approvedActor } from "@/flows/sbstomme-construction/access";
import {
  readSbStommeWorkPlans,
  SB_STOMME_WORK_PLANS_KEY,
  type SbStommeWorkPlan,
  sbStommeWorkPlanSchema,
} from "@/flows/sbstomme-construction/work-plan";
import { isZtcProductionFlowRuntime } from "@/lib/production-flow/runtime-server";
import { prisma } from "@/lib/utils/db";
import { requireUser } from "@/lib/utils/requireUser";
import { orgCheck } from "@/server/actions/shared-actions";

const MAX_OPTION_LENGTH = 200;

function normalizeSimpleOptions(input: string[], label: string) {
  const result: string[] = [];
  const seen = new Set<string>();

  for (const raw of input) {
    const value = String(raw ?? "").trim();
    if (!value) throw new Error(`${label} cannot be empty`);
    if (value.length > MAX_OPTION_LENGTH) {
      throw new Error(
        `${label} must be ${MAX_OPTION_LENGTH} characters or less`,
      );
    }
    const key = value.toLocaleLowerCase("lv");
    if (seen.has(key)) throw new Error(`${label} already exists: ${value}`);
    seen.add(key);
    result.push(value);
  }

  return result;
}

async function readAuthorizedConfig(
  siteId: string,
  sbStommePlanning?: boolean,
) {
  const user = await requireUser();
  const authorizedSite = await orgCheck(user.id, siteId);
  if (!authorizedSite) throw new Error("Project access denied");
  if (sbStommePlanning === true) {
    const access =
      authorizedSite.organizationId &&
      (await approvedActor(
        prisma,
        siteId,
        { kind: "user", id: user.id },
        authorizedSite.organizationId,
      ));
    if (!access || access.actor.role === "worker")
      throw new Error("Nav piekļuves projektam.");
  } else if (
    await isZtcProductionFlowRuntime({
      siteId,
      organizationId: authorizedSite.organizationId,
    })
  ) {
    throw new Error(
      "Production settings must be edited through the production flow.",
    );
  }
  const site = await prisma.site.findUnique({
    where: { id: siteId },
    select: { siteDiaryRecordsMap: true },
  });
  if (!site) throw new Error("Site not found");

  const config =
    site.siteDiaryRecordsMap && typeof site.siteDiaryRecordsMap === "object"
      ? structuredClone(site.siteDiaryRecordsMap as Record<string, any>)
      : structuredClone(defaultConfig as Record<string, any>);
  return config;
}

function diaryOptions(config: Record<string, unknown>, sbStommePlanning?: boolean) {
  return {
    ...getDefaultConstructionOptionValues(config),
    ...(sbStommePlanning === true
      ? { sbStommeWorkPlans: readSbStommeWorkPlans(config) }
      : {}),
  };
}

export async function getDefaultConstructionSiteDiaryOptions(
  siteId: string,
  options?: { sbStommePlanning?: boolean },
) {
  const config = await readAuthorizedConfig(siteId, options?.sbStommePlanning);
  return diaryOptions(config, options?.sbStommePlanning);
}

export async function saveDefaultConstructionSiteDiaryOptions(args: {
  siteId: string;
  locations: string[];
  works: (DefaultConstructionWorkProductivitySetting & {
    sbStommePlan?: SbStommeWorkPlan;
  })[];
  sbStommePlanning?: boolean;
}) {
  const config = await readAuthorizedConfig(args.siteId, args.sbStommePlanning);
  const locations = normalizeSimpleOptions(args.locations, "Location");
  const works = normalizeDefaultConstructionWorkSettings(args.works);
  assertDefaultConstructionSystemWorksPreserved(works);
  const forma2Manifest = reconcileForma2WorkManifestAfterOptionsSave(
    config,
    works,
  );

  if (!locations.length || !works.length) {
    throw new Error("At least one location and one work are required");
  }

  config.Location = {
    ...(config.Location ?? (defaultConfig as Record<string, any>).Location),
    DropDownOptions: Object.fromEntries(
      locations.map((value) => [value, value]),
    ),
  };
  setDefaultConstructionWorkDropdownOptions(
    config,
    works.map(({ work }) => work),
  );
  const otherSettings = {
    ...(config.otherSettings ?? {}),
    [DEFAULT_CONSTRUCTION_PRODUCTIVITY_SETTINGS_KEY]: {
      version: 4,
      works,
    },
  };
  if (forma2Manifest) {
    otherSettings[DEFAULT_CONSTRUCTION_FORMA2_WORK_SYNC_KEY] = forma2Manifest;
  }
  if (args.sbStommePlanning === true) {
    const plans = args.works.flatMap(({ work, unit, sbStommePlan }) => {
      if (sbStommePlan === undefined) return [];
      const { laborNormHoursPerUnit, hourlyCost } =
        sbStommeWorkPlanSchema.parse(sbStommePlan);
      if (laborNormHoursPerUnit !== null && !unit.trim()) {
        throw new Error(
          `Izvēlieties laika normas mērvienību darbam “${work}”.`,
        );
      }
      return laborNormHoursPerUnit !== null || hourlyCost !== null
        ? [
            [
              normalizeForma2WorkOptionKey(work),
              { laborNormHoursPerUnit, hourlyCost },
            ],
          ]
        : [];
    });
    otherSettings[SB_STOMME_WORK_PLANS_KEY] = Object.fromEntries(plans);
  }
  config.otherSettings = otherSettings;

  await prisma.site.update({
    where: { id: args.siteId },
    data: { siteDiaryRecordsMap: config },
  });

  revalidatePath(`/dashboard/sites/${args.siteId}/dashboard`);
  revalidatePath(`/dashboard/sites/${args.siteId}/siteDiary`);
  revalidatePath(`/dashboard/sites/${args.siteId}/analytics`);

  return diaryOptions(config, args.sbStommePlanning);
}
