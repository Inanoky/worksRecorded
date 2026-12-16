import "server-only";
import { Prisma } from "@prisma/client";
import { normalizeForma2QuantityUnit } from "@/flows/default-construction/lib/forma2-quantities";
import { diaryMetadata } from "./diary-record";
import {
  type WorkerQuantityRecord,
  workerWorkMeasurement,
  workOccurrenceKey,
} from "./shared-work";

type Measurement = NonNullable<ReturnType<typeof workerWorkMeasurement>>;
export type QuantityReport = WorkerQuantityRecord & { userId?: string | null };

export type WorkQuantityBudget = {
  used: number;
  remaining: number;
  over: number;
  status: "available" | "near" | "full" | "over";
};

export function readWorkQuantityReports(
  tx: Prisma.TransactionClient,
  scope: { siteId: string; organizationId: string },
  {
    excludingId,
    positionId,
  }: { excludingId?: string; positionId?: string } = {},
) {
  const position = positionId
    ? { equals: positionId }
    : { not: Prisma.AnyNull };
  return tx.sitediaryrecords.findMany({
    where: {
      siteId: scope.siteId,
      organizationId: scope.organizationId,
      archivedAt: null,
      ...(excludingId ? { id: { not: excludingId } } : {}),
      OR: [
        {
          evalMetadata: {
            path: ["sbStommeWorkForm", "positionId"],
            ...position,
          },
        },
        {
          evalMetadata: {
            path: ["sbStommeManagement", "position", "positionId"],
            ...position,
          },
        },
      ],
    },
    select: {
      id: true,
      Date: true,
      Location: true,
      Amounts: true,
      Units: true,
      TimeInvolved: true,
      workerId: true,
      userId: true,
      evalMetadata: true,
    },
  });
}

function normalizedAmount(amount: number) {
  return Number(amount.toFixed(6));
}

function positionUnit(positionId: string, unit: string) {
  return JSON.stringify([positionId, normalizeForma2QuantityUnit(unit)]);
}

function workMeasurement(record: QuantityReport) {
  const workerMeasurement = workerWorkMeasurement(record);
  if (workerMeasurement) return { ...workerMeasurement, shared: true };

  const { management } = diaryMetadata(record);
  const { Date: date, Location, Amounts: quantity, Units: unit } = record;
  if (
    !management?.position ||
    (!record.userId && !record.workerId) ||
    !date ||
    !unit ||
    quantity === null ||
    !Number.isFinite(quantity) ||
    quantity <= 0
  )
    return null;

  return {
    position: management.position,
    date: date.toISOString().slice(0, 10),
    location: Location ?? "",
    quantity,
    unit,
    shared: false,
  };
}

export function workQuantityUsage(
  records: QuantityReport[],
  documentId: string,
) {
  const occurrences = new Set<string>();
  const totals = new Map<string, number>();
  for (const record of records) {
    const measurement = workMeasurement(record);
    if (!measurement || measurement.position.documentId !== documentId)
      continue;
    if (measurement.shared && measurement.location.trim()) {
      const occurrence = workOccurrenceKey(measurement);
      if (occurrences.has(occurrence)) continue;
      occurrences.add(occurrence);
    }
    const key = positionUnit(measurement.position.positionId, measurement.unit);
    totals.set(key, (totals.get(key) ?? 0) + measurement.quantity);
  }

  return {
    occurrences,
    budgetFor(
      positionId: string,
      unit: string,
      planned: number | null,
    ): WorkQuantityBudget | null {
      if (planned === null || !Number.isFinite(planned) || planned < 0)
        return null;
      const used = normalizedAmount(
        totals.get(positionUnit(positionId, unit)) ?? 0,
      );
      const difference = normalizedAmount(planned - used);
      const remaining = Math.max(0, difference);
      return {
        used,
        remaining,
        over: Math.max(0, -difference),
        status:
          difference < 0
            ? "over"
            : difference === 0
              ? "full"
              : remaining <= normalizedAmount(planned / 10)
                ? "near"
                : "available",
      };
    },
  };
}

export function fitsWorkQuantityBudget(
  budget: WorkQuantityBudget | null,
  occurrences: ReadonlySet<string>,
  work: Measurement & { shared: boolean },
  previous?: QuantityReport | null,
) {
  if (!budget || normalizedAmount(work.quantity - budget.remaining) <= 0)
    return true;
  if (
    work.shared &&
    work.location.trim() &&
    occurrences.has(workOccurrenceKey(work))
  )
    return true;

  const original = previous ? workMeasurement(previous) : null;
  return Boolean(
    original &&
      original.position.documentId === work.position.documentId &&
      positionUnit(original.position.positionId, original.unit) ===
        positionUnit(work.position.positionId, work.unit) &&
      original.quantity >= work.quantity &&
      (!original.shared || !occurrences.has(workOccurrenceKey(original))),
  );
}
