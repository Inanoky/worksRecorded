import type { DiaryChange } from "./diary-edit-history";
import {
  type WorkerLanguage,
  type WorkerText,
  workerLocale,
  workerText,
} from "./whatsapp-language";

const fieldLabels = {
  date: "changeDate",
  work: "changeWork",
  location: "changeLocation",
  duration: "changeDuration",
  timeRange: "changeTimeRange",
  quantity: "changeQuantity",
  unit: "changeUnit",
  workers: "changeWorkers",
  photos: "changePhotos",
  comments: "changeComments",
  weather: "changeWeather",
  dateCustom1: "changeDateCustom1",
  dateCustom2: "changeDateCustom2",
  locationCustom1: "changeLocationCustom1",
  locationCustom2: "changeLocationCustom2",
  workCustom1: "changeWorkCustom1",
  workCustom2: "changeWorkCustom2",
  commentsCustom1: "changeCommentsCustom1",
  commentsCustom2: "changeCommentsCustom2",
} as const satisfies Record<DiaryChange["field"], WorkerText>;

export function diaryChangeLabel(
  language: WorkerLanguage,
  field: DiaryChange["field"],
) {
  return workerText(language, fieldLabels[field]);
}

export function diaryChangeValue(
  language: WorkerLanguage,
  field: DiaryChange["field"],
  value: DiaryChange["before"],
) {
  if (value === null) return "—";
  if (field === "duration" && typeof value === "number") {
    const hours = Math.floor(value / 60);
    const minutes = value % 60;
    return [
      hours ? `${hours} ${workerText(language, "hoursUnit")}` : "",
      minutes || !hours
        ? `${minutes} ${workerText(language, "minutesUnit")}`
        : "",
    ]
      .filter(Boolean)
      .join(" ");
  }
  if (field === "quantity" && typeof value === "string") {
    const [amount, ...unit] = value.split(" ");
    const number = new Intl.NumberFormat(workerLocale(language), {
      maximumFractionDigits: 20,
    });
    return `${number.format(Number(amount))}${unit.length ? ` ${unit.join(" ")}` : ""}`;
  }
  return String(value);
}

export function summarizeDiaryChanges(
  language: WorkerLanguage,
  changes: DiaryChange[],
) {
  return changes
    .map(
      ({ field, before, after }) =>
        `${diaryChangeLabel(language, field)} · ${diaryChangeValue(language, field, before)} → ${diaryChangeValue(language, field, after)}`,
    )
    .join("\n");
}
