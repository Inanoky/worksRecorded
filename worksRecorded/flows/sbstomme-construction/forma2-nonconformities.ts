import { z } from "zod";

export const SB_STOMME_FORMA2_NONCONFORMITIES_KEY =
  "sbStommeForma2Nonconformities";

const units = [
  "gab",
  "m",
  "m2",
  "m3",
  "kg",
  "t",
  "l",
  "komplekts",
  "st",
  "min",
  "diena",
] as const;
export const SB_STOMME_NONCONFORMITY_UNITS = units;

const unitLabels = {
  gab: ["gab.", "pcs"],
  m: ["m", "m"],
  m2: ["m²", "m²"],
  m3: ["m³", "m³"],
  kg: ["kg", "kg"],
  t: ["t", "t"],
  l: ["l", "l"],
  komplekts: ["komplekts", "set"],
  st: ["st.", "h"],
  min: ["min", "min"],
  diena: ["diena", "day"],
} satisfies Record<(typeof units)[number], [string, string]>;

export function sbStommeNonconformityUnitLabel(
  unit: (typeof units)[number],
  latvian: boolean,
) {
  return unitLabels[unit][latvian ? 0 : 1];
}

const numericValue = z.number().finite().min(0).max(1_000_000_000).nullable();
const pricing = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("fixed"), amount: numericValue }),
  z.object({ kind: z.literal("unit"), rate: numericValue }),
  z.object({
    kind: z.literal("hourly"),
    hours: numericValue,
    rate: numericValue,
  }),
]);

const nonconformityFields = z.object({
  description: z.string().trim().min(1).max(500),
  quantity: numericValue,
  unit: z.enum(units),
  pricing,
});

const nonconformityRecord = nonconformityFields.extend({
  id: z.string().uuid(),
  revision: z.number().int().positive(),
  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime(),
  createdBy: z.string().min(1),
  updatedBy: z.string().min(1),
});

export type SbStommeForma2Nonconformity = z.infer<typeof nonconformityRecord>;
export type SbStommeNonconformityFields = z.infer<typeof nonconformityFields>;

export function sbStommeNonconformityCost({
  quantity,
  pricing,
}: Pick<SbStommeNonconformityFields, "quantity" | "pricing">) {
  let cost: number | null;
  if (pricing.kind === "fixed") cost = pricing.amount;
  else if (pricing.kind === "unit")
    cost =
      quantity === null || pricing.rate === null
        ? null
        : quantity * pricing.rate;
  else
    cost =
      pricing.hours === null || pricing.rate === null
        ? null
        : pricing.hours * pricing.rate;
  if (cost === null) return null;
  const cents = cost * 100;
  return Math.round(cents + Math.abs(cents) * Number.EPSILON) / 100;
}

export const sbStommeNonconformityInput = nonconformityFields
  .extend({
    siteId: z.string().min(1).max(180),
    id: z.string().uuid(),
    revision: z.number().int().positive().optional(),
  })
  .refine((value) => {
    const cost = sbStommeNonconformityCost(value);
    return cost === null || Number.isSafeInteger(Math.round(cost * 100));
  });

export function readSbStommeForma2Nonconformities(
  root: Record<string, unknown>,
) {
  const value = root[SB_STOMME_FORMA2_NONCONFORMITIES_KEY];
  return value == null ? [] : z.array(nonconformityRecord).parse(value);
}

export function upsertSbStommeForma2Nonconformity(
  records: SbStommeForma2Nonconformity[],
  record: SbStommeForma2Nonconformity,
) {
  return records.some(({ id }) => id === record.id)
    ? records.map((previous) => (previous.id === record.id ? record : previous))
    : [...records, record];
}

export function sbStommeNonconformityTotal(
  records: SbStommeForma2Nonconformity[],
) {
  return (
    records.reduce(
      (cents, record) =>
        cents + Math.round((sbStommeNonconformityCost(record) ?? 0) * 100),
      0,
    ) / 100
  );
}
