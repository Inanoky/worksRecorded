import "server-only";
import { Prisma } from "@prisma/client";
import { readDiaryEditHistory } from "./diary-edit-history";
import {
  type DiaryReviewMetadata,
  diaryMetadata,
  diaryReviewFields,
} from "./diary-record";
import { type WorkerLanguage, workerText } from "./whatsapp-language";
import type { buildWorkFormCatalog } from "./work-form";

export type WorkerReportScope = {
  organizationId: string;
  siteId: string;
  workerId: string;
};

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
  return { ...projectWorkerReportsWhere(scope), workerId: scope.workerId };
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
  const amount = entry.Amounts;
  const percent = entry.Units === "%";
  return {
    work_date: entry.Date?.toISOString().slice(0, 10),
    work: work?.option.id,
    location: location?.option.id,
    duration_choice: minutes ? String(minutes) : undefined,
    hours: Math.floor(minutes / 60),
    minutes: minutes % 60,
    quantity_kind: percent ? "percent" : "units",
    quantity: percent ? undefined : amount,
    percent_quantity: percent ? amount : undefined,
  };
}

export function approvedReportMessage(
  diaryNumber: number,
  language: WorkerLanguage,
) {
  return `${workerText(language, "reportNumber", { number: diaryNumber })}\n${workerText(language, "entryApproved")}`;
}
