import { z } from "zod";
import {
  type DiaryReviewMetadata,
  diaryMetadata,
  diaryWorkTimeRange,
} from "./diary-record";

const fieldSchema = z.enum([
  "date",
  "work",
  "location",
  "duration",
  "timeRange",
  "quantity",
  "unit",
  "workers",
  "photos",
  "comments",
  "weather",
  "dateCustom1",
  "dateCustom2",
  "locationCustom1",
  "locationCustom2",
  "workCustom1",
  "workCustom2",
  "commentsCustom1",
  "commentsCustom2",
]);
const valueSchema = z.union([z.string(), z.number(), z.null()]);
const editSchema = z.object({
  at: z.string().datetime({ offset: true }),
  actor: z.object({
    kind: z.enum(["worker", "user"]),
    id: z.string().min(1),
    name: z.string().min(1).optional(),
  }),
  changes: z.array(
    z.object({ field: fieldSchema, before: valueSchema, after: valueSchema }),
  ),
});
const legacyUserEditSchema = z.object({
  editedAt: z.string().datetime({ offset: true }),
  editedByUserId: z.string().min(1),
});
const legacyWorkFormSchema = z.object({
  lastEdit: z.object({
    savedAt: z.string().datetime({ offset: true }),
    changed: z.boolean().optional(),
  }),
});

export type DiaryEdit = z.infer<typeof editSchema>;
export type DiaryChange = DiaryEdit["changes"][number];

type EntryValues = {
  Date: Date | null;
  Works: string | null;
  Location: string | null;
  Amounts: number | null;
  Units: string | null;
  TimeInvolved: number | null;
  WorkersInvolved?: number | null;
  workerId?: string | null;
  Photos?: string[];
  photoCount?: number;
  Comments?: string | null;
  Date_Custom_1?: Date | null;
  Date_Custom_2?: Date | null;
  Location_Custom_1?: string | null;
  Location_Custom_2?: string | null;
  Works_Custom_1?: string | null;
  Works_Custom_2?: string | null;
  Comments_Custom_1?: string | null;
  Comments_Custom_2?: string | null;
  evalMetadata?: DiaryReviewMetadata["evalMetadata"];
};

function snapshot(
  entry: EntryValues,
): Record<DiaryChange["field"], DiaryChange["before"]> {
  const timeRange = diaryWorkTimeRange(entry);
  return {
    date: entry.Date?.toISOString().slice(0, 10) ?? null,
    work: entry.Works,
    location: entry.Location,
    duration:
      entry.TimeInvolved === null ? null : Math.round(entry.TimeInvolved * 60),
    timeRange: timeRange ? `${timeRange.start}–${timeRange.end}` : null,
    quantity:
      entry.Amounts === null
        ? null
        : [entry.Amounts, entry.Units]
            .filter((part) => part !== null && part !== "")
            .join(" "),
    unit: entry.Units,
    workers: entry.WorkersInvolved ?? null,
    photos: entry.photoCount ?? entry.Photos?.length ?? 0,
    comments: entry.Comments ?? null,
    weather: diaryMetadata(entry).management?.weather ?? null,
    dateCustom1: entry.Date_Custom_1?.toISOString() ?? null,
    dateCustom2: entry.Date_Custom_2?.toISOString() ?? null,
    locationCustom1: entry.Location_Custom_1 ?? null,
    locationCustom2: entry.Location_Custom_2 ?? null,
    workCustom1: entry.Works_Custom_1 ?? null,
    workCustom2: entry.Works_Custom_2 ?? null,
    commentsCustom1: entry.Comments_Custom_1 ?? null,
    commentsCustom2: entry.Comments_Custom_2 ?? null,
  };
}

export function diaryChanges(
  before: EntryValues,
  after: EntryValues,
): DiaryChange[] {
  const previous = snapshot(before);
  const next = snapshot(after);
  return fieldSchema.options.flatMap((field) => {
    if (field === "photos" && before.Photos && after.Photos) {
      const oldPhotos = new Set(before.Photos);
      const newPhotos = new Set(after.Photos);
      const removed = [...oldPhotos].filter((url) => !newPhotos.has(url)).length;
      const added = [...newPhotos].filter((url) => !oldPhotos.has(url)).length;
      if (removed && added) {
        return [{
          field,
          before: `${previous.photos} (−${removed})`,
          after: `${next.photos} (+${added})`,
        }];
      }
    }
    return previous[field] === next[field]
      ? []
      : [{ field, before: previous[field], after: next[field] }];
  });
}

export function readDiaryEditHistory(
  entry: DiaryReviewMetadata & { workerId?: string | null },
): DiaryEdit[] {
  const { stored } = diaryMetadata(entry);
  const history = Array.isArray(stored.sbStommeEditHistory)
    ? stored.sbStommeEditHistory.flatMap((value) => {
        const edit = editSchema.safeParse(value);
        return edit.success ? [edit.data] : [];
      })
    : [];
  const legacy: DiaryEdit[] = [];
  const userEdit = legacyUserEditSchema.safeParse(stored.diaryHumanEdit);
  if (userEdit.success) {
    legacy.push({
      at: userEdit.data.editedAt,
      actor: { kind: "user", id: userEdit.data.editedByUserId },
      changes: [],
    });
  }
  const workerEdit = legacyWorkFormSchema.safeParse(stored.sbStommeWorkForm);
  if (entry.workerId && workerEdit.success && workerEdit.data.lastEdit.changed !== false) {
    legacy.push({
      at: workerEdit.data.lastEdit.savedAt,
      actor: { kind: "worker", id: entry.workerId },
      changes: [],
    });
  }
  return [
    ...history,
    ...legacy.filter((marker) => !history.some((edit) =>
      edit.actor.kind === marker.actor.kind &&
      edit.actor.id === marker.actor.id &&
      Date.parse(edit.at) === Date.parse(marker.at),
    )),
  ].sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
}

export function appendDiaryEdit(
  before: EntryValues,
  after: EntryValues,
  actor: DiaryEdit["actor"],
  at: string,
) {
  const existing = readDiaryEditHistory(before);
  const changes = diaryChanges(before, after);
  return changes.length ? [...existing, { at, actor, changes }] : existing;
}
