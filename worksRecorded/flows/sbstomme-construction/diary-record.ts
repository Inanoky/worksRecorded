import "server-only";
import { createHash } from "node:crypto";
import type { Prisma } from "@prisma/client";
import { z } from "zod";
import {
  getDefaultConstructionForma2WorkSyncManifest,
  normalizeForma2WorkOptionKey,
} from "@/flows/default-construction/lib/forma2-work-options-manifest";
import { readSbStommeWorkPlans } from "./work-plan";

const positionSchema = z.object({
  documentId: z.string().min(1),
  positionId: z.string().min(1),
});

const managementSchema = z.object({
  ownWork: z.boolean(),
  weather: z.string().nullable(),
  position: positionSchema.nullable().optional(),
});

const workTimeMetadataSchema = z.object({
  timeRange: z.object({ start: z.string(), end: z.string() }).nullish(),
});

export type DiaryPosition = z.infer<typeof positionSchema>;

export type DiaryReviewMetadata = { evalMetadata?: Prisma.JsonValue };

export type SbStommeLegacyReview = {
  status: "pending" | "approved";
  revision: string | null;
};

type ReviewContent = {
  id: string;
  Date: Date | null;
  Works: string | null;
  Location: string | null;
  Amounts: number | null;
  Units: string | null;
  TimeInvolved: number | null;
  WorkersInvolved: number | null;
  Comments?: string | null;
  Comments_Custom_1?: string | null;
  userId?: string | null;
  workerId: string | null;
  Photos?: string[];
  evalMetadata?: Prisma.JsonValue;
  sbStommeApprovedAt: Date | null;
  sbStommeApprovedByUserId: string | null;
};

export const diaryReviewFields = {
  id: true,
  Date: true,
  Works: true,
  Location: true,
  Amounts: true,
  Units: true,
  TimeInvolved: true,
  WorkersInvolved: true,
  Comments: true,
  Comments_Custom_1: true,
  userId: true,
  workerId: true,
  Photos: true,
  evalMetadata: true,
  sbStommeApprovedAt: true,
  sbStommeApprovedByUserId: true,
} as const;

export function diaryRecordScope(siteId: string, organizationId: string) {
  return { siteId, ...diaryRecordVisibility(organizationId) };
}

export function diaryRecordVisibility(organizationId: string) {
  return {
    archivedAt: null,
    OR: [{ organizationId }, { organizationId: null }],
  };
}

export function diaryMetadata(record: DiaryReviewMetadata) {
  const raw = record.evalMetadata;
  const stored =
    raw && typeof raw === "object" && !Array.isArray(raw) ? raw : {};
  return {
    stored,
    form: positionSchema.safeParse(stored.sbStommeWorkForm).data,
    management: managementSchema.safeParse(stored.sbStommeManagement).data,
    approvedVersion:
      typeof stored.sbStommeApprovedVersion === "string"
        ? stored.sbStommeApprovedVersion
        : undefined,
  };
}

export function parseWorkTime(value: unknown) {
  if (typeof value !== "string") return null;
  const time = value.trim();
  if (!/^(?:[01]?[0-9]|2[0-3]):[0-5][0-9]$/.test(time)) return null;
  const [hours, minutes] = time.split(":").map(Number);
  return { value: time.padStart(5, "0"), minutes: hours * 60 + minutes };
}

export function diaryWorkTimeRange(
  record: DiaryReviewMetadata & { TimeInvolved: number | null },
) {
  const { sbStommeWorkForm } = diaryMetadata(record).stored;
  if (!sbStommeWorkForm) return null;
  const range = workTimeMetadataSchema.safeParse(sbStommeWorkForm).data?.timeRange;
  const start = parseWorkTime(range?.start);
  const end = parseWorkTime(range?.end);
  if (
    !start ||
    !end ||
    end.minutes <= start.minutes ||
    record.TimeInvolved === null ||
    end.minutes - start.minutes !== Math.round(record.TimeInvolved * 60)
  ) {
    return null;
  }
  return { start: start.value, end: end.value };
}

export function diaryContentVersion(record: ReviewContent) {
  const { management, form } = diaryMetadata(record);
  const position =
    management?.position === undefined ? form : management.position;
  const timeRange = diaryWorkTimeRange(record);
  return createHash("sha256")
    .update(
      JSON.stringify([
        record.id,
        record.Date?.toISOString(),
        record.Works,
        record.Location,
        record.Amounts,
        record.Units,
        record.TimeInvolved,
        record.WorkersInvolved,
        record.Comments ?? null,
        record.Comments_Custom_1 ?? null,
        record.userId ?? null,
        record.workerId,
        record.Photos ?? [],
        management?.ownWork ?? false,
        management?.weather ?? null,
        position?.documentId ?? null,
        position?.positionId ?? null,
        ...(timeRange ? [timeRange.start, timeRange.end] : []),
      ]),
    )
    .digest("hex");
}

export function diaryEntryRevision(record: ReviewContent) {
  return [
    diaryContentVersion(record),
    record.sbStommeApprovedAt?.getTime() ?? "pending",
    record.sbStommeApprovedByUserId ?? "",
  ].join(":");
}

export function isSubmittedDiaryWork(record: ReviewContent) {
  return Boolean(
    record.Date &&
      record.Works?.trim() &&
      (record.workerId ||
        (record.userId && diaryMetadata(record).management?.ownWork)),
  );
}

export function isDiaryApprovalCurrent(record: ReviewContent) {
  if (!record.sbStommeApprovedAt || !record.sbStommeApprovedByUserId)
    return false;
  const { approvedVersion } = diaryMetadata(record);
  return !approvedVersion || approvedVersion === diaryContentVersion(record);
}

export function readSbStommeLegacyReview(
  record: ReviewContent,
  canManage: boolean,
): SbStommeLegacyReview | undefined {
  if (!isSubmittedDiaryWork(record)) return undefined;
  if (record.workerId) {
    const { form, management } = diaryMetadata(record);
    if (!form && !(record.userId && management)) return undefined;
  }
  return {
    status: isDiaryApprovalCurrent(record) ? "approved" : "pending",
    revision: canManage ? diaryEntryRevision(record) : null,
  };
}

export function createSbStommeDiaryPlanLookup(config: unknown) {
  const plans = new Map(Object.entries(readSbStommeWorkPlans(config)));
  const manifest =
    config && typeof config === "object"
      ? getDefaultConstructionForma2WorkSyncManifest(config)
      : null;
  const workByPosition = new Map(
    manifest?.entries.map(({ positionId, work }) => [
      positionId,
      normalizeForma2WorkOptionKey(work),
    ]),
  );

  return (record: { Works: string | null } & DiaryReviewMetadata) => {
    if (plans.size === 0) return undefined;
    const { management, form } = diaryMetadata(record);
    const position =
      management?.position === undefined ? form : management.position;
    if (position) {
      const work =
        manifest?.documentId === position.documentId
          ? workByPosition.get(position.positionId)
          : undefined;
      return work ? plans.get(work) : undefined;
    }
    return plans.get(normalizeForma2WorkOptionKey(record.Works));
  };
}
