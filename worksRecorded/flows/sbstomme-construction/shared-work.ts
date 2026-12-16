import { normalizeForma2QuantityUnit } from "@/flows/default-construction/lib/forma2-quantities";
import {
  type DiaryPosition,
  type DiaryReviewMetadata,
  diaryMetadata,
} from "./diary-record";

type WorkMeasurement = {
  position: DiaryPosition;
  date: string;
  location: string;
  quantity: number;
  unit: string;
};

export type WorkerQuantityRecord = DiaryReviewMetadata & {
  id: string;
  Date: Date | null;
  Location: string | null;
  Amounts: number | null;
  Units: string | null;
  TimeInvolved: number | null;
  workerId: string | null;
};

export function workOccurrenceKey(measurement: WorkMeasurement) {
  return JSON.stringify([
    measurement.position.documentId,
    measurement.position.positionId,
    measurement.date,
    measurement.location.trim().replace(/\s+/gu, " ").toLocaleLowerCase("lv"),
    normalizeForma2QuantityUnit(measurement.unit),
    measurement.quantity,
  ]);
}

export function workerWorkMeasurement(
  record: WorkerQuantityRecord,
): WorkMeasurement | null {
  const { form, management } = diaryMetadata(record);
  const position =
    management?.position === undefined ? form : management.position;
  const quantity = record.Amounts;
  if (
    !form ||
    !position ||
    !record.workerId ||
    !record.Date ||
    !record.Units ||
    quantity === null ||
    !Number.isFinite(quantity) ||
    quantity <= 0
  )
    return null;
  return {
    position,
    date: record.Date.toISOString().slice(0, 10),
    location: record.Location ?? "",
    quantity,
    unit: record.Units,
  };
}

export function sharedWorkerQuantities(records: WorkerQuantityRecord[]) {
  const groups = new Map<
    string,
    { id: string; quantity: number; hours: number }[]
  >();
  for (const record of records) {
    const measurement = workerWorkMeasurement(record);
    if (!measurement?.location.trim()) continue;
    const key = workOccurrenceKey(measurement);
    const group = groups.get(key) ?? [];
    const hours = record.TimeInvolved ?? 0;
    group.push({
      id: record.id,
      quantity: measurement.quantity,
      hours: Number.isFinite(hours) ? Math.max(0, hours) : 0,
    });
    groups.set(key, group);
  }

  const shares = new Map<string, number>();
  for (const group of groups.values()) {
    if (group.length < 2) continue;
    const totalHours = group.reduce((sum, record) => sum + record.hours, 0);
    for (const record of group) {
      const proportion =
        totalHours > 0 ? record.hours / totalHours : 1 / group.length;
      shares.set(record.id, record.quantity * proportion);
    }
  }
  return shares;
}
