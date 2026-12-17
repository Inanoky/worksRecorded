import { z } from "zod";
import { normalizeForma2WorkOptionKey } from "@/flows/default-construction/lib/forma2-work-options-manifest";

export const SB_STOMME_WORK_PLANS_KEY = "sbStommeWorkPlans";

export const sbStommeWorkPlanSchema = z.object({
  laborNormHoursPerUnit: z.number().finite().positive().nullable(),
  hourlyCost: z.number().finite().nonnegative().nullable(),
});

export type SbStommeWorkPlan = z.infer<typeof sbStommeWorkPlanSchema>;

export const sbStommeWorkPlanLabels = {
  lv: {
    laborNormHoursPerUnit: "Laika norma",
    hourlyCost: "Plānotā stundas izmaksa",
  },
  en: {
    laborNormHoursPerUnit: "Time norm",
    hourlyCost: "Planned hourly cost",
  },
} as const;

export function readSbStommeWorkPlans(
  config: unknown,
): Record<string, SbStommeWorkPlan> {
  const plans = (config as { otherSettings?: Record<string, unknown> } | null)
    ?.otherSettings?.[SB_STOMME_WORK_PLANS_KEY];
  if (!plans || typeof plans !== "object" || Array.isArray(plans)) return {};

  return Object.fromEntries<SbStommeWorkPlan>(
    Object.entries(plans).flatMap(([work, value]) => {
      const key = normalizeForma2WorkOptionKey(work);
      const plan = sbStommeWorkPlanSchema.safeParse(value);
      return key && plan.success ? [[key, plan.data]] : [];
    }),
  );
}
