import "server-only";
import type { Prisma } from "@prisma/client";
import { z } from "zod";
import { normalizeDiaryPhotoUrls } from "@/flows/default-construction/lib/diary-photos";
import {
  DEFAULT_CONSTRUCTION_FORMA2_ANALYTICS_KEY,
  normalizeDefaultConstructionForma2State,
} from "@/flows/default-construction/lib/forma2-analytics";
import { getForma2DiaryQuantity } from "@/flows/default-construction/lib/forma2-quantities";
import type { DiaryEntry, DiarySnapshot, DiaryTask } from "./diary-analysis";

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
  workerId: string | null;
  Worker: { name: string | null; surname: string | null } | null;
  sbStommeApprovedAt: Date | null;
  sbStommeApprovedByUserId: string | null;
  evalMetadata?: Prisma.JsonValue;
  Photos?: string[];
};

const workFormMetadata = z.object({
  sbStommeWorkForm: z.object({
    documentId: z.string().min(1),
    positionId: z.string().min(1),
  }),
});

function positive(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) && value > 0
    ? value
    : null;
}

export function buildSbStommeDiary(args: {
  projectName: string;
  siteDiaryRecordsMap: Record<string, unknown> | null;
  analytics: unknown;
  records: DiaryRecordSource[];
}): DiarySnapshot {
  const root = args.analytics as Record<string, unknown> | null;
  const state = normalizeDefaultConstructionForma2State(
    root?.[DEFAULT_CONSTRUCTION_FORMA2_ANALYTICS_KEY],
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
      hoursPerUnit: positive(position.laborNormHoursPerUnit),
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
  const entriesWithOccurrence = args.records.map((row) => {
    const date = row.Date?.toISOString().slice(0, 10) ?? null;
    const form = workFormMetadata.safeParse(row.evalMetadata).data
      ?.sbStommeWorkForm;
    const capturedPositionId =
      form &&
      form.documentId === state.document?.id &&
      taskIds.has(form.positionId)
        ? form.positionId
        : null;
    const taskId = links.has(row.id)
      ? (links.get(row.id) ?? null)
      : capturedPositionId;
    const location = row.Location?.trim() || null;
    const workerId = row.workerId;
    const photoUrls = normalizeDiaryPhotoUrls(row.Photos);
    const occurrence =
      taskId && date && location && workerId
        ? JSON.stringify([taskId, date, location.toLocaleLowerCase("lv")])
        : null;
    if (occurrence && workerId) {
      const workers = workersByOccurrence.get(occurrence) ?? new Set<string>();
      workers.add(workerId);
      workersByOccurrence.set(occurrence, workers);
    }
    const hours = positive(row.TimeInvolved);
    const status: DiaryEntry["status"] = !workerId
      ? "historical"
      : row.sbStommeApprovedAt && row.sbStommeApprovedByUserId
        ? "approved"
        : "pending";
    return {
      occurrence,
      entry: {
        id: row.id,
        number: row.diaryNumber,
        date,
        work: row.Works,
        taskId,
        location,
        workerName: row.Worker
          ? [row.Worker.name, row.Worker.surname].filter(Boolean).join(" ") ||
            null
          : null,
        crewCount: positive(row.WorkersInvolved),
        minutes: hours === null ? null : Math.round(hours * 60),
        quantity: positive(
          form
            ? row.Amounts
            : getForma2DiaryQuantity(row, args.siteDiaryRecordsMap ?? {}),
        ),
        unit: row.Units,
        status,
        ...(photoUrls.length ? { photoUrls } : {}),
      },
    };
  });
  const entries = entriesWithOccurrence.map(({ entry, occurrence }) => ({
    ...entry,
    sharedQuantity:
      (entry.crewCount ?? 1) > 1 ||
      (occurrence !== null &&
        (workersByOccurrence.get(occurrence)?.size ?? 0) > 1),
  }));
  return { projectName: args.projectName, tasks, entries };
}

export async function readSbStommeDiary(
  tx: Prisma.TransactionClient,
  siteId: string,
  organizationId: string,
) {
  const [site, analytics, records] = await Promise.all([
    tx.site.findUniqueOrThrow({
      where: { id: siteId, organizationId },
      select: { name: true, siteDiaryRecordsMap: true },
    }),
    tx.analytics.findUnique({
      where: { siteId },
      select: { currentWeekProgress: true },
    }),
    tx.sitediaryrecords.findMany({
      where: {
        siteId,
        archivedAt: null,
        OR: [{ organizationId }, { organizationId: null }],
      },
      orderBy: [
        { Date: { sort: "desc", nulls: "last" } },
        { diaryNumber: "desc" },
      ],
      select: {
        id: true,
        diaryNumber: true,
        Date: true,
        Works: true,
        Location: true,
        Amounts: true,
        Units: true,
        Comments_Custom_1: true,
        WorkersInvolved: true,
        TimeInvolved: true,
        workerId: true,
        Worker: { select: { name: true, surname: true } },
        evalMetadata: true,
        Photos: true,
        sbStommeApprovedAt: true,
        sbStommeApprovedByUserId: true,
      },
    }),
  ]);
  const config = site.siteDiaryRecordsMap;
  return buildSbStommeDiary({
    projectName: site.name,
    siteDiaryRecordsMap:
      config && typeof config === "object" && !Array.isArray(config)
        ? config
        : null,
    analytics: analytics?.currentWeekProgress,
    records,
  });
}
