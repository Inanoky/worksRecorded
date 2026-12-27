import "server-only";
import { Prisma } from "@prisma/client";
import { z } from "zod";
import { normalizeForma2QuantityUnit } from "@/flows/default-construction/lib/forma2-quantities";
import { SB_STOMME_ORGANIZATION_ID } from "@/flows/default-construction/sb-stomme-inline-plan/model";
import { approvedActor, listSbStommeManagerProjects } from "./access";
import { diaryOwnWorkWhere } from "./diary-person";
import { readDiaryEditHistory } from "./diary-edit-history";
import {
  type DiaryPosition,
  type DiaryReviewMetadata,
  diaryMetadata,
  diaryReviewFields,
  diaryWorkTimeRange,
} from "./diary-record";
import { type WorkerLanguage, workerText } from "./whatsapp-language";
import type { buildWorkFormCatalog } from "./work-form";

const savedPercentageSchema = z.object({
  value: z.number().int().min(1).max(100),
  quantity: z.number().finite().positive(),
});

export type WorkerReportScope = {
  organizationId: string;
  siteId: string;
  workerId: string;
  principalKind?: "user";
};

export async function managerReportProjects(
  db: Prisma.TransactionClient,
  scope: { organizationId: string; siteId: string | null; workerId: string },
) {
  const { organizationId, siteId, workerId: userId } = scope;
  if (organizationId !== SB_STOMME_ORGANIZATION_ID) return [];
  if (siteId === null) return listSbStommeManagerProjects(db, organizationId, userId);
  // Existing signed invitations and edits stay bound to the original project.
  const access = await approvedActor(db, siteId, { kind: "user", id: userId }, organizationId);
  if (!access || access.organizationId !== organizationId ||
    access.actor.role === "worker" || access.actor.userId !== userId ||
    access.actor.siteId !== siteId) return [];
  const site = await db.site.findUnique({
    where: { id: siteId, organizationId },
    select: { name: true },
  });
  return site ? [{ id: siteId, name: site.name, language: "lv" as const }] : [];
}

type WorkerReportProjects = Omit<WorkerReportScope, "siteId"> & {
  siteId: string | string[];
};

export function projectWorkerReportsWhere(
  scope: Pick<WorkerReportProjects, "organizationId" | "siteId">,
) {
  return {
    organizationId: scope.organizationId,
    siteId:
      typeof scope.siteId === "string" ? scope.siteId : { in: scope.siteId },
    workerId: { not: null },
    archivedAt: null,
    evalMetadata: {
      path: ["sbStommeWorkForm", "positionId"],
      not: Prisma.AnyNull,
    },
  };
}

export function workerReportWhere(scope: WorkerReportProjects) {
  const reports = projectWorkerReportsWhere(scope);
  if (scope.principalKind === "user")
    return {
      ...reports,
      workerId: null,
      userId: scope.workerId,
      AND: [diaryOwnWorkWhere],
    };
  return { ...reports, workerId: scope.workerId };
}

export function findWorkerReport(
  db: Prisma.TransactionClient,
  scope: WorkerReportProjects,
  key: { id: string } | { diaryNumber: number },
) {
  return db.sitediaryrecords.findFirst({
    where: { ...workerReportWhere(scope), ...key },
    select: { ...diaryReviewFields, diaryNumber: true, siteId: true },
  });
}

export type WorkerReport = NonNullable<
  Awaited<ReturnType<typeof findWorkerReport>>
>;

export function workerReportMetadata(entry: DiaryReviewMetadata) {
  const form = diaryMetadata(entry).stored.sbStommeWorkForm;
  return form && typeof form === "object" && !Array.isArray(form) ? form : {};
}

export function savedWorkPercentage(
  entry: DiaryReviewMetadata & Pick<WorkerReport, "Amounts" | "Units">,
  work: DiaryPosition & { unit: string },
) {
  const { form, management } = diaryMetadata(entry);
  const position =
    management?.position === undefined ? form : management.position;
  if (
    form?.documentId !== work.documentId ||
    form.positionId !== work.positionId ||
    position?.documentId !== work.documentId ||
    position.positionId !== work.positionId ||
    !entry.Units ||
    normalizeForma2QuantityUnit(entry.Units) !==
      normalizeForma2QuantityUnit(work.unit)
  )
    return undefined;
  const saved = savedPercentageSchema.safeParse(
    workerReportMetadata(entry).percentage,
  ).data;
  return saved?.quantity === entry.Amounts ? saved : undefined;
}

export function lastReportEdit(entry: DiaryReviewMetadata) {
  const { lastEdit } = workerReportMetadata(entry);
  return lastEdit && typeof lastEdit === "object" && !Array.isArray(lastEdit)
    ? lastEdit
    : null;
}

export function workerReportEditedAt(entry: DiaryReviewMetadata) {
  const latest = readDiaryEditHistory(entry).at(-1);
  if (latest) return latest.at;
  const edit = lastReportEdit(entry);
  return edit?.changed !== false &&
    typeof edit?.savedAt === "string" &&
    Number.isFinite(Date.parse(edit.savedAt))
    ? edit.savedAt
    : null;
}

export function workFormEditValues(
  entry: WorkerReport,
  catalog: NonNullable<ReturnType<typeof buildWorkFormCatalog>>,
) {
  const { management, form } = diaryMetadata(entry);
  const position =
    management?.position === undefined ? form : management.position;
  const work = catalog.work.find(
    ({ documentId, positionId }) =>
      documentId === position?.documentId && positionId === position.positionId,
  );
  const location = catalog.locations.find(
    ({ name }) => name === entry.Location,
  );
  const minutes = Math.round((entry.TimeInvolved ?? 0) * 60);
  const timeRange = diaryWorkTimeRange(entry);
  const amount = entry.Amounts;
  const savedPercentage = work && savedWorkPercentage(entry, work);
  const percent = Boolean(savedPercentage) || entry.Units === "%";
  return {
    work_date: entry.Date?.toISOString().slice(0, 10),
    work: work?.option.id,
    location: location?.option.id,
    duration_choice: minutes ? String(minutes) : undefined,
    hours: Math.floor(minutes / 60),
    minutes: minutes % 60,
    ...(timeRange
      ? { start_time: timeRange.start, end_time: timeRange.end }
      : {}),
    quantity_kind: percent ? "percent" : "units",
    quantity: percent ? undefined : amount,
    percent_quantity: savedPercentage?.value ?? (percent ? amount : undefined),
    comments: entry.Comments ?? undefined,
  };
}

export function approvedReportMessage(
  diaryNumber: number,
  language: WorkerLanguage,
) {
  return `${workerText(language, "reportNumber", { number: diaryNumber })}\n${workerText(language, "entryApproved")}`;
}
