import "server-only";
import type { Prisma } from "@prisma/client";
import { normalizeDiaryPhotoUrls } from "@/flows/default-construction/lib/diary-photos";
import {
  DEFAULT_CONSTRUCTION_FORMA2_ANALYTICS_KEY,
  type Forma2Document,
  normalizeDefaultConstructionForma2State,
} from "@/flows/default-construction/lib/forma2-analytics";
import {
  getForma2DiaryQuantity,
  normalizeForma2QuantityUnit,
} from "@/flows/default-construction/lib/forma2-quantities";
import {
  getDefaultConstructionForma2WorkSyncManifest,
  normalizeForma2WorkOptionKey,
} from "@/flows/default-construction/lib/forma2-work-options-manifest";
import { getDefaultConstructionProductivitySettings } from "@/flows/default-construction/lib/site-diary-productivity-settings";
import type { DiaryEntry, DiarySnapshot, DiaryTask } from "./diary-analysis";
import { readDiaryEditHistory } from "./diary-edit-history";
import {
  diaryEntryRevision,
  diaryMetadata,
  diaryRecordScope,
  diaryReviewFields,
  isDiaryApprovalCurrent,
  isSubmittedDiaryWork,
} from "./diary-record";
import { sharedWorkerQuantities } from "./shared-work";
import { workerReportEditedAt } from "./work-form-report";
import { readSbStommeWorkPlans } from "./work-plan";
import { workQuantityUsage } from "./work-quantity-budget";

type DiaryRecordSource = {
  id: string;
  diaryNumber: number;
  Date: Date | null;
  Works: string | null;
  Location: string | null;
  Amounts: number | null;
  Units: string | null;
  Comments_Custom_1: string | null;
  WorkersInvolved: number | null;
  TimeInvolved: number | null;
  Comments?: string | null;
  userId?: string | null;
  User?: { firstName: string | null; lastName: string | null } | null;
  workerId: string | null;
  Worker?: { name: string | null; surname: string | null } | null;
  sbStommeApprovedAt: Date | null;
  sbStommeApprovedByUserId: string | null;
  evalMetadata?: Prisma.JsonValue;
  Photos?: string[];
};

function positive(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) && value > 0
    ? value
    : null;
}

function configuredNormsByPosition(
  config: Record<string, unknown>,
  document: Forma2Document | null,
) {
  const norms = new Map<string, number>();
  const manifest = getDefaultConstructionForma2WorkSyncManifest(config);
  if (!document || manifest?.documentId !== document.id) return norms;
  const plans = readSbStommeWorkPlans(config);
  if (Object.keys(plans).length === 0) return norms;

  const unitsByWork = new Map(
    getDefaultConstructionProductivitySettings(config).works.map((work) => [
      normalizeForma2WorkOptionKey(work.work),
      work.unit,
    ]),
  );
  const positions = new Map(
    document.positions.map((position) => [position.id, position]),
  );
  for (const entry of manifest.entries) {
    const key = normalizeForma2WorkOptionKey(entry.work);
    const norm = plans[key]?.laborNormHoursPerUnit;
    const position = positions.get(entry.positionId);
    if (norm == null || !position) continue;
    const positionUnit = normalizeForma2QuantityUnit(position.unit);
    const workUnit = normalizeForma2QuantityUnit(
      unitsByWork.get(key) || entry.unit || "",
    );
    if (positionUnit && workUnit === positionUnit) norms.set(position.id, norm);
  }
  return norms;
}

export function buildSbStommeDiary(args: {
  projectName: string;
  siteDiaryRecordsMap: unknown;
  analytics: unknown;
  records: DiaryRecordSource[];
}): DiarySnapshot {
  const config = args.siteDiaryRecordsMap;
  const siteDiaryRecordsMap =
    config && typeof config === "object" && !Array.isArray(config)
      ? (config as Record<string, unknown>)
      : {};
  const root = args.analytics as Record<string, unknown> | null;
  const state = normalizeDefaultConstructionForma2State(
    root?.[DEFAULT_CONSTRUCTION_FORMA2_ANALYTICS_KEY],
  );
  const usage =
    state.document && workQuantityUsage(args.records, state.document.id);
  const configuredNorms = configuredNormsByPosition(
    siteDiaryRecordsMap,
    state.document,
  );
  const tasks: DiaryTask[] = (state.document?.positions ?? [])
    .filter(
      (position) => position.kind === "work" && position.id && position.name,
    )
    .map((position) => ({
      id: position.id,
      code: position.code,
      name: position.name,
      unit: position.unit ?? "",
      plannedQuantity: positive(position.plannedQuantity),
      hoursPerUnit:
        positive(position.laborNormHoursPerUnit) ??
        configuredNorms.get(position.id) ??
        null,
      quantityBudget:
        usage?.budgetFor(
          position.id,
          position.unit ?? "",
          position.plannedQuantity,
        ) ?? null,
    }));
  const taskIds = new Set(tasks.map((task) => task.id));
  const links = new Map<string, string | null>();
  for (const allocation of state.allocations) {
    if (allocation.sourceType !== "work") continue;
    const positionId =
      !allocation.split && taskIds.has(allocation.positionId)
        ? allocation.positionId
        : null;
    if (!links.has(allocation.sourceId)) {
      links.set(allocation.sourceId, positionId);
    } else if (links.get(allocation.sourceId) !== positionId) {
      links.set(allocation.sourceId, null);
    }
  }

  const workersByOccurrence = new Map<string, Set<string>>();
  const quantityShares = sharedWorkerQuantities(args.records);
  const entriesWithOccurrence = args.records.map((row) => {
    const date = row.Date?.toISOString().slice(0, 10) ?? null;
    const { management, form } = diaryMetadata(row);
    const position =
      management?.position === undefined ? form : management.position;
    const capturedPositionId =
      position &&
      position.documentId === state.document?.id &&
      taskIds.has(position.positionId)
        ? position.positionId
        : null;
    const taskId =
      management?.position === undefined && links.has(row.id)
        ? (links.get(row.id) ?? null)
        : capturedPositionId;
    const location = row.Location?.trim() || null;
    const person = row.workerId
      ? `worker:${row.workerId}`
      : management?.ownWork && row.userId
        ? `user:${row.userId}`
        : null;
    const photoUrls = normalizeDiaryPhotoUrls(row.Photos);
    const occurrence =
      !form && taskId && date && location && person
        ? JSON.stringify([taskId, date, location.toLocaleLowerCase("lv")])
        : null;
    if (occurrence && person) {
      const workers = workersByOccurrence.get(occurrence) ?? new Set<string>();
      workers.add(person);
      workersByOccurrence.set(occurrence, workers);
    }
    const hours = positive(row.TimeInvolved);
    const submitted = isSubmittedDiaryWork(row);
    const editHistory = readDiaryEditHistory(row);
    const editedAt = editHistory.at(-1)?.at ?? workerReportEditedAt(row);
    const quantityShare = quantityShares.get(row.id);
    const status: DiaryEntry["status"] = !submitted
      ? "historical"
      : isDiaryApprovalCurrent(row)
        ? "approved"
        : "pending";
    const personName = row.Worker
      ? [row.Worker.name, row.Worker.surname]
      : management?.ownWork && row.User
        ? [row.User.firstName, row.User.lastName]
        : [];
    return {
      occurrence,
      entry: {
        id: row.id,
        number: row.diaryNumber,
        date,
        work: row.Works,
        taskId,
        location,
        workerName: personName.filter(Boolean).join(" ") || null,
        crewCount: positive(row.WorkersInvolved),
        minutes: hours === null ? null : Math.round(hours * 60),
        quantity: positive(
          form || management
            ? row.Amounts
            : getForma2DiaryQuantity(row, siteDiaryRecordsMap),
        ),
        unit: row.Units,
        status,
        ...(quantityShare === undefined ? {} : { quantityShare }),
        ...(editedAt ? { editedAt } : {}),
        ...(editHistory.length ? { editHistory } : {}),
        ...(photoUrls.length ? { photoUrls } : {}),
        ...(row.Comments?.trim() ? { comments: row.Comments } : {}),
        ...(management?.weather ? { weather: management.weather } : {}),
        ...(submitted ? { revision: diaryEntryRevision(row) } : {}),
      },
    };
  });
  const entries = entriesWithOccurrence.map(({ entry, occurrence }) => ({
    ...entry,
    sharedQuantity:
      entry.quantityShare !== undefined ||
      (entry.crewCount ?? 1) > 1 ||
      (occurrence !== null &&
        (workersByOccurrence.get(occurrence)?.size ?? 0) > 1),
  }));
  return { projectName: args.projectName, tasks, entries };
}

export async function readSbStommeDiary(
  tx: Prisma.TransactionClient,
  site: {
    id: string;
    organizationId: string;
    name: string;
    siteDiaryRecordsMap: unknown;
  },
) {
  const { id: siteId, organizationId } = site;
  const [analytics, records] = await Promise.all([
    tx.analytics.findUnique({
      where: { siteId },
      select: { currentWeekProgress: true },
    }),
    tx.sitediaryrecords.findMany({
      where: diaryRecordScope(siteId, organizationId),
      orderBy: [
        { Date: { sort: "desc", nulls: "last" } },
        { diaryNumber: "desc" },
      ],
      select: {
        ...diaryReviewFields,
        diaryNumber: true,
        Worker: { select: { name: true, surname: true } },
        User: { select: { firstName: true, lastName: true } },
      },
    }),
  ]);
  return buildSbStommeDiary({
    projectName: site.name,
    siteDiaryRecordsMap: site.siteDiaryRecordsMap,
    analytics: analytics?.currentWeekProgress,
    records,
  });
}
