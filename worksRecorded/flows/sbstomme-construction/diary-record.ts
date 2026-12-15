import "server-only";
import { createHash } from "node:crypto";
import type { Prisma } from "@prisma/client";
import { z } from "zod";

const positionSchema = z.object({
  documentId: z.string().min(1),
  positionId: z.string().min(1),
});

const managementSchema = z.object({
  ownWork: z.boolean(),
  weather: z.string().nullable(),
  position: positionSchema.nullable().optional(),
});

export type DiaryPosition = z.infer<typeof positionSchema>;

export type DiaryReviewMetadata = { evalMetadata?: Prisma.JsonValue };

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

export function diaryContentVersion(record: ReviewContent) {
  const { management, form } = diaryMetadata(record);
  const position =
    management?.position === undefined ? form : management.position;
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
