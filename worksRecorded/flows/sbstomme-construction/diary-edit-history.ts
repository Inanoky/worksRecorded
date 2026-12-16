import { z } from "zod";
import { type DiaryReviewMetadata, diaryMetadata } from "./diary-record";

const fieldSchema = z.enum([
  "date",
  "work",
  "location",
  "duration",
  "quantity",
  "photos",
  "comments",
  "weather",
]);
const valueSchema = z.union([z.string(), z.number(), z.null()]);
const editSchema = z.object({
  at: z.string().datetime(),
  actor: z.object({
    kind: z.enum(["worker", "user"]),
    id: z.string().min(1),
    name: z.string().min(1).optional(),
  }),
  changes: z.array(
    z.object({ field: fieldSchema, before: valueSchema, after: valueSchema }),
  ),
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
  Photos?: string[];
  photoCount?: number;
  Comments?: string | null;
  evalMetadata?: DiaryReviewMetadata["evalMetadata"];
};

function snapshot(
  entry: EntryValues,
): Record<DiaryChange["field"], DiaryChange["before"]> {
  return {
    date: entry.Date?.toISOString().slice(0, 10) ?? null,
    work: entry.Works,
    location: entry.Location,
    duration:
      entry.TimeInvolved === null ? null : Math.round(entry.TimeInvolved * 60),
    quantity:
      entry.Amounts === null
        ? null
        : [entry.Amounts, entry.Units]
            .filter((part) => part !== null && part !== "")
            .join(" "),
    photos: entry.photoCount ?? entry.Photos?.length ?? 0,
    comments: entry.Comments ?? null,
    weather: diaryMetadata(entry).management?.weather ?? null,
  };
}

export function diaryChanges(
  before: EntryValues,
  after: EntryValues,
): DiaryChange[] {
  const previous = snapshot(before);
  const next = snapshot(after);
  return fieldSchema.options.flatMap((field) =>
    previous[field] === next[field]
      ? []
      : [{ field, before: previous[field], after: next[field] }],
  );
}

export function readDiaryEditHistory(entry: DiaryReviewMetadata): DiaryEdit[] {
  const history = diaryMetadata(entry).stored.sbStommeEditHistory;
  if (!Array.isArray(history)) return [];
  return history.flatMap((value) => {
    const edit = editSchema.safeParse(value);
    return edit.success ? [edit.data] : [];
  });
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
