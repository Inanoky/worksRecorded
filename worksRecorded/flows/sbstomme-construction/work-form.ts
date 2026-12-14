import { createHash } from "node:crypto";
import { z } from "zod";
import {
  DEFAULT_CONSTRUCTION_FORMA2_ANALYTICS_KEY,
  normalizeDefaultConstructionForma2State,
} from "@/flows/default-construction/lib/forma2-analytics";

const maxOptions = 200;

export const workFormScreens = {
  work: "WORK_REPORT",
  preview: "REPORT_PREVIEW",
  saved: "REPORT_SAVED",
  unavailable: "REPORT_UNAVAILABLE",
} as const;

function asRecord(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function cleanLabel(value: unknown) {
  return typeof value === "string" ? value.replace(/\s+/gu, " ").trim() : "";
}

function flowOption(id: string, title: string) {
  const characters = Array.from(title);
  return {
    id: createHash("sha256").update(id).digest("base64url").slice(0, 22),
    title:
      characters.length <= 30 ? title : `${characters.slice(0, 29).join("")}…`,
  };
}

function getLocations(schema: string | null, settings: unknown) {
  let nodes: unknown;
  if (schema) {
    try {
      nodes = JSON.parse(schema);
    } catch {
      nodes = null;
    }
  }

  const fromSchema = Array.isArray(nodes)
    ? nodes
        .filter((node) => asRecord(node).type === "Location")
        .map((node) => cleanLabel(asRecord(node).name))
        .filter(Boolean)
    : [];
  const fallback = asRecord(asRecord(settings).Location).DropDownOptions;
  const options = fromSchema.length
    ? fromSchema
    : Object.values(fallback && typeof fallback === "object" ? fallback : {})
        .map(cleanLabel)
        .filter(Boolean);
  return [...new Set(options)];
}

export function buildWorkFormCatalog(args: {
  name: string;
  schema: string | null;
  siteDiaryRecordsMap: unknown;
  analytics: unknown;
}) {
  const { document } = normalizeDefaultConstructionForma2State(
    asRecord(args.analytics)[DEFAULT_CONSTRUCTION_FORMA2_ANALYTICS_KEY],
  );
  if (!document) return null;

  const work = document.positions
    .filter(
      (position) =>
        position.kind === "work" &&
        typeof position.id === "string" &&
        position.id.trim() &&
        cleanLabel(position.name) &&
        cleanLabel(position.unit),
    )
    .map((position) => {
      const prefix = cleanLabel(position.code);
      const name = cleanLabel(position.name);
      const unit = cleanLabel(position.unit);
      const label = `${prefix ? `${prefix} · ` : ""}${name}`;
      const option = flowOption(
        JSON.stringify([document.id, position.id]),
        label,
      );
      return {
        documentId: document.id,
        positionId: position.id,
        name,
        label,
        unit,
        plannedQuantity: Number.isFinite(position.plannedQuantity)
          ? position.plannedQuantity
          : null,
        option: { ...option, description: unit.slice(0, 40) },
      };
    });
  const locations = getLocations(args.schema, args.siteDiaryRecordsMap).map(
    (name) => ({ name, option: flowOption(name, name) }),
  );
  if (
    !work.length ||
    !locations.length ||
    work.length > maxOptions ||
    locations.length > maxOptions
  ) {
    return null;
  }
  return {
    project: args.name.trim().slice(0, 200) || "SB Stomme",
    work,
    locations,
  };
}

type WorkFormCatalog = NonNullable<ReturnType<typeof buildWorkFormCatalog>>;

const integerText = z
  .union([
    z.number(),
    z
      .string()
      .trim()
      .regex(/^\d{1,2}$/),
  ])
  .transform(Number)
  .pipe(z.number().int().nonnegative());
const quantity = z
  .union([
    z.number(),
    z
      .string()
      .trim()
      .regex(/^\d{1,9}([,.]\d{1,3})?$/)
      .transform((value) => Number(value.replace(",", "."))),
  ])
  .pipe(z.number().positive().max(999999999.999));
const reportSchema = z.object({
  work_date: z.string().date(),
  hours: integerText.pipe(z.number().max(24)),
  minutes: integerText.pipe(z.number().max(59)),
  work: z.string().min(1),
  location: z.string().min(1),
  quantity,
  quantity_kind: z.enum(["units", "percent"]),
  photos: z
    .array(z.object({ media_id: z.string().min(1).max(128) }).passthrough())
    .max(10)
    .nullish(),
});

export function workFormData(catalog: WorkFormCatalog) {
  return {
    project: catalog.project,
    works: catalog.work.map(({ option }) => option),
    locations: catalog.locations.map(({ option }) => option),
  };
}

export function checkWorkForm(catalog: WorkFormCatalog, input: unknown) {
  const parsed = reportSchema.safeParse(input);
  if (!parsed.success) {
    return {
      error: "Pārbaudiet datumu, stundas, apjomu un fotoattēlu skaitu.",
    };
  }
  const report = parsed.data;
  const durationMinutes = report.hours * 60 + report.minutes;
  if (durationMinutes < 1 || durationMinutes > 24 * 60) {
    return {
      error: "Darba laiks vienā atskaitē ir no 1 minūtes līdz 24 stundām.",
    };
  }
  const work = catalog.work.find(({ option }) => option.id === report.work);
  const location = catalog.locations.find(
    ({ option }) => option.id === report.location,
  );
  if (!work || !location) {
    return {
      error: "Darba vai vietas izvēle ir mainījusies. Izvēlieties to vēlreiz.",
    };
  }
  if (report.quantity_kind === "percent" && report.quantity > 100) {
    return { error: "Apjoms procentos nedrīkst pārsniegt 100%." };
  }
  if (
    report.quantity_kind === "units" &&
    work.plannedQuantity !== null &&
    report.quantity > work.plannedQuantity
  ) {
    return {
      error: "Ievadītais apjoms pārsniedz šīs pozīcijas plānoto apjomu.",
    };
  }

  const amount = new Intl.NumberFormat("lv-LV", {
    maximumFractionDigits: 3,
  }).format(report.quantity);
  const unit = report.quantity_kind === "percent" ? "%" : work.unit;
  const photoCount = new Set(report.photos?.map((photo) => photo.media_id))
    .size;
  if (photoCount !== (report.photos?.length ?? 0)) {
    return { error: "Viens fotoattēls pievienots vairākas reizes." };
  }
  return {
    submission: {
      documentId: work.documentId,
      positionId: work.positionId,
      work: work.name,
      location: location.name,
      date: report.work_date,
      minutes: durationMinutes,
      quantity: report.quantity,
      quantityKind: report.quantity_kind,
      unit,
      photos: report.photos ?? [],
    },
    preview: {
      project: catalog.project,
      date_and_time: `${report.work_date} · ${report.hours} h ${report.minutes} min`,
      work_and_quantity: `${work.label}\n${amount} ${unit}`,
      location: location.name,
      photos: `Atlasītie fotoattēli (${photoCount})`,
    },
  };
}

export type WorkFormSubmission = NonNullable<
  ReturnType<typeof checkWorkForm>["submission"]
>;
