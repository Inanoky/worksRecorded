import "server-only";
import { Prisma } from "@prisma/client";
import { diaryMetadata, diaryReviewFields } from "./diary-record";
import type { buildWorkFormCatalog } from "./work-form";

export type WorkerReportScope = {
  organizationId: string;
  siteId: string;
  workerId: string;
};

export function workerReportWhere(scope: WorkerReportScope) {
  return {
    organizationId: scope.organizationId,
    siteId: scope.siteId,
    workerId: scope.workerId,
    archivedAt: null,
    evalMetadata: {
      path: ["sbStommeWorkForm", "positionId"],
      not: Prisma.AnyNull,
    },
  };
}

export function findWorkerReport(
  db: Prisma.TransactionClient,
  scope: WorkerReportScope,
  key: { id: string } | { diaryNumber: number },
) {
  return db.sitediaryrecords.findFirst({
    where: { ...workerReportWhere(scope), ...key },
    select: { ...diaryReviewFields, diaryNumber: true },
  });
}

export type WorkerReport = NonNullable<
  Awaited<ReturnType<typeof findWorkerReport>>
>;

export function lastReportEditNonce(entry: WorkerReport) {
  const form = diaryMetadata(entry).stored.sbStommeWorkForm;
  const edit =
    form && typeof form === "object" && !Array.isArray(form)
      ? form.lastEdit
      : null;
  return edit && typeof edit === "object" && !Array.isArray(edit)
    ? edit.nonce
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

export function approvedReportMessage(diaryNumber: number) {
  return `Ieraksts Nr. ${diaryNumber} · Apstiprināts. Labojumus vairs nevar saglabāt.`;
}
