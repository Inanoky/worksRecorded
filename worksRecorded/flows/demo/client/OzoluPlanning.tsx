import { ChartGantt, Layers } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { GanttChart } from "@/flows/default-construction/planner/GanttChart";
import VisualView from "@/flows/default-construction/visual/VisualView";
import { invalidateVisualPlanningClientCache } from "@/flows/default-construction/visual/visual-client-cache";
import { DEMO_SITE_ID } from "../constants";
import { openPlanningTab, usePlanningTab } from "./navigation";
import {
	day,
	iso,
	type Links,
	type ScheduleEdit,
	schedule,
	type Task,
	tasksOf,
} from "./schedule";
import { type LocalData, saveLocal } from "./store";

function apply(edit: ScheduleEdit) {
	const next = saveLocal((draft) => {
		draft.planLinks ??= {};
		schedule(tasksOf(draft), draft.planLinks, edit);
	});
	invalidateVisualPlanningClientCache(DEMO_SITE_ID);
	const changed = tasksOf(next).find((t) => t.id === edit.id);
	if (changed && changed.startDate !== edit.startDate)
		toast.info("Sākums pielāgots iepriekšējā darba beigām.");
}
const dateLabel = (date: string) => `${date.slice(8)}.${date.slice(5, 7)}.`;
function TaskEditor({
	task,
	tasks,
	links,
	close,
}: {
	task: Task;
	tasks: Task[];
	links: Links;
	close: () => void;
}) {
	const [before, setBefore] = useState(() =>
		(links[task.id] ?? []).filter((id) => tasks.some((t) => t.id === id)),
	);
	const [error, setError] = useState("");
	const [start, setStart] = useState(task.startDate);
	const [end, setEnd] = useState(task.endDate);
	const minStart = Math.max(
		...tasks
			.filter((t) => before.includes(t.id))
			.map((t) => day(t.endDate) + 1),
	);
	return (
		<Dialog
			open
			onOpenChange={(open) => {
				if (!open) close();
			}}
		>
			<DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-xl">
				<DialogTitle className="pr-5">{task.work}</DialogTitle>
				<DialogDescription>
					{task.location} · Darba termiņš un saites
				</DialogDescription>
				<form
					className="space-y-4"
					onSubmit={(event) => {
						event.preventDefault();
						try {
							apply({
								id: task.id,
								version: task.version,
								startDate: start,
								endDate: end,
								predecessors: before,
							});
							close();
						} catch (e) {
							setError(
								e instanceof Error ? e.message : "Neizdevās saglabāt izmaiņas.",
							);
						}
					}}
				>
					<div className="grid grid-cols-2 gap-3">
						<div>
							<label className="text-sm" htmlFor="plan-start">
								Sākums
							</label>
							<Input
								required
								type="date"
								id="plan-start"
								value={start}
								onChange={(e) => setStart(e.target.value)}
							/>
						</div>
						<div>
							<label className="text-sm" htmlFor="plan-end">
								Beigas
							</label>
							<Input
								required
								type="date"
								id="plan-end"
								value={end}
								min={start}
								onChange={(e) => setEnd(e.target.value)}
							/>
						</div>
					</div>
					<fieldset className="space-y-2">
						<legend className="text-sm font-semibold">
							Iepriekšējie darbi
						</legend>
						<p className="text-xs text-muted-foreground">
							Darbu var sākt nākamajā dienā pēc visu izvēlēto darbu beigām.
							Saistītie darbi vajadzības gadījumā pārbīdās, saglabājot ilgumu.
						</p>
						{minStart > day(start) && (
							<p className="text-sm font-medium text-amber-700">
								Sākums pārcelsies uz {dateLabel(iso(minStart))}
							</p>
						)}
						<div className="max-h-60 divide-y overflow-auto rounded-md border">
							{tasks
								.filter((t) => t.id !== task.id)
								.map((t) => (
									<div
										key={t.id}
										className="flex items-center gap-3 px-3 py-2 text-sm"
									>
										<Checkbox
											className="size-4 shrink-0"
											id={`pred-${t.id}`}
											checked={before.includes(t.id)}
											onCheckedChange={(v) => {
												setError("");
												setBefore(
													v === true
														? [...before, t.id]
														: before.filter((id) => id !== t.id),
												);
											}}
										/>
										<label
											className="flex-1 cursor-pointer"
											htmlFor={`pred-${t.id}`}
										>
											{t.work} · {t.location}
										</label>
										<span className="text-xs text-muted-foreground">
											{dateLabel(t.endDate)}
										</span>
									</div>
								))}
						</div>
					</fieldset>
					{error && (
						<p role="alert" className="text-sm text-destructive">
							{error}
						</p>
					)}
					<DialogFooter>
						<Button type="button" variant="outline" onClick={close}>
							Atcelt
						</Button>
						<Button type="submit">Saglabāt</Button>
					</DialogFooter>
				</form>
			</DialogContent>
		</Dialog>
	);
}

function Gantt({ data, active }: { data: LocalData; active: boolean }) {
	const tasks = tasksOf(data);
	const links = data.planLinks ?? {};
	const [edit, setEdit] = useState<Task | null>(null);
	return (
		<>
			<GanttChart
				tasks={tasks}
				links={links}
				onCommit={apply}
				onOpen={setEdit}
				active={active}
			/>
			{active && edit && (
				<TaskEditor
					task={edit}
					tasks={tasks}
					links={links}
					close={() => setEdit(null)}
				/>
			)}
		</>
	);
}

export function OzoluPlanning({
	data,
	active,
}: {
	data: LocalData;
	active: boolean;
}) {
	const tab = usePlanningTab();
	const [lastTab, setLastTab] = useState("drawings");
	const chart = (tab ?? lastTab) === "gantt";
	useEffect(() => {
		if (tab) setLastTab(tab);
	}, [tab]);

	return (
		<div className="min-w-0 space-y-3">
			<div className="flex flex-wrap items-center justify-between gap-2">
				<h1 className="text-2xl font-semibold tracking-tight">Plānošana</h1>
				<div className="inline-flex gap-1 rounded-lg bg-muted p-1">
					<Button
						size="sm"
						variant={!chart ? "outline" : "ghost"}
						aria-pressed={!chart}
						onClick={() => chart && openPlanningTab(false)}
					>
						<Layers />
						Rasējumi
					</Button>
					<Button
						size="sm"
						variant={chart ? "outline" : "ghost"}
						aria-pressed={chart}
						onClick={() => !chart && openPlanningTab(true)}
					>
						<ChartGantt />
						Ganta diagramma
					</Button>
				</div>
			</div>
			<div hidden={chart} inert={chart}>
				<VisualView
					pageTitle="Rasējumi"
					siteId={DEMO_SITE_ID}
					active={active && !chart}
					overlayOpacityScale={0.24}
					preload
				/>
			</div>
			{chart && <Gantt data={data} active={active} />}
		</div>
	);
}
