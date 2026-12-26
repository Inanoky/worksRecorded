import {
	CalendarRange,
	ChartGantt,
	Layers,
	Link2,
	Minus,
	Plus,
} from "lucide-react";
import {
	type PointerEvent,
	useId,
	useLayoutEffect,
	useRef,
	useState,
} from "react";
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
import VisualView from "@/flows/default-construction/visual/VisualView";
import { invalidateVisualPlanningClientCache } from "@/flows/default-construction/visual/visual-client-cache";
import { cn } from "@/lib/utils/utils";
import { DEMO_SITE_ID } from "../constants";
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

type DragMode = "move" | "left" | "right";
type Drag = {
	task: Task;
	mode: DragMode;
	pointer: number;
	origin: number;
	offset: number;
};
function shift(task: Task, mode: DragMode, days: number): ScheduleEdit {
	const start = day(task.startDate),
		end = day(task.endDate);
	return {
		id: task.id,
		version: task.version,
		startDate: iso(
			mode === "move"
				? start + days
				: mode === "left"
					? Math.min(end, start + days)
					: start,
		),
		endDate: iso(
			mode === "move"
				? end + days
				: mode === "right"
					? Math.max(start, end + days)
					: end,
		),
	};
}
const zoomLevels = [5, 9, 14, 24, 32, 44, 60];
const dayZoom = zoomLevels.indexOf(32);
const weekZoom = zoomLevels.indexOf(9);
function Gantt({ data, active }: { data: LocalData; active: boolean }) {
	const tasks = tasksOf(data);
	const links = data.planLinks ?? {};
	const marker = useId();
	const [drag, setDrag] = useState<Drag | null>(null);
	const [edit, setEdit] = useState<Task | null>(null);
	const [level, setLevel] = useState(dayZoom);
	const viewport = useRef<HTMLDivElement>(null);
	const anchor = useRef<number | null>(null);
	const [windowStart, setWindowStart] = useState(0);
	const unit = zoomLevels[level];
	const step = unit < 20 ? 7 : 1;
	const zoom = unit * step;
	function changeScale(next: number) {
		if (drag || level === next || !viewport.current) return;
		anchor.current = viewport.current.scrollLeft / unit;
		setLevel(next);
	}
	useLayoutEffect(() => {
		if (anchor.current !== null && viewport.current) {
			viewport.current.scrollLeft = anchor.current * unit;
			setWindowStart(Math.floor(viewport.current.scrollLeft / zoom));
			anchor.current = null;
		}
	}, [unit, zoom]);
	if (!tasks.length)
		return (
			<p className="rounded-lg border p-8 text-sm">
				Pievienojiet darbu rasējuma plānā, lai tas parādītos grafikā.
			</p>
		);
	const from = Math.min(...tasks.map((t) => day(t.startDate))) - 2;
	const to = Math.max(...tasks.map((t) => day(t.endDate))) + 5;
	const days = to - from + 1;

	const count = Math.ceil(days / step);
	const width = count * zoom;
	const first =
		count > 500 ? Math.max(0, Math.min(count - 500, windowStart - 80)) : 0;
	const columns = Array.from(
		{ length: Math.min(count, 500) },
		(_, index) => index + first,
	);
	const row = 58;
	const preview = tasks.map((t) => ({ ...t }));
	if (
		drag?.offset &&
		tasks.some((t) => t.id === drag.task.id && t.version === drag.task.version)
	)
		schedule(preview, { ...links }, shift(drag.task, drag.mode, drag.offset));
	const bars = preview.map((t, i) => ({
		task: t,
		x: (day(t.startDate) - from) * unit + 1,
		y: i * row + row / 2,
		w: Math.max(14, (day(t.endDate) - day(t.startDate) + 1) * unit - 2),
	}));
	const positions = new Map(bars.map((b) => [b.task.id, b]));
	function commit(value: ScheduleEdit) {
		try {
			apply(value);
		} catch (e) {
			toast.error(
				e instanceof Error ? e.message : "Neizdevās saglabāt grafiku.",
			);
		}
	}
	function begin(
		e: PointerEvent<HTMLButtonElement>,
		task: Task,
		mode: DragMode,
	) {
		if (e.button !== 0 || drag) return;
		e.currentTarget.setPointerCapture(e.pointerId);
		setDrag({ task, mode, pointer: e.pointerId, origin: e.clientX, offset: 0 });
	}
	function controls(task: Task, mode: DragMode) {
		const name =
			mode === "move"
				? "Pārvietot"
				: mode === "left"
					? "Mainīt sākumu"
					: "Mainīt beigas";
		return {
			"aria-label": `${name} · ${task.work} · ${task.location}`,
			title: `${name} · ${task.startDate} – ${task.endDate}`,
			onPointerDown: (e: PointerEvent<HTMLButtonElement>) =>
				begin(e, task, mode),
			onPointerMove: (e: PointerEvent<HTMLButtonElement>) => {
				if (drag?.pointer === e.pointerId)
					setDrag({
						...drag,
						offset: Math.round((e.clientX - drag.origin) / unit),
					});
			},
			onPointerUp: (e: PointerEvent<HTMLButtonElement>) => {
				if (drag?.pointer !== e.pointerId) return;
				setDrag(null);
				const offset = Math.round((e.clientX - drag.origin) / unit);
				if (offset) commit(shift(drag.task, mode, offset));
				else if (mode === "move") setEdit(task);
			},
			onPointerCancel: () => setDrag(null),
			onLostPointerCapture: () => setDrag(null),
			onKeyDown: (e: React.KeyboardEvent<HTMLButtonElement>) => {
				if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
					e.preventDefault();
					commit(shift(task, mode, e.key === "ArrowLeft" ? -1 : 1));
				}
				if (e.key === "Enter" || e.key === " ") {
					e.preventDefault();
					setEdit(task);
				}
			},
		};
	}
	return (
		<div className="min-w-0 overflow-hidden rounded-xl border bg-background">
			<div className="flex flex-wrap items-center justify-between gap-2 p-4">
				<div>
					<h2 className="flex items-center gap-2 text-base font-semibold">
						<CalendarRange className="size-4 text-emerald-700" />
						Darbu grafiks · {tasks.length}
					</h2>
					<p className="mt-1 text-xs text-muted-foreground">
						Velciet joslu, lai pārvietotu darbu, vai tās malu, lai mainītu
						ilgumu. Darba nosaukums atver termiņus un saites.
					</p>
				</div>
				<div className="flex items-center gap-1">
					<Button
						type="button"
						size="icon"
						variant="outline"
						aria-label="Attālināt grafiku"
						title="Attālināt"
						disabled={level === 0 || !!drag}
						onClick={() => changeScale(level - 1)}
					>
						<Minus />
					</Button>
					<select
						aria-label="Grafika mērogs"
						className="h-9 rounded-md border bg-background px-2 text-sm"
						disabled={!!drag}
						value={step}
						onChange={(e) =>
							changeScale(e.target.value === "1" ? dayZoom : weekZoom)
						}
					>
						<option value="1">Dienas</option>
						<option value="7">Nedēļas</option>
					</select>
					<Button
						type="button"
						size="icon"
						variant="outline"
						aria-label="Pietuvināt grafiku"
						title="Pietuvināt"
						disabled={level === zoomLevels.length - 1 || !!drag}
						onClick={() => changeScale(level + 1)}
					>
						<Plus />
					</Button>
				</div>
			</div>
			<div
				className="relative max-h-[72dvh] overflow-auto border-t"
				ref={viewport}
				onScroll={(event) => {
					if (count <= 500) return;
					const left = Math.floor(event.currentTarget.scrollLeft / zoom);
					if (Math.abs(left - windowStart) > 40) setWindowStart(left);
				}}
			>
				<div className="flex w-max min-w-full items-start">
					<div className="sticky left-0 z-10 w-40 shrink-0 border-r bg-background shadow-sm sm:w-72">
						<div className="sticky top-0 z-10 flex h-12 items-center justify-between border-b bg-muted px-3 text-xs font-medium">
							Darbs<span className="hidden sm:inline">Saites</span>
						</div>
						{preview.map((task, i) => (
							<button
								type="button"
								key={task.id}
								onClick={() => setEdit(tasks[i])}
								style={{ height: row }}
								className="flex w-full items-center gap-2 border-b px-3 text-left text-xs hover:bg-muted"
							>
								<span className="min-w-0 flex-1">
									<span
										className="block truncate font-medium"
										title={task.work}
									>
										{task.work}
									</span>
									<span className="mt-1 block truncate text-muted-foreground">
										{task.location} · {dateLabel(task.startDate)} –{" "}
										{dateLabel(task.endDate)}
									</span>
								</span>
								<span className="flex items-center gap-1 text-emerald-700">
									<Link2 className="size-4" />
									{links[task.id]?.filter((id) => positions.has(id)).length ||
										""}
								</span>
							</button>
						))}
					</div>
					<div style={{ width }} className="relative flex-none">
						<div className="sticky top-0 z-[5] flex h-12 border-b bg-muted text-center text-xs">
							{columns.map((i) => {
								const d = new Date(`${iso(from + i * step)}T12:00:00Z`);
								return (
									<div
										key={iso(from + i * step)}
										className="absolute inset-y-0 flex flex-col justify-center border-r"
										style={{ left: i * zoom, width: zoom }}
										title={iso(from + i * step)}
									>
										<span className="text-[10px] text-muted-foreground">
											{d
												.toLocaleDateString("lv-LV", {
													month: "short",
													timeZone: "UTC",
												})
												.slice(0, 3)}
										</span>
										<strong>{d.getUTCDate()}</strong>
									</div>
								);
							})}
						</div>
						<div
							className="relative isolate overflow-hidden"
							style={{ height: row * tasks.length }}
						>
							{columns.map((i) => (
								<div
									key={iso(from + i * step)}
									style={{ width: zoom, left: i * zoom }}
									className={cn(
										"absolute inset-y-0 border-r border-border/60",
										step === 1 &&
											[0, 6].includes(
												new Date(iso(from + i * step)).getUTCDay(),
											) &&
											"bg-muted/50",
									)}
								/>
							))}
							<svg
								className="pointer-events-none absolute inset-0 z-[1] text-emerald-700"
								aria-hidden="true"
								width={width}
								height={row * tasks.length}
							>
								<defs>
									<marker
										id={marker}
										markerWidth="5"
										markerHeight="6"
										refX="5"
										refY="3"
										orient="auto"
									>
										<path d="M0 0 L5 3 L0 6Z" fill="currentColor" />
									</marker>
								</defs>
								{bars.flatMap((b) =>
									(links[b.task.id] ?? []).map((id) => {
										const p = positions.get(id);
										if (!p) return null;
										const direction = p.y < b.y ? 1 : -1;
										const start = p.x + p.w,
											channel = b.y - direction * 23;
										return (
											<path
												key={id + b.task.id}
												d={`M${start} ${p.y} h6 V${channel} H${b.x - 8} V${b.y} H${b.x}`}
												fill="none"
												stroke="currentColor"
												strokeWidth="1.5"
												markerEnd={`url(#${marker})`}
											/>
										);
									}),
								)}
							</svg>
							{bars.map(({ task, x, w }, i) => (
								<div
									key={task.id}
									className="relative border-b"
									style={{ height: row }}
								>
									<div
										style={{ left: x, width: w }}
										className={cn(
											"absolute top-3.5 z-[2] flex h-[30px] select-none items-stretch rounded-md text-xs font-medium text-white shadow-sm",
											task.location === "1. stāvs"
												? "bg-emerald-700"
												: "bg-sky-700",
											drag?.task.id === task.id &&
												"ring-2 ring-emerald-500 ring-offset-2",
										)}
									>
										<button
											type="button"
											{...controls(tasks[i], "left")}
											className="w-2.5 max-w-[25%] shrink-0 touch-none cursor-ew-resize rounded-l-md bg-black/10 hover:bg-black/25"
										>
											<span className="mx-auto block h-3 w-px bg-white/80" />
										</button>
										<button
											type="button"
											{...controls(tasks[i], "move")}
											className="min-w-0 flex-1 touch-none cursor-grab truncate active:cursor-grabbing"
										>
											{w > 52
												? `${day(task.endDate) - day(task.startDate) + 1} d.`
												: ""}
										</button>
										<button
											type="button"
											{...controls(tasks[i], "right")}
											className="w-2.5 max-w-[25%] shrink-0 touch-none cursor-ew-resize rounded-r-md bg-black/10 hover:bg-black/25"
										>
											<span className="mx-auto block h-3 w-px bg-white/80" />
										</button>
									</div>
								</div>
							))}
						</div>
					</div>
				</div>
			</div>
			{active && edit && (
				<TaskEditor
					task={edit}
					tasks={tasks}
					links={links}
					close={() => setEdit(null)}
				/>
			)}
		</div>
	);
}

export function OzoluPlanning({
	data,
	active,
}: {
	data: LocalData;
	active: boolean;
}) {
	const [chart, setChart] = useState(false);

	return (
		<div className="min-w-0 space-y-3">
			<div className="flex flex-wrap items-center justify-between gap-2">
				<h1 className="text-2xl font-semibold tracking-tight">Plānošana</h1>
				<div className="inline-flex gap-1 rounded-lg bg-muted p-1">
					<Button
						size="sm"
						variant={!chart ? "outline" : "ghost"}
						aria-pressed={!chart}
						onClick={() => {
							setChart(false);
						}}
					>
						<Layers />
						Rasējumi
					</Button>
					<Button
						size="sm"
						variant={chart ? "outline" : "ghost"}
						aria-pressed={chart}
						onClick={() => setChart(true)}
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
