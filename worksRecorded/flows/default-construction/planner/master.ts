import {
	type VisualPlanProgress,
	type VisualPlanProgressEntry,
	visualPlanDeadlineStatus,
} from "../visual/planning-model";
import { planMatchKey } from "./model";
import { day, iso, type ScheduleEdit, schedule, type Task } from "./schedule";

export type GanttTask = Task & {
	siteId: string;
	drawingId: string | null;
	quantity: number;
	unit: string;
	category: string;
	contact: string | null;
	crew: string | null;
	resourceId: string | null;
	predecessors: string[];
	progress: VisualPlanProgress;
};
export type GanttSite = { id: string; name: string };
export type GanttData = {
	sites: GanttSite[];
	tasks: GanttTask[];
	today: string;
};
export type GanttEdit = {
	siteId: string;
	edit: ScheduleEdit;
	versions: Record<string, number>;
};
export type FinishEdit = {
	siteId: string;
	planId: string;
	date: string;
	percent: number;
	entry?: Pick<VisualPlanProgressEntry, "id" | "version">;
};
export type GanttChange =
	| ({ kind: "schedule" } & GanttEdit)
	| ({ kind: "progress" } & FinishEdit);

export const dateLabel = (date: string) =>
	`${date.slice(8)}.${date.slice(5, 7)}.`;
export const actualStart = (task: GanttTask) =>
	task.progress.actualStartDate ??
	[task.progress.manualStartedOn, task.progress.journalStartedOn]
		.filter((d): d is string => !!d)
		.sort()[0];
export const completed = (task: GanttTask) =>
	task.progress.status === "completed";
export const assignment = (task: GanttTask) =>
	task.crew || task.contact || "Bez norīkojuma";
export function visibleSites(
	data: GanttData,
	showAll: boolean,
	pins: string[],
	selected: string[],
) {
	const cutoff = iso(day(data.today) - 14);
	const active = new Set(
		data.tasks
			.filter(
				(t) =>
					!completed(t) ||
					!t.progress.completedOn ||
					t.progress.completedOn >= cutoff,
			)
			.map((t) => t.siteId),
	);
	return data.sites.filter((s) =>
		selected.length
			? selected.includes(s.id)
			: showAll || pins.includes(s.id) || active.has(s.id),
	);
}
export function collisions(tasks: GanttTask[]) {
	const byResource = new Map<string, GanttTask[]>();
	const conflicts = new Map<string, Set<string>>();
	for (const task of tasks) {
		if (!task.resourceId || completed(task)) continue;
		const group = byResource.get(task.resourceId) ?? [];
		for (const other of group) {
			if (
				task.siteId === other.siteId ||
				task.startDate > other.endDate ||
				task.endDate < other.startDate
			)
				continue;
			for (const [a, b] of [
				[task, other],
				[other, task],
			]) {
				const hits = conflicts.get(a.id) ?? new Set<string>();
				hits.add(b.siteId);
				conflicts.set(a.id, hits);
			}
		}
		group.push(task);
		byResource.set(task.resourceId, group);
	}
	return conflicts;
}

export function changeFor(
	tasks: GanttTask[],
	siteId: string,
	edit: ScheduleEdit,
): GanttEdit & { kind: "schedule" } {
	return {
		kind: "schedule",
		siteId,
		edit,
		versions: Object.fromEntries(
			tasks.filter((t) => t.siteId === siteId).map((t) => [t.id, t.version]),
		),
	};
}

export function reschedule(data: GanttData, change: GanttEdit) {
	const { siteId, edit, versions } = change;
	const tasks = data.tasks.filter((t) => t.siteId === siteId);
	if (
		!tasks.length ||
		tasks.length !== Object.keys(versions).length ||
		tasks.some((t) => t.version !== versions[t.id])
	)
		throw Error("Grafiks ir mainījies. Atjaunojiet datus.");
	const links = Object.fromEntries(tasks.map((t) => [t.id, t.predecessors]));
	const next = tasks.map((t) => ({ ...t }));
	schedule(next, links, edit);
	const changed = new Map<string, GanttTask>();
	for (const [i, t] of next.entries()) {
		if (t.version === tasks[i].version) continue;
		if (completed(t)) throw Error("Pabeigta darba termiņu nevar mainīt.");
		if (
			next.some(
				(o) =>
					o.id !== t.id &&
					o.startDate <= t.endDate &&
					o.endDate >= t.startDate &&
					planMatchKey(t.work, t.location, t.unit) ===
						planMatchKey(o.work, o.location, o.unit),
			)
		)
			throw Error("Šis darbs šajā vietā jau ieplānots izvēlētajā laikā.");
		const status =
			data.today > t.endDate
				? "overdue"
				: t.startDate > data.today &&
						!actualStart(t) &&
						!t.progress.progressPercent
					? "scheduled"
					: "active";
		changed.set(t.id, {
			...t,
			predecessors: links[t.id],
			progress: { ...t.progress, status },
		});
	}
	return { ...data, tasks: data.tasks.map((t) => changed.get(t.id) ?? t) };
}

export function statusOf(task: GanttTask) {
	return visualPlanDeadlineStatus(task);
}

export function periods(tasks: GanttTask[]) {
	type Tone = "completed" | "overdue" | "plan";
	const changes = new Map<number, Record<Tone, number>>();
	for (const task of tasks) {
		const tone = completed(task)
			? "completed"
			: statusOf(task) === "overdue"
				? "overdue"
				: "plan";
		for (const [date, delta] of [
			[day(task.startDate), 1],
			[day(task.endDate) + 1, -1],
		]) {
			const event = changes.get(date) ?? { completed: 0, overdue: 0, plan: 0 };
			event[tone] += delta;
			changes.set(date, event);
		}
	}
	const merged: { from: number; to: number; tone: Tone }[] = [];
	const totals = { completed: 0, overdue: 0, plan: 0 };
	const dates = [...changes.keys()].sort((a, b) => a - b);
	for (const [i, from] of dates.entries()) {
		const change = changes.get(from);
		if (!change || i === dates.length - 1) break;
		totals.completed += change.completed;
		totals.overdue += change.overdue;
		totals.plan += change.plan;
		const tone = totals.plan
			? "plan"
			: totals.overdue
				? "overdue"
				: totals.completed
					? "completed"
					: null;
		if (!tone) continue;
		const to = dates[i + 1] - 1,
			last = merged.at(-1);
		if (last && last.to + 1 === from && last.tone === tone) last.to = to;
		else merged.push({ from, to, tone });
	}
	return merged;
}
