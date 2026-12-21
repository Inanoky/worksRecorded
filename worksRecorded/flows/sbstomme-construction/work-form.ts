import { createHash } from "node:crypto";
import { Prisma } from "@prisma/client";
import { z } from "zod";
import { rigaDate } from "@/flows/default-construction/lib/diary-intake";
import {
  DEFAULT_CONSTRUCTION_FORMA2_ANALYTICS_KEY,
  normalizeDefaultConstructionForma2State,
} from "@/flows/default-construction/lib/forma2-analytics";
import { normalizeForma2QuantityUnit } from "@/flows/default-construction/lib/forma2-quantities";
import { diaryWorkTimeRange, parseWorkTime } from "./diary-record";
import {
  type WorkerLanguage,
  workerLocale,
  workerText,
} from "./whatsapp-language";
import { savedWorkPercentage } from "./work-form-report";
import {
  fitsWorkQuantityBudget,
  type QuantityReport,
  type WorkQuantityBudget,
  workQuantityUsage,
} from "./work-quantity-budget";

export const SB_STOMME_WORK_FORM_MAX_OPTIONS = 200;

export function quantityFromPlanPercentage(
  plannedQuantity: number,
  percentage: number,
) {
  return new Prisma.Decimal(plannedQuantity)
    .times(percentage)
    .dividedBy(100)
    .toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP)
    .toNumber();
}
const quickDurations = [
  15, 30, 45, 60, 90, 120, 150, 180, 210, 240, 270, 300, 330, 360, 390, 420,
  450, 480, 510, 540, 570, 600,
];
const quarterHourTimes = Array.from({ length: 96 }, (_, index) => {
  const minutes = index * 15;
  return `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;
});
const quarterHourStartTimes = quarterHourTimes.filter(
  (time) => time >= "06:00" && time <= "23:00",
);
const workLabels = {
  date: "dateLabel",
  work: "workLabel",
  location: "locationLabel",
  duration: "durationLabel",
  startTime: "startTimeLabel",
  endTime: "endTimeLabel",
  timeHint: "timeHint",
  hours: "hoursLabel",
  hoursHint: "hoursHint",
  minutes: "minutesLabel",
  minutesHint: "minutesHint",
  quantityKind: "quantityKind",
  percent: "percentLabel",
  percentHint: "percentHint",
  comments: "commentsLabel",
  photos: "photosLabel",
  review: "previewButton",
} as const;
const workDate = z.string().date();

export const workFormScreens = {
  project: "PROJECT_SELECT",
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

export function shortenOptionText(text: string, limit: number) {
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

function quantityFields(
  language: WorkerLanguage,
  unit: string,
  plannedQuantity: number | null,
  amountFormat: Intl.NumberFormat,
  budget: WorkQuantityBudget | null,
) {
  const wholeUnits = normalizeForma2QuantityUnit(unit) === "gab";
  const shortUnit = Array.from(unit).slice(0, 12).join("");
  const hint = workerText(language, wholeUnits ? "integerHint" : "decimalHint");
  const planHint =
    plannedQuantity === null
      ? hint
      : `${hint} ${workerText(language, "planned", { amount: amountFormat.format(plannedQuantity) })}`;
  const budgetHint =
    budget?.status === "near"
      ? `${workerText(language, "nearQuantityLimit")}. ${workerText(language, "remaining", { amount: amountFormat.format(budget.remaining) })} ${shortUnit}.`
      : budget?.status === "full" || budget?.status === "over"
        ? workerText(language, "quantityLimitReached")
        : planHint;
  return {
    quantity_label: workerText(language, "quantityLabel", { unit: shortUnit }),
    quantity_hint: budgetHint.length <= 80 ? budgetHint : hint,
    whole_units: wholeUnits,
  };
}

function durationLabel(language: WorkerLanguage, minutes: number) {
  const hours = Math.floor(minutes / 60);
  const remainder = minutes % 60;
  return [
    hours ? `${hours} ${workerText(language, "hoursUnit")}` : "",
    remainder ? `${remainder} ${workerText(language, "minutesUnit")}` : "",
  ]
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
  language?: WorkerLanguage;
  records?: QuantityReport[];
}) {
  const { document } = normalizeDefaultConstructionForma2State(
    asRecord(args.analytics)[DEFAULT_CONSTRUCTION_FORMA2_ANALYTICS_KEY],
  );
  if (!document) return null;
  const language = args.language ?? "lv";
  const amountFormat = new Intl.NumberFormat(workerLocale(language), {
    maximumFractionDigits: 3,
  });
  const { occurrences, budgetFor } = workQuantityUsage(
    args.records ?? [],
    document.id,
  );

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
      const budget = budgetFor(position.id, unit, plannedQuantity);
      const remaining = budget?.remaining ?? null;
      const quantityInput = quantityFields(
        language,
        unit,
        plannedQuantity,
        amountFormat,
        budget,
      );
      const unitDescription = shortenOptionText(unit, 40);
      const additionalDescription = position.additionalWork
        ? `, ${workerText(language, "additionalWork")}`
        : "";
      const remainingDescription =
        remaining === null
          ? ""
          : `, ${workerText(language, "remaining", { amount: amountFormat.format(remaining) })}${budget?.status === "near" ? `, ${workerText(language, "nearQuantityLimit")}` : ""}`;
      const nameDescription =
        option.title === label
          ? ""
          : `, ${shortenOptionText(name, 298 - Array.from(unitDescription + additionalDescription + remainingDescription).length)}`;
      return {
        documentId: document.id,
        positionId: position.id,
        name,
        label,
        unit,
        plannedQuantity,
        remaining,
        budget,
        quantityInput,
        option: {
          ...option,
          description: `${unitDescription}${additionalDescription}${nameDescription}${remainingDescription}`,
        },
      };
    });
  const locations = getProjectWorkLocations(
    args.schema,
    args.siteDiaryRecordsMap,
  ).map((name) => ({ name, option: flowOption(name, name) }));
  if (
    !work.length ||
    !locations.length ||
    work.length > SB_STOMME_WORK_FORM_MAX_OPTIONS ||
    locations.length > SB_STOMME_WORK_FORM_MAX_OPTIONS
  ) {
    return null;
  }
  return {
    project: args.name.trim().slice(0, 200) || "SB Stomme",
    language,
    amountFormat,
    occurrences,
    work,
    locations,
  };
}

type WorkFormCatalog = NonNullable<ReturnType<typeof buildWorkFormCatalog>>;

function selectedWorkData(
  language: WorkerLanguage,
  work?: WorkFormCatalog["work"][number],
) {
  return {
    ...(work?.quantityInput ?? {
      quantity_label: workerText(language, "defaultQuantity"),
      quantity_hint: workerText(language, "chooseWorkForUnit"),
      whole_units: false,
    }),
    selected_work_name: work?.label ?? workerText(language, "workLabel"),
    show_selected_work_name: false,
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
const commentsInput = z.string().trim().max(4000);
const reportSchema = z.object({
  work_date: workDate,
  time_input: z.literal("range").optional(),
  start_time: z.unknown(),
  end_time: z.unknown(),
  duration_choice: z.string().nullish(),
  hours: z.unknown(),
  minutes: z.unknown(),
  work: z.string().min(1),
  location: z.string().min(1),
  quantity: z.unknown(),
  count_quantity: z.unknown(),
  percent_quantity: z.unknown(),
  quantity_kind: z.enum(["units", "percent"]),
  comments: commentsInput.nullish(),
  photos: z
    .array(z.object({ media_id: z.string().min(1).max(128) }).passthrough())
    .max(10)
    .nullish(),
});

export function workFormData(catalog: WorkFormCatalog, input?: unknown) {
  const { language } = catalog;
  const values = asRecord(input);
  const comments = commentsInput.safeParse(values.comments).data;
  const startTime = parseWorkTime(values.start_time)?.value;
  const endTime = parseWorkTime(values.end_time)?.value;
  const startTimes = [
    ...new Set([
      ...quarterHourStartTimes,
      ...(startTime ? [startTime] : []),
    ]),
  ].sort();
  const times = [
    ...new Set([
      ...quarterHourTimes,
      ...(startTime ? [startTime] : []),
      ...(endTime ? [endTime] : []),
    ]),
  ].sort();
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
    copy: Object.fromEntries(
      Object.entries(workLabels).map(([field, caption]) => [
        field,
        workerText(language, caption),
      ]),
    ),
    quantity_modes: [
      { id: "units", title: workerText(language, "units") },
      { id: "percent", title: workerText(language, "percent") },
    ],
    works: catalog.work.map(({ option }) => option),
    works_with_quantity: catalog.work.map(({ option, quantityInput }) => ({
      ...option,
      "on-select-action": { name: "update_data", payload: quantityInput },
    })),
    work_options: catalog.work.map((work) => ({
      ...work.option,
      "on-select-action": {
        name: "update_data",
        payload: selectedWorkData(language, work),
      },
    })),
    locations: catalog.locations.map(({ option }) => option),
    start_time_options: startTimes.map((time) => ({ id: time, title: time })),
    time_options: times.map((time) => ({ id: time, title: time })),
    durations: [
      ...quickDurations.map((minutes) => ({
        id: String(minutes),
        title: durationLabel(language, minutes),
      })),
      { id: "custom", title: workerText(language, "customDuration") },
    ],
    default_date: date,
    default_quantity_kind: quantityKind,
    init_values: {
      work_date: date,
      quantity_kind: quantityKind,
      hours,
      minutes,
      ...(comments ? { comments } : {}),
      ...(startTime ? { start_time: startTime } : {}),
      ...(endTime ? { end_time: endTime } : {}),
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
    ...selectedWorkData(language, work),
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

export function checkWorkForm(
  catalog: WorkFormCatalog,
  input: unknown,
  previous?: QuantityReport | null,
) {
  const { language, amountFormat } = catalog;
  const parsed = reportSchema.safeParse(input);
  if (!parsed.success) {
    return {
      error: workerText(language, "wrongInput"),
    };
  }
  const report = parsed.data;
  const usesTimeRange =
    report.time_input === "range" ||
    report.start_time !== undefined ||
    report.end_time !== undefined;
  const start = parseWorkTime(report.start_time);
  const end = parseWorkTime(report.end_time);
  if (usesTimeRange && (!start || !end)) {
    return {
      error: workerText(language, "wrongTimeRange"),
      fieldErrors: {
        ...(!start
          ? { start_time: workerText(language, "wrongStartTime") }
          : {}),
        ...(!end
          ? { end_time: workerText(language, "wrongEndTime") }
          : {}),
      },
    };
  }
  if (start && end && end.minutes <= start.minutes) {
    const error = workerText(language, "endBeforeStart");
    return { error, fieldErrors: { end_time: error } };
  }
  const durationMinutes =
    start && end ? end.minutes - start.minutes : reportMinutes(report);
  if (
    durationMinutes === null ||
    durationMinutes < 1 ||
    durationMinutes > 24 * 60
  ) {
    return {
      error: workerText(language, "wrongDuration"),
    };
  }
  const timeRange =
    start && end
      ? { start: start.value, end: end.value }
      : previous &&
          Math.round((previous.TimeInvolved ?? 0) * 60) === durationMinutes
        ? diaryWorkTimeRange(previous)
        : null;
  const work = catalog.work.find(({ option }) => option.id === report.work);
  const location = catalog.locations.find(
    ({ option }) => option.id === report.location,
  );
  if (!work || !location) {
    return {
      error: workerText(language, "workOrPlaceChanged"),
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
    return { error: workerText(language, "wrongPercent") };
  }
  if (!amount.success) return { error: workerText(language, "wrongAmount") };
  if (
    !percent &&
    work.quantityInput.whole_units &&
    !Number.isInteger(amount.data)
  ) {
    return { error: workerText(language, "wrongInteger", { unit: work.unit }) };
  }
  const { unit, plannedQuantity } = work;
  let quantity = amount.data;
  if (percent) {
    const saved = previous && savedWorkPercentage(previous, work);
    if (saved?.value === amount.data) {
      quantity = saved.quantity;
    } else {
      if (plannedQuantity === null || plannedQuantity <= 0)
        return { error: workerText(language, "percentMissingPlan") };
      quantity = quantityFromPlanPercentage(plannedQuantity, amount.data);
      if (quantity === 0)
        return {
          error: workerText(language, "percentRoundsToZero", {
            amount: amountFormat.format(0.01),
            unit,
          }),
        };
    }
  }
  if (
    work.budget &&
    plannedQuantity !== null &&
    !fitsWorkQuantityBudget(
      work.budget,
      catalog.occurrences,
      {
        position: work,
        date: report.work_date,
        location: location.name,
        quantity,
        unit,
        shared: true,
      },
      previous,
    )
  ) {
    const exceedsPlan = quantity > plannedQuantity;
    return {
      error: workerText(
        language,
        exceedsPlan ? "exceedsPlan" : "exceedsRemaining",
        {
          amount: amountFormat.format(
            exceedsPlan ? plannedQuantity : work.budget.remaining,
          ),
          unit,
        },
      ),
    };
  }
  const photoCount = new Set(report.photos?.map((photo) => photo.media_id))
    .size;
  if (photoCount !== (report.photos?.length ?? 0)) {
    return { error: workerText(language, "repeatedPhoto") };
  }
  const formattedQuantity = `${amountFormat.format(quantity)} ${unit}`;
  const formattedPercentage = percent
    ? ` (${amountFormat.format(amount.data)} %)`
    : "";
  return {
    submission: {
      documentId: work.documentId,
      positionId: work.positionId,
      work: work.name,
      location: location.name,
      date: report.work_date,
      minutes: durationMinutes,
      ...(timeRange ? { timeRange } : {}),
      quantity,
      quantityKind: report.quantity_kind,
      ...(percent ? { percentage: amount.data } : {}),
      unit,
      ...(report.comments === undefined ? {} : { comments: report.comments || null }),
      photos: report.photos ?? [],
    },
    preview: {
      project: catalog.project,
      date_and_time: [
        report.work_date,
        ...(timeRange ? [`${timeRange.start}–${timeRange.end}`] : []),
        durationLabel(language, durationMinutes),
      ].join(" · "),
      work_and_quantity: `${work.label}\n${formattedQuantity}${formattedPercentage}`,
      location: location.name,
      photos: workerText(language, "chosenPhotos", { count: photoCount }),
    },
  };
}

export type WorkFormSubmission = NonNullable<
  ReturnType<typeof checkWorkForm>["submission"]
>;
