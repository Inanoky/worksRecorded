import { getForma2QuantityExclusion } from "@/flows/default-construction/lib/forma2-quantities";

export type DiaryTask = {
  id: string;
  code: string;
  name: string;
  unit: string;
  plannedQuantity: number | null;
  hoursPerUnit: number | null;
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

function measuredWork(task: DiaryTask, entries: DiaryEntry[]) {
  if (task.hoursPerUnit === null) return null;
  let quantity = 0;
  let minutes = 0;
  let entryCount = 0;

  for (const entry of entries) {
    if (
      entry.status !== "approved" ||
      entry.minutes === null ||
      entry.sharedQuantity ||
      entry.quantity === null ||
      entry.quantity <= 0 ||
      getForma2QuantityExclusion(entry.quantity, entry.unit ?? "", task.unit)
    )
      continue;
    quantity += entry.quantity;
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
