import type { VisualPlan } from "@/flows/default-construction/visual/planning-model";
import type { LocalData } from "./store";

export type Task = Pick<
	VisualPlan,
	| "id"
	| "work"
	| "location"
	| "startDate"
	| "endDate"
	| "version"
	| "archivedAt"
>;
export type Links = Record<string, string[]>;
export type ScheduleEdit = Pick<
	Task,
	"id" | "startDate" | "endDate" | "version"
> & { predecessors?: string[] };

const ms = 86400000;
export const day = (date: string) => Date.parse(`${date}T00:00:00Z`) / ms;
export const iso = (value: number) =>
	new Date(value * ms).toISOString().slice(0, 10);

export function tasksOf(data: LocalData): Task[] {
	return data.snapshot.drawings
		.flatMap(
			(drawing: { planning: { plans: Task[] } }) => drawing.planning.plans,
		)
		.filter((task: Task) => !task.archivedAt);
}

export function schedule(tasks: Task[], links: Links, edit?: ScheduleEdit) {
	const byId = new Map(tasks.map((t) => [t.id, { ...t }]));
	const dependencies = { ...links };
	if (edit) {
		const current = byId.get(edit.id);
		if (!current || current.version !== edit.version)
			throw Error("Darbs mainījies. Atveriet to vēlreiz.");
		const start = day(edit.startDate),
			end = day(edit.endDate);
		if (
			!Number.isInteger(start) ||
			!Number.isInteger(end) ||
			start > end ||
			iso(start) !== edit.startDate ||
			iso(end) !== edit.endDate
		)
			throw Error("Pārbaudiet darba sākuma un beigu datumus.");
		if (edit.predecessors) {
			if (edit.predecessors.some((id) => !byId.has(id)))
				throw Error("Saistītais darbs nav atrasts.");
			dependencies[edit.id] = [...new Set(edit.predecessors)];
		}
	}
	const done = new Set<string>(),
		visiting = new Set<string>();
	function visit(task: Task) {
		if (done.has(task.id)) return;
		if (visiting.has(task.id))
			throw Error("Šī saite izveidotu ciklu. Izvēlieties citu darbu.");
		visiting.add(task.id);
		let earliest = -Infinity;
		for (const id of dependencies[task.id] ?? []) {
			const prev = byId.get(id);
			if (!prev) continue;
			visit(prev);
			earliest = Math.max(earliest, day(prev.endDate) + 1);
		}
		const requested = edit?.id === task.id ? edit : task;
		const start = day(requested.startDate);
		const nextStart = Math.max(earliest, start);
		const nextEnd = nextStart + day(requested.endDate) - start;
		if (nextEnd > day("9999-12-31")) throw Error("Pārāk vēls beigu datums.");
		if (
			nextStart !== day(task.startDate) ||
			nextEnd !== day(task.endDate) ||
			requested !== task
		) {
			task.startDate = iso(nextStart);
			task.endDate = iso(nextEnd);
			task.version++;
		}
		visiting.delete(task.id);
		done.add(task.id);
	}
	for (const task of byId.values()) visit(task);
	if (edit?.predecessors) links[edit.id] = dependencies[edit.id];
	for (const task of tasks) {
		const planned = byId.get(task.id);
		if (planned && task.version !== planned.version) {
			task.startDate = planned.startDate;
			task.endDate = planned.endDate;
			task.version = planned.version;
		}
	}
}
