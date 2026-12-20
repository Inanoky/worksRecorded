import {
  getForma2QuantityComparison,
  getForma2QuantityExclusion,
  normalizeForma2QuantityUnit,
} from "@/flows/default-construction/lib/forma2-quantities";
import type { DiaryEdit } from "./diary-edit-history";
import type { WorkQuantityBudget } from "./work-quantity-budget";

export type DiaryTask = {
  id: string;
  code: string;
  name: string;
  unit: string;
  plannedQuantity: number | null;
  hoursPerUnit: number | null;
  quantityBudget?: WorkQuantityBudget | null;
};

export type DiaryEntry = {
  id: string;
  number: number;
  date: string | null;
  work: string | null;
  taskId: string | null;
  location: string | null;
  workerName: string | null;
  crewCount: number | null;
  minutes: number | null;
  quantity: number | null;
  unit: string | null;
  status: "historical" | "pending" | "approved";
  sharedQuantity: boolean;
  quantityShare?: number;
  editedAt?: string;
  editHistory?: DiaryEdit[];
  photoUrls?: string[];
  comments?: string;
  weather?: string;
  revision?: string;
};

export type DiarySnapshot = {
  projectName: string;
  tasks: DiaryTask[];
  entries: DiaryEntry[];
};

export type DiaryPeriod = { from: string; through: string };

export function entriesInPeriod(
  entries: DiaryEntry[],
  { from, through }: DiaryPeriod,
) {
  if (!from && !through) return entries;
  return entries.filter(
    ({ date }) =>
      date !== null && (!from || date >= from) && (!through || date <= through),
  );
}

export function sumEntryMinutes(
  entries: DiaryEntry[],
  status: DiaryEntry["status"],
) {
  let total: number | null = null;
  for (const entry of entries) {
    if (entry.status === status && entry.minutes !== null)
      total = (total ?? 0) + entry.minutes;
  }
  return total;
}

export function attributedWorkQuantity(entry: DiaryEntry) {
  return entry.quantityShare ?? (entry.sharedQuantity ? null : entry.quantity);
}

export function approvedWorkQuantity(entry: DiaryEntry, task: DiaryTask) {
  const quantity = attributedWorkQuantity(entry);
  return entry.status === "approved" &&
    quantity !== null &&
    quantity > 0 &&
    !getForma2QuantityExclusion(quantity, entry.unit ?? "", task.unit)
    ? quantity
    : null;
}

function measuredWork(task: DiaryTask, entries: DiaryEntry[]) {
  if (task.hoursPerUnit === null) return null;
  let quantity = 0;
  let minutes = 0;
  let entryCount = 0;

  for (const entry of entries) {
    const share = approvedWorkQuantity(entry, task);
    if (share === null || entry.minutes === null) continue;
    quantity += share;
    minutes += entry.minutes;
    entryCount += 1;
  }
  return entryCount > 0
    ? {
        quantity,
        minutes,
        normMinutes: quantity * task.hoursPerUnit * 60,
        entryCount,
      }
    : null;
}

export function summarizeProjectProgress({ tasks, entries }: DiarySnapshot) {
  const planned = new Map(
    tasks
      .filter(
        (task) =>
          task.plannedQuantity !== null && normalizeForma2QuantityUnit(task.unit),
      )
      .map((task) => [task.id, task]),
  );
  const quantities = new Map<string, number>();
  const workEntries = entries.filter((entry) => entry.work?.trim());
  let latestEntryDate: string | null = null;
  let pendingCount = 0;

  for (const entry of workEntries) {
    if (entry.date && (!latestEntryDate || entry.date > latestEntryDate))
      latestEntryDate = entry.date;
    if (entry.status === "pending") pendingCount += 1;

    const task = entry.taskId ? planned.get(entry.taskId) : undefined;
    if (!task) continue;
    const quantity = approvedWorkQuantity(entry, task);
    if (quantity !== null)
      quantities.set(task.id, (quantities.get(task.id) ?? 0) + quantity);
  }

  let finishedPositions = 0;
  for (const [taskId, quantity] of quantities) {
    const contract = planned.get(taskId)?.plannedQuantity ?? null;
    if (getForma2QuantityComparison(quantity, contract) !== "below")
      finishedPositions += 1;
  }

  return {
    latestEntryDate,
    entryCount: workEntries.length,
    approvedMinutes: sumEntryMinutes(workEntries, "approved"),
    pendingCount,
    plannedPositions: planned.size,
    finishedPositions,
    startedPositions: quantities.size - finishedPositions,
  };
}

export function summarizeDiaryTasks(tasks: DiaryTask[], entries: DiaryEntry[]) {
  const entriesByTask = new Map<string, DiaryEntry[]>();
  for (const entry of entries) {
    if (!entry.taskId) continue;
    const taskEntries = entriesByTask.get(entry.taskId) ?? [];
    taskEntries.push(entry);
    entriesByTask.set(entry.taskId, taskEntries);
  }

  return tasks.map((task) => {
    const taskEntries = entriesByTask.get(task.id) ?? [];
    return {
      ...task,
      entries: taskEntries,
      approvedMinutes: sumEntryMinutes(taskEntries, "approved"),
      pendingMinutes: sumEntryMinutes(taskEntries, "pending"),
      historicalEntries: taskEntries.filter(
        (entry) => entry.status === "historical",
      ).length,
      measured: measuredWork(task, taskEntries),
    };
  });
}
