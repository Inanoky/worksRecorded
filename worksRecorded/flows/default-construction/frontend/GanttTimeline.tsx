import {
	Check,
	ChevronDown,
	ChevronRight,
	Pin,
	TriangleAlert,
} from "lucide-react";
import { cn } from "@/lib/utils/utils";
import { GanttChart, type GanttSection } from "../planner/GanttChart";
import {
	actualStart,
	assignment,
	changeFor,
	completed,
	dateLabel,
	type GanttChange,
	type GanttData,
	type GanttTask,
	periods,
	reschedule,
	statusOf,
} from "../planner/master";
import { iso, type ScheduleEdit } from "../planner/schedule";
import {
	visualPlanDisplayPercent,
	visualPlanStatusLabels,
} from "../visual/planning-model";

type Group = { id: string; name: string; tasks: GanttTask[] };
type Props = {
	data: GanttData;
	rows: Group[];
	names: Map<string, string>;
	conflicts: Map<string, Set<string>>;
	expanded: string[];
	pins: string[];
	crew: boolean;
	jump: { id: number; dir: number };
	busy: boolean;
	active: boolean;
	onPin: (id: string) => void;
	onToggle: (id: string) => void;
	onSave: (change: GanttChange) => void;
	onOpen: (task: GanttTask) => void;
	onEditing?: (value: boolean) => void;
	onError: (s: string) => void;
};
function shortName(task: GanttTask) {
	return task.category === "Citi darbi"
		? task.work
		: task.category
				.replace(" / betons", "")
				.replace(/^PEPI Trafo.*/i, "PEPI Trafo");
}
function range(t: GanttTask) {
	return (
		dateLabel(t.startDate) +
		(t.startDate !== t.endDate ? `–${dateLabel(t.endDate)}` : "")
	);
}
export function GanttTimeline({
	data,
	rows,
	names,
	conflicts,
	expanded,
	pins,
	crew,
	jump,
	busy,
	active,
	onPin,
	onToggle,
	onSave,
	onOpen,
	onEditing,
	onError,
}: Props) {
	const tasks = rows.flatMap((g) => g.tasks);
	const sections: GanttSection<GanttTask>[] = rows.map((group) => {
		const open = expanded.includes(group.id);
		return {
			id: group.id,
			tasks: group.tasks,
			expanded: open,
			label: (
				<div className="flex h-full items-center gap-1 px-2">
					<button
						type="button"
						className="flex h-full min-w-0 flex-1 items-center gap-1.5 text-left text-xs font-semibold hover:text-emerald-700"
						aria-expanded={open}
						title={group.name}
						onClick={() => onToggle(group.id)}
					>
						{open ? (
							<ChevronDown className="size-4 shrink-0" />
						) : (
							<ChevronRight className="size-4 shrink-0" />
						)}
						<span className="flex-1 truncate">{group.name}</span>
						{!open && group.tasks.some((t) => conflicts.has(t.id)) && (
							<TriangleAlert
								className="size-3.5 shrink-0 text-red-600"
								aria-label="Pārklājas"
							/>
						)}
						<span
							className="shrink-0 text-[11px] font-medium tabular-nums text-muted-foreground"
							title="Pabeigtie uzdevumi / visi uzdevumi"
						>
							{group.tasks.filter(completed).length} / {group.tasks.length}
						</span>
					</button>
					{!crew && (
						<button
							type="button"
							className="shrink-0 rounded p-1 text-muted-foreground hover:text-emerald-700 aria-pressed:text-emerald-700"
							aria-label={`Piespraust ${group.name}`}
							aria-pressed={pins.includes(group.id)}
							onClick={() => onPin(group.id)}
						>
							<Pin className="size-3.5" />
						</button>
					)}
				</div>
			),
			track: (items, from, unit) =>
				items.length ? (
					periods(items).map((s) => (
						<button
							type="button"
							key={s.from}
							title={`${group.name} · ${iso(s.from)} – ${iso(s.to)}`}
							aria-label={`${group.name} · ${iso(s.from)}`}
							onClick={() => onToggle(group.id)}
							className={cn(
								"absolute top-3.5 h-2.5 rounded-sm hover:brightness-90",
								s.tone === "completed"
									? "bg-emerald-500"
									: s.tone === "overdue"
										? "bg-amber-500"
										: "bg-sky-700",
							)}
							style={{
								left: (s.from - from) * unit + 1,
								width: Math.max(4, (s.to - s.from + 1) * unit - 2),
							}}
						/>
					))
				) : (
					<span className="sticky left-44 inline-block py-3 text-xs text-muted-foreground sm:left-76">
						Nav plānotu darbu
					</span>
				),
		};
	});
	function change(edit: ScheduleEdit) {
		const task = tasks.find((t) => t.id === edit.id);
		if (!task) throw Error("Darbs nav atrasts.");
		return changeFor(data.tasks, task.siteId, edit);
	}
	function details(t: GanttTask) {
		const done = completed(t),
			pct = visualPlanDisplayPercent(t.progress.progressPercent);
		const hits = conflicts.get(t.id);
		const status = statusOf(t);
		const start = actualStart(t),
			end = t.progress.completedOn;
		const quantity = `${t.quantity.toLocaleString("lv-LV", { maximumFractionDigits: 2 })} ${t.unit.replace("m2", "m²")}`;
		const title = [
			t.work,
			t.location,
			crew ? names.get(t.siteId) : assignment(t),
			quantity,
			`Plāns · ${range(t)}`,
			`Fakts · ${start ? dateLabel(start) : "—"} – ${end ? dateLabel(end) : "—"}`,
			visualPlanStatusLabels[status],
			hits
				? `Pārklājas · ${[...hits].map((id) => names.get(id)).join(", ")}`
				: "",
		]
			.filter(Boolean)
			.join("\n");
		return {
			locked: done,
			label: (
				<>
					{shortName(t)}
					<span className="font-normal text-muted-foreground">
						{" "}
						· {crew ? names.get(t.siteId) : quantity}
					</span>
				</>
			),
			title,
			actual:
				start || end
					? {
							start: start ?? end ?? t.startDate,
							end: end ?? start ?? t.startDate,
						}
					: undefined,
			progress: pct,
			warning: hits && (
				<TriangleAlert
					aria-label="Pārklājas"
					className="size-3.5 shrink-0 text-red-600"
				/>
			),
			action: (
				<div className="mr-2 flex items-center gap-1 text-xs">
					<span
						className={cn(
							"hidden w-8 text-right text-[11px] font-medium tabular-nums sm:block",
							done
								? "text-emerald-700"
								: status === "overdue"
									? "text-amber-700"
									: "text-muted-foreground",
						)}
						title={title}
					>
						{pct === null ? "—" : `${pct}%`}
					</span>
					{done ? (
						<Check
							aria-label={visualPlanStatusLabels[status]}
							className="size-5 p-0.5 text-emerald-700"
						/>
					) : (
						<button
							type="button"
							className="rounded border bg-background p-0.5 text-muted-foreground hover:border-emerald-700 hover:text-emerald-700"
							disabled={busy}
							aria-label={`Pabeigt · ${t.work}`}
							title="Atzīmēt kā pabeigtu šodien"
							onClick={() => {
								const entry = t.progress.manualUpdate;
								onSave({
									kind: "progress",
									planId: t.id,
									siteId: t.siteId,
									date: data.today,
									percent: 100,
									entry:
										entry?.date === data.today
											? { id: entry.id, version: entry.version }
											: undefined,
								});
							}}
						>
							<Check className="size-3.5" />
						</button>
					)}
				</div>
			),
		};
	}
	return (
		<GanttChart
			tasks={tasks}
			sections={sections}
			details={details}
			links={Object.fromEntries(tasks.map((t) => [t.id, t.predecessors]))}
			today={data.today}
			jump={jump}
			active={active}
			busy={busy}
			onOpen={onOpen}
			onError={onError}
			onEditing={onEditing}
			previewEdit={(edit) => reschedule(data, change(edit)).tasks}
			onCommit={(edit) => {
				const c = change(edit);
				reschedule(data, c);
				onSave(c);
				onError("");
			}}
		/>
	);
}
