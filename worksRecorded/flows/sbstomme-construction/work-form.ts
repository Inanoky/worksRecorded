import { createHash } from "node:crypto";
import { z } from "zod";
import { rigaDate } from "@/flows/default-construction/lib/diary-intake";
import {
  DEFAULT_CONSTRUCTION_FORMA2_ANALYTICS_KEY,
  normalizeDefaultConstructionForma2State,
} from "@/flows/default-construction/lib/forma2-analytics";
import { normalizeForma2QuantityUnit } from "@/flows/default-construction/lib/forma2-quantities";

const maxOptions = 200;
const quickDurations = [
  15, 30, 45, 60, 90, 120, 150, 180, 210, 240, 270, 300, 330, 360, 390, 420,
  450, 480, 510, 540, 570, 600,
];
const amountFormat = new Intl.NumberFormat("lv-LV", {
  maximumFractionDigits: 3,
});
const defaultQuantityFields = {
  quantity_label: "Izpildītais apjoms",
  quantity_hint: "Izvēlieties darbu, lai redzētu mērvienību.",
  whole_units: false,
};
const workDate = z.string().date();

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

function shortenOptionText(text: string, limit: number) {
  const characters = Array.from(text);
  return characters.length <= limit
    ? text
    : `${characters.slice(0, limit - 1).join("")}…`;
}

function flowOption(id: string, title: string) {
  return {
    id: createHash("sha256").update(id).digest("base64url").slice(0, 22),
    title: shortenOptionText(title, 30),
  };
}

function quantityFields(unit: string, plannedQuantity: number | null) {
  const wholeUnits = normalizeForma2QuantityUnit(unit) === "gab";
  const shortUnit = Array.from(unit).slice(0, 12).join("");
  const hint = wholeUnits
    ? "Ievadiet veselu skaitli."
    : "Decimāldaļai lietojiet komatu vai punktu.";
  const planHint =
    plannedQuantity === null
      ? hint
      : `${hint} Plānotais apjoms ${amountFormat.format(plannedQuantity)}.`;
  return {
    quantity_label: `Apjoms (${shortUnit})`,
    quantity_hint: planHint.length <= 80 ? planHint : hint,
    whole_units: wholeUnits,
  };
}

function durationLabel(minutes: number) {
  const hours = Math.floor(minutes / 60);
  const remainder = minutes % 60;
  return [hours ? `${hours} h` : "", remainder ? `${remainder} min` : ""]
    .filter(Boolean)
    .join(" ");
}

export function getProjectWorkLocations(
  schema: string | null,
  settings: unknown,
) {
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
      const plannedQuantity = Number.isFinite(position.plannedQuantity)
        ? position.plannedQuantity
        : null;
      const quantityInput = quantityFields(unit, plannedQuantity);
      return {
        documentId: document.id,
        positionId: position.id,
        name,
        label,
        unit,
        plannedQuantity,
        quantityInput,
        option: { ...option, description: unit.slice(0, 40) },
      };
    });
  const locations = getProjectWorkLocations(
    args.schema,
    args.siteDiaryRecordsMap,
  ).map((name) => ({ name, option: flowOption(name, name) }));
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

function selectedWorkData(work?: WorkFormCatalog["work"][number]) {
  return {
    ...(work?.quantityInput ?? defaultQuantityFields),
    selected_work_name: work?.label ?? "Izvēlieties paveikto darbu.",
    show_selected_work_name: Boolean(work && work.option.title !== work.label),
  };
}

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
const quantityInput = z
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
  work_date: workDate,
  duration_choice: z.string().nullish(),
  hours: z.unknown(),
  minutes: z.unknown(),
  work: z.string().min(1),
  location: z.string().min(1),
  quantity: z.unknown(),
  count_quantity: z.unknown(),
  percent_quantity: z.unknown(),
  quantity_kind: z.enum(["units", "percent"]),
  photos: z
    .array(z.object({ media_id: z.string().min(1).max(128) }).passthrough())
    .max(10)
    .nullish(),
});

export function workFormData(catalog: WorkFormCatalog, input?: unknown) {
  const values = asRecord(input);
  const work = catalog.work.find(({ option }) => option.id === values.work);
  const location = catalog.locations.find(
    ({ option }) => option.id === values.location,
  );
  const date =
    workDate.safeParse(values.work_date).data ?? rigaDate(new Date());
  const percent = values.quantity_kind === "percent";
  const quantityKind = percent ? "percent" : "units";
  const hours =
    integerText.pipe(z.number().max(24)).safeParse(values.hours).data ?? 0;
  const minutes =
    integerText.pipe(z.number().max(59)).safeParse(values.minutes).data ?? 0;
  const quickDuration = quickDurations.find(
    (value) => String(value) === values.duration_choice,
  );
  const duration = quickDuration
    ? String(quickDuration)
    : values.duration_choice === "custom" || hours + minutes > 0
      ? "custom"
      : undefined;
  const wholeUnits = work?.quantityInput.whole_units;
  const quantity = quantityInput.safeParse(
    percent
      ? (values.percent_quantity ?? values.quantity)
      : wholeUnits
        ? (values.count_quantity ?? values.quantity)
        : values.quantity,
  ).data;
  return {
    project: catalog.project,
    works: catalog.work.map(({ option }) => option),
    works_with_quantity: catalog.work.map(({ option, quantityInput }) => ({
      ...option,
      "on-select-action": { name: "update_data", payload: quantityInput },
    })),
    work_options: catalog.work.map((work) => {
      const payload = selectedWorkData(work);
      return {
        ...work.option,
        description: payload.show_selected_work_name
          ? shortenOptionText(`${work.unit} · ${work.name}`, 300)
          : work.option.description,
        "on-select-action": { name: "update_data", payload },
      };
    }),
    locations: catalog.locations.map(({ option }) => option),
    durations: [
      ...quickDurations.map((minutes) => ({
        id: String(minutes),
        title: durationLabel(minutes),
      })),
      { id: "custom", title: "Cits ilgums" },
    ],
    default_date: date,
    default_quantity_kind: quantityKind,
    init_values: {
      work_date: date,
      quantity_kind: quantityKind,
      hours,
      minutes,
      ...(work ? { work: work.option.id } : {}),
      ...(location ? { location: location.option.id } : {}),
      ...(duration ? { duration_choice: duration } : {}),
      ...(quantity === undefined
        ? {}
        : percent
          ? { percent_quantity: quantity }
          : wholeUnits
            ? { count_quantity: quantity }
            : { quantity: String(quantity) }),
    },
    ...selectedWorkData(work),
  };
}

function reportMinutes(report: z.infer<typeof reportSchema>) {
  const choice = report.duration_choice;
  if (choice && choice !== "custom") {
    return quickDurations.find((minutes) => String(minutes) === choice) ?? null;
  }
  const hours = integerText.pipe(z.number().max(24)).safeParse(report.hours);
  const minutes = integerText
    .pipe(z.number().max(59))
    .safeParse(report.minutes);
  return hours.success && minutes.success
    ? hours.data * 60 + minutes.data
    : null;
}

export function checkWorkForm(catalog: WorkFormCatalog, input: unknown) {
  const parsed = reportSchema.safeParse(input);
  if (!parsed.success) {
    return {
      error: "Pārbaudiet datumu, stundas, apjomu un fotoattēlu skaitu.",
    };
  }
  const report = parsed.data;
  const durationMinutes = reportMinutes(report);
  if (
    durationMinutes === null ||
    durationMinutes < 1 ||
    durationMinutes > 24 * 60
  ) {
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
  const percent = report.quantity_kind === "percent";
  const amount = quantityInput.safeParse(
    percent
      ? (report.percent_quantity ?? report.quantity)
      : work.quantityInput.whole_units
        ? (report.count_quantity ?? report.quantity)
        : report.quantity,
  );
  if (
    percent &&
    (!amount.success || !Number.isInteger(amount.data) || amount.data > 100)
  ) {
    return { error: "Ievadiet veselus procentus no 1 līdz 100." };
  }
  if (!amount.success)
    return { error: "Ievadiet apjomu, kas lielāks par nulli." };
  if (
    !percent &&
    work.quantityInput.whole_units &&
    !Number.isInteger(amount.data)
  ) {
    return { error: `Mērvienībai ${work.unit} ievadiet veselu skaitli.` };
  }
  if (
    !percent &&
    work.plannedQuantity !== null &&
    amount.data > work.plannedQuantity
  ) {
    return {
      error: `Apjoms pārsniedz šīs pozīcijas plānu (${amountFormat.format(work.plannedQuantity)} ${work.unit}).`,
    };
  }

  const unit = percent ? "%" : work.unit;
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
      quantity: amount.data,
      quantityKind: report.quantity_kind,
      unit,
      photos: report.photos ?? [],
    },
    preview: {
      project: catalog.project,
      date_and_time: `${report.work_date} · ${durationLabel(durationMinutes)}`,
      work_and_quantity: `${work.label}\n${amountFormat.format(amount.data)} ${unit}`,
      location: location.name,
      photos: `Atlasītie fotoattēli (${photoCount})`,
    },
  };
}

export type WorkFormSubmission = NonNullable<
  ReturnType<typeof checkWorkForm>["submission"]
>;
