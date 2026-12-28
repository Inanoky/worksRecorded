"use client";

import {
	CalendarRange,
	ChevronLeft,
	ChevronRight,
	Link2,
	Minus,
	Plus,
} from "lucide-react";
import {
	type CSSProperties,
	type PointerEvent,
	type ReactNode,
	useCallback,
	useId,
	useLayoutEffect,
	useRef,
	useState,
} from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils/utils";
import {
	day,
	iso,
	type Links,
	type ScheduleEdit,
	schedule,
	type Task,
} from "./schedule";

export type GanttSection<T extends Task> = {
	id: string;
	tasks: T[];
	expanded: boolean;
	label: ReactNode;
	track: (tasks: T[], from: number, unit: number) => ReactNode;
};
type Details = {
	label: ReactNode;
	title: string;
	locked: boolean;
	action: ReactNode;
	actual?: { start: string; end: string };
	progress: number | null;
	warning?: ReactNode;
};
type Props<T extends Task> = {
	tasks: T[];
	links: Links;
	onCommit: (edit: ScheduleEdit) => void;
	onOpen: (task: T) => void;
	active: boolean;
	sections?: GanttSection<T>[];
	details?: (task: T) => Details;
	today?: string;
	busy?: boolean;
	onEditing?: (value: boolean) => void;
	onError?: (text: string) => void;
	previewEdit?: (edit: ScheduleEdit) => T[];
};
const dateLabel = (date: string) => `${date.slice(8)}.${date.slice(5, 7)}.`;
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
const zoomLevels = [3, 5, 9, 14, 24, 32, 44, 60];
const dayZoom = zoomLevels.indexOf(32);
const weekZoom = zoomLevels.indexOf(9);
export function GanttChart<T extends Task>({
	tasks,
	links,
	onCommit,
	onOpen,
	active,
	sections,
	details,
	today,
	busy,
	onEditing,
	onError,
	previewEdit,
}: Props<T>) {
	const marker = useId();
	const [drag, setDrag] = useState<Drag | null>(null);

	const [level, setLevel] = useState(dayZoom);
	const viewport = useRef<HTMLDivElement>(null);
	const scrollbar = useRef<HTMLInputElement>(null);
	const viewportId = useId();
	const labels = useRef<HTMLDivElement>(null);
	const anchor = useRef<number | null>(null);
	const [windowStart, setWindowStart] = useState(0);
	const [available, setAvailable] = useState(0);
	const grouped = !!sections;
	useLayoutEffect(() => {
		const el = viewport.current;
		if (!el || !active || !grouped) return;
		function resize() {
			if (el?.clientWidth)
				setAvailable(el.clientWidth - (labels.current?.offsetWidth ?? 0));
		}
		resize();
		const observer = new ResizeObserver(resize);
		observer.observe(el);
		if (labels.current) observer.observe(labels.current);
		return () => observer.disconnect();
	}, [active, grouped]);
	const unit = zoomLevels[level];
	const step = level === 0 ? 30 : unit < 20 ? 7 : 1;
	const zoom = unit * step;
	function changeScale(next: number) {
		if (drag || level === next || !viewport.current) return;
		anchor.current =
			from + (viewport.current.scrollLeft + available / 2) / unit;
		setLevel(next);
	}
	const now = today ? day(today) : undefined;
	const info = new Map(tasks.map((t) => [t.id, details?.(t)]));
	const actual = Array.from(info.values()).flatMap((d) =>
		d?.actual ? [day(d.actual.start), day(d.actual.end)] : [],
	);
	const start = Math.min(
		...tasks.map((t) => day(t.startDate)),
		...actual,
		now ?? Infinity,
	);
	const end = Math.max(
		...tasks.map((t) => day(t.endDate)),
		...actual,
		now ?? -Infinity,
	);
	const firstDay = Number.isFinite(start) ? start - 2 : 0;
	const scheduleEnd = Number.isFinite(end) ? end + 5 : firstDay + 7;
	const lastDay = Math.max(
		scheduleEnd,
		firstDay + Math.ceil(available / unit) - 1,
	);
	const month = new Date(firstDay * 86400000);
	const monthStart = (offset: number) =>
		Date.UTC(month.getUTCFullYear(), month.getUTCMonth() + offset, 1) /
		86400000;
	const from = step === 30 ? monthStart(0) : firstDay;
	const lastMonth = new Date(lastDay * 86400000);
	const count =
		step === 30
			? (lastMonth.getUTCFullYear() - month.getUTCFullYear()) * 12 +
				lastMonth.getUTCMonth() -
				month.getUTCMonth() +
				1
			: Math.ceil((lastDay - from + 1) / step);
	const boundary = (i: number) =>
		step === 30 ? monthStart(i) : from + i * step;
	const width =
		grouped && (scheduleEnd - from + 1) * unit <= available
			? available
			: (boundary(count) - from) * unit;
	const maximum = Math.max(0, width - available);
	const syncScrollbar = useCallback(
		(el: HTMLDivElement) => {
			const bar = scrollbar.current;
			if (!bar || available <= 0) return;
			const left = Math.max(0, Math.min(maximum, el.scrollLeft));
			const value = String(Math.round(left));
			if (bar.value !== value) bar.value = value;
			const first = iso(from + Math.floor(left / unit));
			const last = iso(from + Math.ceil((left + available) / unit) - 1);
			bar.setAttribute(
				"aria-valuetext",
				`${dateLabel(first)} – ${dateLabel(last)}`,
			);
		},
		[available, from, maximum, unit],
	);
	function scrollToDateOffset(left: number) {
		const el = viewport.current;
		if (!el) return;
		el.scrollLeft = Math.min(maximum, Math.max(0, left));
		syncScrollbar(el);
	}
	function jump(direction: -1 | 0 | 1) {
		if (!viewport.current || now === undefined) return;
		scrollToDateOffset(
			direction
				? viewport.current.scrollLeft + direction * available * 0.7
				: (now - from + 0.5) * unit - available / 2,
		);
	}
	useLayoutEffect(() => {
		if (anchor.current !== null && viewport.current) {
			viewport.current.scrollLeft =
				(anchor.current - from) * unit - available / 2;
			setWindowStart(Math.floor(viewport.current.scrollLeft / zoom));
			anchor.current = null;
		}
	}, [available, from, unit, zoom]);

	const viewed = useRef<number | null>(null);
	const latest = tasks.length
		? Math.max(...tasks.map((t) => day(t.endDate)))
		: now;
	useLayoutEffect(() => {
		const el = viewport.current;
		if (!active || !el || now === undefined || latest === undefined) return;
		if (available <= 0) return;
		if (
			viewed.current === null ||
			viewed.current !== firstDay ||
			(latest + 1 - from) * unit < el.scrollLeft
		) {
			el.scrollLeft = Math.max(0, (latest - from + 3) * unit - available);
		}
		viewed.current = firstDay;
		syncScrollbar(el);
		setWindowStart(Math.floor(el.scrollLeft / zoom));
	}, [
		active,
		available,
		firstDay,
		from,
		latest,
		now,
		unit,
		zoom,
		syncScrollbar,
	]);
	if (!tasks.length && !sections?.length)
		return (
			<p className="rounded-lg border p-8 text-sm">
				Pievienojiet darbu rasējuma plānā, lai tas parādītos grafikā.
			</p>
		);
	const first =
		count > 500 ? Math.max(0, Math.min(count - 500, windowStart - 80)) : 0;
	const columns = Array.from({ length: Math.min(count, 500) }, (_, k) => {
		const i = k + first,
			start = boundary(i),
			end = boundary(i + 1);
		return {
			date: iso(start),
			style: { left: (start - from) * unit, width: (end - start) * unit },
			current: now !== undefined && start <= now && now < end,
		};
	});
	const row = 58;
	let preview = tasks;
	let problem = "";
	if (drag?.offset) {
		const edit = shift(drag.task, drag.mode, drag.offset);
		try {
			if (previewEdit) preview = previewEdit(edit);
			else {
				preview = tasks.map((t) => ({ ...t }));
				schedule(preview, { ...links }, edit);
			}
		} catch (error) {
			preview = tasks;
			problem = error instanceof Error ? error.message : "Nederīgs termiņš.";
		}
	}
	const byId = new Map(preview.map((t) => [t.id, t]));
	const planned = (t: T) => byId.get(t.id) ?? t;
	const sectionHeight = 40;
	let height = 0;
	function taskLine(original: T) {
		const task = planned(original);
		const y = height + row / 2;
		height += row;
		return {
			type: "task" as const,
			original,
			task,
			extra: info.get(task.id),
			x: (day(task.startDate) - from) * unit + 1,
			y,
			w: Math.max(14, (day(task.endDate) - day(task.startDate) + 1) * unit - 2),
		};
	}
	type Line =
		| ReturnType<typeof taskLine>
		| { type: "section"; section: GanttSection<T> };
	const lines: Line[] = [];
	if (sections) {
		for (const section of sections) {
			lines.push({ type: "section", section });
			height += sectionHeight;
			if (section.expanded)
				for (const t of section.tasks) lines.push(taskLine(t));
		}
	} else for (const t of tasks) lines.push(taskLine(t));
	const bars = lines.filter((line) => line.type === "task");
	const positions = new Map(bars.map((b) => [b.task.id, b]));
	function commit(value: ScheduleEdit) {
		try {
			onCommit(value);
		} catch (e) {
			(onError ?? toast.error)(
				e instanceof Error ? e.message : "Neizdevās saglabāt grafiku.",
			);
		}
	}
	function finish() {
		setDrag(null);
		onEditing?.(false);
	}
	function begin(e: PointerEvent<HTMLButtonElement>, task: T, mode: DragMode) {
		if (e.button !== 0 || drag || busy) return;
		onEditing?.(true);
		e.currentTarget.setPointerCapture(e.pointerId);
		setDrag({ task, mode, pointer: e.pointerId, origin: e.clientX, offset: 0 });
	}
	function controls(task: T, mode: DragMode) {
		const name =
			mode === "move"
				? "Pārvietot"
				: mode === "left"
					? "Mainīt sākumu"
					: "Mainīt beigas";
		return {
			disabled: busy,
			"aria-label": `${name} · ${task.work} · ${task.location}`,
			title:
				info.get(task.id)?.title ??
				`${name} · ${task.startDate} – ${task.endDate}`,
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
				finish();
				const offset = Math.round((e.clientX - drag.origin) / unit);
				if (offset) commit(shift(drag.task, mode, offset));
				else if (mode === "move") onOpen(task);
			},
			onPointerCancel: finish,
			onLostPointerCapture: (e: PointerEvent<HTMLButtonElement>) => {
				if (drag?.pointer === e.pointerId) finish();
			},
			onKeyDown: (e: React.KeyboardEvent<HTMLButtonElement>) => {
				if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
					e.preventDefault();
					commit(shift(task, mode, e.key === "ArrowLeft" ? -1 : 1));
				}
				if (e.key === "Enter" || e.key === " ") {
					e.preventDefault();
					onOpen(task);
				}
			},
		};
	}
	return (
		<div
			className={cn(
				"min-w-0",
				!grouped && "overflow-hidden rounded-xl border bg-background",
			)}
		>
			<div
				className={cn(
					"flex flex-wrap items-center justify-between gap-2",
					grouped
						? "sticky top-14 z-[12] bg-background px-3 py-2 lg:top-16"
						: "p-4",
				)}
			>
				{grouped ? (
					<>
						<div className="gg gg-scroll-actions">
							<div className="gg-time">
								<button
									type="button"
									aria-label="Atpakaļ"
									onClick={() => jump(-1)}
								>
									<ChevronLeft />
								</button>
								<button type="button" onClick={() => jump(0)}>
									Šodien
								</button>
								<button
									type="button"
									aria-label="Uz priekšu"
									onClick={() => jump(1)}
								>
									<ChevronRight />
								</button>
							</div>
						</div>
						<input
							ref={scrollbar}
							className="gg-scrollbar"
							type="range"
							aria-label="Ritināt grafiku horizontāli"
							aria-controls={viewportId}
							min={0}
							max={maximum}
							disabled={!maximum || available <= 0}
							defaultValue={0}
							style={
								{
									"--gg-thumb": `${100 * Math.min(1, available / width)}%`,
								} as CSSProperties
							}
							onChange={(event) =>
								scrollToDateOffset(event.currentTarget.valueAsNumber)
							}
							onKeyDown={(event) => {
								if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
									event.preventDefault();
									scrollToDateOffset(
										event.currentTarget.valueAsNumber +
											(event.key === "ArrowLeft" ? -unit : unit),
									);
								}
							}}
						/>
					</>
				) : (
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
				)}
				<div className="flex items-center gap-1">
					<Button
						type="button"
						size="icon"
						variant="outline"
						aria-label="Attālināt grafiku"
						title="Attālināt"
						disabled={level === (sections ? 0 : 1) || !!drag}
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
							changeScale(
								e.target.value === "1"
									? dayZoom
									: e.target.value === "7"
										? weekZoom
										: 0,
							)
						}
					>
						<option value="1">Dienas</option>
						<option value="7">Nedēļas</option>
						{sections && <option value="30">Mēneši</option>}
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
				className={cn(
					"relative max-h-[72dvh] overflow-auto border-t",
					grouped && "rounded-b-xl",
				)}
				id={viewportId}
				ref={viewport}
				onScroll={(event) => {
					syncScrollbar(event.currentTarget);
					if (count <= 500) return;
					const left = Math.floor(event.currentTarget.scrollLeft / zoom);
					if (Math.abs(left - windowStart) > 40) setWindowStart(left);
				}}
			>
				<div className="flex w-max min-w-full items-start">
					<div
						ref={labels}
						className="sticky left-0 z-10 w-40 shrink-0 border-r bg-background shadow-sm sm:w-72"
					>
						<div className="sticky top-0 z-10 flex h-12 items-center justify-between border-b bg-muted px-3 text-xs font-medium">
							Darbs
							<div className="hidden items-center gap-2 sm:flex">
								<span>Saites</span>
								{details && <span>Izpilde</span>}
							</div>
						</div>
						{lines.map((line) => {
							if (line.type === "section")
								return (
									<div
										key={`group-${line.section.id}`}
										style={{ height: sectionHeight }}
										className="border-b bg-muted/75"
									>
										{line.section.label}
									</div>
								);
							const { task, original, extra } = line;
							return (
								<div
									key={task.id}
									style={{ height: row }}
									className="flex items-center border-b hover:bg-muted"
								>
									<button
										type="button"
										onClick={() => onOpen(original)}
										disabled={busy}
										title={extra?.title}
										className={cn(
											"flex h-full min-w-0 flex-1 items-center gap-2 px-3 text-left text-xs",
											extra && "pr-1",
										)}
									>
										<span className="min-w-0 flex-1">
											<span
												className="block truncate font-medium"
												title={extra?.title ?? task.work}
											>
												{extra?.label ?? task.work}
											</span>
											<span className="mt-1 block truncate text-muted-foreground">
												{task.location} · {dateLabel(task.startDate)} –{" "}
												{dateLabel(task.endDate)}
											</span>
										</span>
										{extra?.warning}
										<span className="flex items-center gap-1 text-emerald-700">
											<Link2 className="size-4" />
											{links[task.id]?.filter((id) => positions.has(id))
												.length || ""}
										</span>
									</button>
									{extra?.action}
								</div>
							);
						})}
					</div>
					<div style={{ width }} className="relative flex-none">
						<div className="sticky top-0 z-[5] flex h-12 overflow-hidden border-b bg-muted text-center text-xs">
							{columns.map(({ date, style, current }) => {
								const d = new Date(`${date}T12:00:00Z`);
								return (
									<div
										key={date}
										className={cn(
											"absolute inset-y-0 flex flex-col justify-center border-r",
											current && "bg-orange-500/10 text-orange-700",
										)}
										style={style}
										title={date}
									>
										<span className="text-[10px] text-muted-foreground">
											{d
												.toLocaleDateString("lv-LV", {
													month: "short",
													timeZone: "UTC",
												})
												.slice(0, 3)}
										</span>
										<strong>
											{step === 30 ? d.getUTCFullYear() : d.getUTCDate()}
										</strong>
									</div>
								);
							})}
						</div>
						<div
							className="relative isolate overflow-hidden"
							style={{ height }}
						>
							{columns.map(({ date, style }) => (
								<div
									key={date}
									style={style}
									className={cn(
										"absolute inset-y-0 border-r border-border/60",
										step === 1 &&
											[0, 6].includes(new Date(date).getUTCDay()) &&
											"bg-muted/50",
									)}
								/>
							))}
							{now !== undefined && (
								<div
									aria-hidden="true"
									className="pointer-events-none absolute inset-y-0 z-[1] border-l-2 border-dashed border-orange-500"
									style={{ left: (now - from + 0.5) * unit }}
								/>
							)}
							<svg
								className="pointer-events-none absolute inset-0 z-[1] text-emerald-700"
								aria-hidden="true"
								width={width}
								height={height}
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
							{lines.map((line) => {
								if (line.type === "section") {
									const { section } = line;
									return (
										<div
											key={`group-${section.id}`}
											className="relative border-b bg-muted/50"
											style={{ height: sectionHeight }}
										>
											{section.track(section.tasks.map(planned), from, unit)}
										</div>
									);
								}
								const { task, original, x, w, extra } = line;
								const duration =
									w > 52
										? `${day(task.endDate) - day(task.startDate) + 1} d.`
										: "";
								return (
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
											{extra?.progress != null && extra.progress > 0 && (
												<span
													aria-hidden="true"
													className="pointer-events-none absolute inset-y-0 left-0 rounded-l-md bg-black/10"
													style={{ width: `${extra.progress}%` }}
												/>
											)}
											{extra?.locked ? (
												<button
													type="button"
													className="relative flex-1"
													title={extra.title}
													disabled={busy}
													onClick={() => onOpen(original)}
													aria-label={extra.title}
												>
													{duration}
												</button>
											) : (
												<>
													<button
														type="button"
														{...controls(original, "left")}
														className="w-2.5 max-w-[25%] shrink-0 touch-none cursor-ew-resize rounded-l-md bg-black/10 hover:bg-black/25"
													>
														<span className="mx-auto block h-3 w-px bg-white/80" />
													</button>
													<button
														type="button"
														{...controls(original, "move")}
														className="relative min-w-0 flex-1 touch-none cursor-grab truncate active:cursor-grabbing"
													>
														{duration}
													</button>
													<button
														type="button"
														{...controls(original, "right")}
														className="w-2.5 max-w-[25%] shrink-0 touch-none cursor-ew-resize rounded-r-md bg-black/10 hover:bg-black/25"
													>
														<span className="mx-auto block h-3 w-px bg-white/80" />
													</button>
												</>
											)}
											{drag?.task.id === task.id && sections && (
												<span
													className={cn(
														"pointer-events-none absolute left-0 top-full z-[4] whitespace-nowrap rounded bg-background px-1 text-[10px] text-foreground shadow-sm",
														problem && "text-red-600",
													)}
												>
													{problem ||
														dateLabel(task.startDate) +
															" – " +
															dateLabel(task.endDate)}
												</span>
											)}
										</div>
										{extra?.actual && (
											<div
												className="absolute bottom-1 h-1 rounded-full bg-emerald-500"
												title={extra.title}
												style={{
													left: (day(extra.actual.start) - from) * unit,
													width: Math.max(
														4,
														(day(extra.actual.end) -
															day(extra.actual.start) +
															1) *
															unit,
													),
												}}
											/>
										)}
									</div>
								);
							})}
						</div>
					</div>
				</div>
			</div>
		</div>
	);
}
