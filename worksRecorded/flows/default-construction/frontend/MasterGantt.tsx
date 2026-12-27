"use client";

import {
	ArrowUpRight,
	Check,
	ChevronDown,
	ChevronLeft,
	ChevronRight,
	ChevronsDownUp,
	ChevronsUpDown,
	Filter,
	HardHat,
	Layers,
	Link2,
	RefreshCw,
	Search,
	UsersRound,
	X,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import {
	actualStart,
	assignment,
	changeFor,
	collisions,
	completed,
	dateLabel,
	type GanttChange,
	type GanttData,
	type GanttTask,
	reschedule,
	statusOf,
	visibleSites,
} from "../planner/master";
import {
	visualPlanDisplayPercent,
	visualPlanStatusLabels,
} from "../visual/planning-model";
import { GanttTimeline } from "./GanttTimeline";
import "./master-gantt.css";

type Props = {
	data: GanttData;
	scope: string;
	active: boolean;
	busy?: boolean;
	refreshing?: boolean;
	onRefresh: () => void;
	onSave: (change: GanttChange) => void;
	onEditing?: (value: boolean) => void;
	preview?: boolean;
};
const toggle = (ids: string[], id: string) =>
	ids.includes(id) ? ids.filter((i) => i !== id) : [...ids, id];
const fullDate = (value: string) => dateLabel(value) + value.slice(0, 4);
const labels = { ...visualPlanStatusLabels, overdue: "Termiņš pagājis" };
function options(values: string[]) {
	return [...new Set(values)]
		.sort((a, b) => a.localeCompare(b, "lv"))
		.map((id) => ({ id, name: id }));
}

function FilterMenu({
	title,
	items,
	selected,
	change,
}: {
	title: string;
	items: { id: string; name: string }[];
	selected: string[];
	change: (ids: string[]) => void;
}) {
	const ref = useRef<HTMLDetailsElement>(null);
	const [search, query] = useState("");
	useEffect(() => {
		const outside = (e: PointerEvent) => {
			if (ref.current && !ref.current.contains(e.target as Node))
				ref.current.open = false;
		};
		document.addEventListener("pointerdown", outside);
		return () => document.removeEventListener("pointerdown", outside);
	}, []);
	const clean = (s: string) =>
		s.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "");
	const found = items.filter((item) =>
		clean(item.name).includes(clean(search)),
	);
	return (
		<details
			ref={ref}
			onToggle={(e) => {
				if (e.currentTarget.open) {
					query("");
					ref.current?.querySelector("input")?.focus();
				}
			}}
			onBlur={(e) => {
				if (e.relatedTarget && !e.currentTarget.contains(e.relatedTarget))
					e.currentTarget.open = false;
			}}
			onKeyDown={(e) => {
				if (e.key === "Escape") e.currentTarget.open = false;
			}}
		>
			<summary className={selected.length ? "chosen" : ""}>
				{title}
				{selected.length > 0 && <b>{selected.length}</b>}
				<ChevronDown />
			</summary>
			<div className="gg-menu">
				<label className="gg-search">
					<Search />
					<input
						placeholder="Meklēt…"
						aria-label={title}
						value={search}
						onChange={(e) => query(e.target.value)}
					/>
				</label>
				<div>
					{found.map((item) => (
						<label key={item.id}>
							<input
								type="checkbox"
								checked={selected.includes(item.id)}
								onChange={() => change(toggle(selected, item.id))}
							/>
							{item.name}
						</label>
					))}
					{!found.length && <p>Nav rezultātu</p>}
				</div>
				<footer>
					<button type="button" onClick={() => change([])}>
						Notīrīt
					</button>
					<button
						type="button"
						onClick={() => {
							if (ref.current) ref.current.open = false;
						}}
					>
						Gatavs
					</button>
				</footer>
			</div>
		</details>
	);
}

function TaskDialog({
	task,
	data,
	close,
	save,
	preview,
}: {
	task: GanttTask;
	data: GanttData;
	close: () => void;
	save: (v: GanttChange) => void;
	preview?: boolean;
}) {
	const ref = useRef<HTMLDialogElement>(null);
	const [startDate, start] = useState(task.startDate),
		[endDate, end] = useState(task.endDate);
	const [predecessors, set] = useState(task.predecessors);
	const [percent, progress] = useState(
		String(visualPlanDisplayPercent(task.progress.progressPercent) ?? 0),
	);
	const [date, report] = useState(data.today);
	const [mode, tab] = useState<"schedule" | "progress">(
		completed(task) ? "progress" : "schedule",
	);
	const earliest = actualStart(task);
	const latest = task.progress.manualUpdate;
	const choices = data.tasks.filter(
		(t) => t.siteId === task.siteId && t.id !== task.id,
	);
	const change = changeFor(data.tasks, task.siteId, {
		id: task.id,
		version: task.version,
		startDate,
		endDate,
		predecessors,
	});
	let error = "",
		moved: GanttTask[] = [];
	if (mode === "schedule") {
		try {
			const next = reschedule(data, change);
			moved = next.tasks.filter((t, i) =>
				t.id === task.id
					? t.startDate !== startDate
					: t.startDate !== data.tasks[i].startDate,
			);
		} catch (e) {
			error = e instanceof Error ? e.message : "Pārbaudiet termiņus.";
		}
	}
	useEffect(() => {
		const dialog = ref.current;
		dialog?.showModal();
		return () => dialog?.close();
	}, []);
	return (
		<dialog
			ref={ref}
			className="gg-dialog"
			aria-label="Uzdevums"
			onCancel={close}
		>
			<button
				className="gg-x"
				type="button"
				onClick={close}
				aria-label="Aizvērt"
			>
				<X />
			</button>
			<small>{data.sites.find((s) => s.id === task.siteId)?.name}</small>
			<h2>{task.work}</h2>
			<p>
				{task.location} · {task.quantity.toLocaleString("lv-LV")}{" "}
				{task.unit.replace("m2", "m²")} · {assignment(task)}
			</p>
			{task.crew && task.contact && <p>Kontaktpersona · {task.contact}</p>}
			<div className="gg-tabs">
				<button
					type="button"
					disabled={completed(task)}
					aria-pressed={mode === "schedule"}
					onClick={() => tab("schedule")}
				>
					Termiņi un saites
				</button>
				<button
					type="button"
					aria-pressed={mode === "progress"}
					onClick={() => tab("progress")}
				>
					Izpilde
				</button>
			</div>
			<form
				onSubmit={(e) => {
					e.preventDefault();
					if (error) return;
					save(
						mode === "schedule"
							? change
							: {
									kind: "progress",
									siteId: task.siteId,
									planId: task.id,
									date,
									percent: Number(percent),
									entry:
										latest?.date === date
											? { id: latest.id, version: latest.version }
											: undefined,
								},
					);
					close();
				}}
			>
				{mode === "schedule" ? (
					<>
						<div className="gg-pair">
							<label>
								Sākums
								<input
									required
									type="date"
									value={startDate}
									onChange={(e) => start(e.target.value)}
								/>
							</label>
							<label>
								Beigas
								<input
									required
									type="date"
									min={startDate}
									value={endDate}
									onChange={(e) => end(e.target.value)}
								/>
							</label>
						</div>
						{choices.length > 0 && (
							<>
								<h3>
									<Link2 /> Iepriekšējie darbi
								</h3>
								<p>
									Saistītais darbs sāksies ne agrāk kā nākamajā dienā pēc
									izvēlēto darbu beigām.
								</p>
								<div className="gg-before">
									{choices.map((t) => (
										<label key={t.id} title={t.work}>
											<input
												type="checkbox"
												checked={predecessors.includes(t.id)}
												onChange={() => set(toggle(predecessors, t.id))}
											/>
											<span>
												{t.category} · {t.location}
											</span>
											<small>
												{dateLabel(t.startDate)}–{dateLabel(t.endDate)}
											</small>
										</label>
									))}
								</div>
							</>
						)}
						{moved.map((t) => (
							<p key={t.id}>
								{t.category} · {t.location} → {dateLabel(t.startDate)}–
								{dateLabel(t.endDate)}
							</p>
						))}
						{error && <p role="alert">{error}</p>}
					</>
				) : (
					<>
						<p>
							Plāns · {fullDate(task.startDate)} – {fullDate(task.endDate)}
						</p>
						<p>
							Fakts · {earliest ? fullDate(earliest) : "—"} –{" "}
							{task.progress.completedOn
								? fullDate(task.progress.completedOn)
								: "—"}
						</p>
						<div className="gg-pair">
							<label>
								Izpildes datums
								<input
									required
									type="date"
									value={date}
									min={latest?.date}
									max={data.today}
									onChange={(e) => report(e.target.value)}
								/>
							</label>
							<label>
								Izpilde, %
								<input
									type="number"
									required
									min={0}
									max={100}
									value={percent}
									onChange={(e) => progress(e.target.value)}
								/>
							</label>
						</div>
						<button
							type="button"
							className="gg-control"
							onClick={() => progress("100")}
						>
							<Check /> Pabeigts
						</button>
					</>
				)}
				<footer>
					{!preview && task.drawingId && (
						<a
							href={`/dashboard/sites/${task.siteId}/izpildshemas#drawing=${task.drawingId}&plan=${task.id}`}
						>
							Atvērt rasējumu <ArrowUpRight />
						</a>
					)}
					<button type="button" onClick={close}>
						Atcelt
					</button>
					<button type="submit" className="gg-action" disabled={!!error}>
						Saglabāt
					</button>
				</footer>
			</form>
		</dialog>
	);
}

export function MasterGantt({
	data,
	scope,
	active,
	busy = false,
	onSave,
	onEditing,
	refreshing,
	onRefresh,
	preview,
}: Props) {
	const pinKey = `grafiks:pins:${scope}`;
	const [pins, setPins] = useState<string[]>(() => {
		try {
			const p = JSON.parse(localStorage.getItem(pinKey) ?? "[]");
			return Array.isArray(p) ? p : [];
		} catch {
			return [];
		}
	});
	const [all, setAll] = useState(false),
		[crew, setCrew] = useState(false);
	const [projects, chooseProjects] = useState<string[]>([]),
		[works, chooseWorks] = useState<string[]>([]),
		[people, choosePeople] = useState<string[]>([]),
		[statuses, chooseStatuses] = useState<string[]>([]);

	const [jump, move] = useState({ dir: 0, id: 0 });
	const [edited, edit] = useState<GanttTask | null>(null);
	const [error, warn] = useState("");
	const conflicts = collisions(data.tasks);
	const [onlyConflicts, showConflicts] = useState(false);
	const sites = visibleSites(data, all, pins, projects);
	const names = new Map(data.sites.map((s) => [s.id, s.name]));
	const included = new Set(sites.map((s) => s.id));
	const filtered = data.tasks.filter(
		(t) =>
			included.has(t.siteId) &&
			(!onlyConflicts || conflicts.has(t.id)) &&
			(!works.length || works.includes(t.category)) &&
			(!people.length ||
				people.includes(assignment(t)) ||
				(!!t.contact && people.includes(t.contact))) &&
			(!statuses.length || statuses.includes(statusOf(t))),
	);
	const groups = new Map<
		string,
		{ id: string; name: string; tasks: GanttTask[] }
	>();
	if (
		!onlyConflicts &&
		!crew &&
		!works.length &&
		!people.length &&
		!statuses.length
	)
		for (const site of sites) groups.set(site.id, { ...site, tasks: [] });
	for (const task of filtered) {
		const id = crew ? (task.resourceId ?? "none") : task.siteId;
		if (!groups.has(id))
			groups.set(id, {
				id,
				name: crew ? assignment(task) : (names.get(id) ?? ""),
				tasks: [],
			});
		groups.get(id)?.tasks.push(task);
	}
	const last = (g: { tasks: GanttTask[] }) =>
		g.tasks.reduce((date, t) => (date < t.endDate ? t.endDate : date), "");
	const rows = [...groups.values()].sort(
		(a, b) =>
			Number(pins.includes(b.id)) - Number(pins.includes(a.id)) ||
			last(b).localeCompare(last(a)) ||
			a.name.localeCompare(b.name, "lv"),
	);
	const [collapsed, collapse] = useState<string[]>([]);
	const expanded = rows
		.filter((g) => !collapsed.includes(g.id))
		.map((g) => g.id);
	const allExpanded =
		rows.length > 0 && rows.every((g) => expanded.includes(g.id));
	const hasFilters =
		onlyConflicts ||
		projects.length + works.length + people.length + statuses.length > 0;
	const choose = (task: GanttTask | null) => {
		edit(task);
		onEditing?.(!!task);
		warn("");
	};
	const totalProjects = new Set(filtered.map((t) => t.siteId)).size;
	const overlapping = filtered.filter((t) => conflicts.has(t.id)).length;
	const overdue = filtered.filter((t) => statusOf(t) === "overdue").length;
	const nav = (dir: number) => move((prev) => ({ dir, id: prev.id + 1 }));
	const clear = () => {
		chooseProjects([]);
		chooseWorks([]);
		choosePeople([]);
		chooseStatuses([]);
		showConflicts(false);
	};
	return (
		<div className="min-w-0">
			<div className="gg">
				<header className="gg-head">
					<div>
						<h1>Grafiks</h1>
						<p>
							Projekti ar darbiem {totalProjects} {busy && " · Saglabā…"}
						</p>
					</div>
					<div className="gg-tabs">
						<button
							type="button"
							aria-pressed={!crew}
							onClick={() => setCrew(false)}
						>
							<Layers />
							Pēc projektiem
						</button>
						<button
							type="button"
							aria-pressed={crew}
							onClick={() => setCrew(true)}
						>
							<UsersRound />
							Pēc brigādēm
						</button>
					</div>
					<button
						type="button"
						className="gg-control"
						title="Atjaunot grafiku"
						aria-label="Atjaunot grafiku"
						disabled={busy || refreshing}
						onClick={onRefresh}
					>
						<RefreshCw />
					</button>
				</header>
				<section className="gg-card">
					<div className="gg-filters">
						<Filter />
						<FilterMenu
							title="Projekti"
							items={data.sites}
							selected={projects}
							change={chooseProjects}
						/>
						<FilterMenu
							title="Darbi"
							items={options(data.tasks.map((t) => t.category))}
							selected={works}
							change={chooseWorks}
						/>
						<FilterMenu
							title="Brigāde / persona"
							items={options(
								data.tasks.flatMap((t) =>
									t.contact ? [t.contact, assignment(t)] : [assignment(t)],
								),
							)}
							selected={people}
							change={choosePeople}
						/>
						<FilterMenu
							title="Statuss"
							items={Object.entries(labels).map(([id, name]) => ({ id, name }))}
							selected={statuses}
							change={chooseStatuses}
						/>
						{hasFilters && (
							<button type="button" onClick={clear}>
								<X />
								Notīrīt
							</button>
						)}
						<label className="gg-all">
							<input
								type="checkbox"
								checked={all}
								onChange={(e) => {
									setAll(e.target.checked);
									showConflicts(false);
									chooseProjects([]);
									setCrew(false);
								}}
							/>
							Rādīt visus projektus ({data.sites.length})
						</label>
					</div>
					<div className="gg-tools">
						<button
							className="gg-control"
							type="button"
							onClick={() => collapse(allExpanded ? rows.map((g) => g.id) : [])}
						>
							{allExpanded ? <ChevronsDownUp /> : <ChevronsUpDown />}
							{allExpanded ? "Sakļaut visus" : "Izvērst visus"}
						</button>
						<div className="gg-counts">
							<span
								className="gg-expired"
								title="Termiņš pagājis, izpilde nav apstiprināta"
							>
								Termiņš pagājis · {overdue}
							</span>
							{overlapping > 0 && (
								<button
									type="button"
									className="gg-overlap"
									aria-pressed={onlyConflicts}
									onClick={() => {
										showConflicts(!onlyConflicts);
										if (!onlyConflicts) collapse([]);
									}}
									title="Uzdevumi ar vienlaicīgu norīkojumu citā projektā"
								>
									Pārklājas · {overlapping}
								</button>
							)}
						</div>
						<div className="gg-time">
							<button
								type="button"
								aria-label="Atpakaļ"
								onClick={() => nav(-1)}
							>
								<ChevronLeft />
							</button>
							<button type="button" onClick={() => nav(0)}>
								Šodien
							</button>
							<button
								type="button"
								aria-label="Uz priekšu"
								onClick={() => nav(1)}
							>
								<ChevronRight />
							</button>
						</div>
					</div>
					{error && (
						<button type="button" className="gg-alert" onClick={() => warn("")}>
							{error}
							<X />
						</button>
					)}
				</section>
			</div>
			{rows.length ? (
				<GanttTimeline
					{...{
						rows,
						names,
						data,
						conflicts,
						expanded,
						jump,
						pins,
						crew,
						busy,
						onSave,
						onEditing,
						active,
					}}
					onError={warn}
					onOpen={choose}
					onToggle={(id) => collapse(toggle(collapsed, id))}
					onPin={(id) => {
						const next = toggle(pins, id);
						setPins(next);
						try {
							localStorage.setItem(pinKey, JSON.stringify(next));
						} catch {}
					}}
				/>
			) : (
				<p className="gg gg-none text-center text-sm text-muted-foreground">
					Atlasē nav uzdevumu. Mainiet filtrus vai izvēlieties visus projektus.
				</p>
			)}
			<div className="gg">
				<footer className="gg-legend">
					<span>
						<i />
						1. stāvs
					</span>
					<span>
						<i /> Pārējās lokācijas
					</span>
					<span>
						<i />
						Faktiskais periods
					</span>
					<span>
						<i />
						Termiņš pagājis
					</span>
					<span>
						<i />
						Šodiena
					</span>
					<span>
						<HardHat />{" "}
						{crew
							? "Grupas pēc pēdējā sūtījuma, citādi kontaktpersona"
							: expanded.length
								? "Velciet joslu vai tās malu, lai mainītu plānu"
								: "Atveriet projektu, lai skatītu uzdevumus"}
					</span>
				</footer>
				{active && edited && (
					<TaskDialog
						data={data}
						task={edited}
						save={onSave}
						preview={preview}
						close={() => choose(null)}
					/>
				)}
			</div>
		</div>
	);
}
