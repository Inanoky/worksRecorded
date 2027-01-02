"use client";
import {
	Camera,
	CheckCircle2,
	Circle,
	RefreshCw,
	ShieldCheck,
	TriangleAlert,
} from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import {
	Table,
	TableBody,
	TableCell,
	TableHead,
	TableHeader,
	TableRow,
} from "@/components/ui/table";
import {
	type Board,
	failed,
	formatDeviations,
	progress,
	stages,
} from "./model";

const tones: Record<string, string> = {
	Passed: "bg-emerald-100 text-emerald-900",
	Hold: "bg-rose-100 text-rose-900",
	"In progress": "bg-blue-100 text-blue-900",
	Awaiting: "bg-slate-100 text-slate-700",
};
function Status({ status }: { status: string }) {
	return (
		<span
			className={
				"inline-flex rounded-md px-2 py-1 text-xs font-medium whitespace-nowrap " +
				tones[status]
			}
		>
			{status}
		</span>
	);
}
function Evidence({ photos, label }: { photos: string[]; label: string }) {
	if (!photos.length) return null;
	return (
		<div className="mt-3 flex flex-wrap items-center gap-2">
			<Camera size={17} />
			{photos.map((url, n) => (
				<a key={url} href={url} target="_blank" rel="noopener noreferrer">
					<img
						src={url}
						className="h-20 w-24 rounded-md object-cover"
						loading="lazy"
						alt={label + " · " + (n + 1)}
					/>
				</a>
			))}
		</div>
	);
}
export function PanelBoard({
	siteId,
	initial,
}: {
	siteId: string;
	initial?: Board;
}) {
	const [board, setBoard] = useState(initial);
	const [selected, setSelected] = useState("");
	const [filter, setFilter] = useState("All");
	const [error, setError] = useState(false);
	const [busy, setBusy] = useState(false);
	const request = useRef<AbortController | null>(null);
	const refresh = useCallback(async () => {
		if (request.current) return;
		const ctrl = new AbortController();
		request.current = ctrl;
		setBusy(true);
		try {
			const res = await fetch("/api/deprom-qa/" + encodeURIComponent(siteId), {
				cache: "no-store",
				signal: ctrl.signal,
			});
			if (!res.ok) {
				if (res.status === 404) setBoard(undefined);
				throw Error();
			}
			const data = await res.json();
			if (!ctrl.signal.aborted) {
				setBoard(data);
				setError(false);
			}
		} catch {
			if (!ctrl.signal.aborted) setError(true);
		} finally {
			if (request.current === ctrl) {
				setBusy(false);
				request.current = null;
			}
		}
	}, [siteId]);
	useEffect(() => {
		setBoard(initial);
		setSelected("");
		setFilter("All");
		if (!initial) void refresh();
		const visible = () => {
			if (document.visibilityState === "visible") void refresh();
		};
		const timer = setInterval(visible, 20000);
		document.addEventListener("visibilitychange", visible);
		return () => {
			clearInterval(timer);
			document.removeEventListener("visibilitychange", visible);
			request.current?.abort();
			request.current = null;
		};
	}, [refresh, initial]);
	const rows =
		board?.panels.map((panel) => ({
			panel,
			...progress(panel, board.reports),
		})) ?? [];
	const filtered = rows.filter((r) => filter === "All" || r.status === filter);
	const active = filtered.find((r) => r.panel.id === selected) ?? filtered[0];
	return (
		<section className="mx-auto max-w-6xl space-y-5 px-3 py-5 sm:px-7">
			<header className="flex items-start justify-between gap-3">
				<div>
					<p className="flex items-center gap-1.5 text-xs font-semibold tracking-widest text-emerald-700 dark:text-emerald-400">
						<ShieldCheck size={17} /> DEPROM · FACTORY QA
					</p>
					<h1 className="mt-2 text-2xl font-semibold tracking-tight">
						{board?.name ?? "Panel quality"}
					</h1>
					<p className="mt-1 text-sm text-muted-foreground">
						Sample records are labelled · No shipment authorisation
					</p>
					<a
						className="text-sm font-medium text-emerald-800 underline underline-offset-4"
						href={"/deprom-qa/" + encodeURIComponent(siteId) + "/tolerances"}
					>
						View tolerances
					</a>
				</div>
				<Button
					variant="outline"
					size="sm"
					onClick={() => void refresh()}
					disabled={busy}
				>
					<RefreshCw className={busy ? "animate-spin" : ""} size={15} />
					<span className="hidden sm:inline">Refresh</span>
				</Button>
			</header>
			{error && (
				<p role="alert" className="text-sm text-red-600">
					Could not refresh this project. Check your access and retry.
				</p>
			)}
			{!board && !error && <output>Loading panels…</output>}
			{board && (
				<>
					<div className="flex flex-wrap gap-2">
						{["All", ...Object.keys(tones)].map((f) => (
							<Button
								key={f}
								variant={filter === f ? "default" : "outline"}
								size="sm"
								aria-pressed={filter === f}
								onClick={() => setFilter(f)}
							>
								{f} · {rows.filter((r) => f === "All" || r.status === f).length}
							</Button>
						))}
					</div>
					<div className="overflow-hidden rounded-xl border bg-background">
						<Table>
							<TableHeader>
								<TableRow>
									<TableHead>Panel</TableHead>
									<TableHead>Status</TableHead>
									<TableHead>Stages</TableHead>
									<TableHead>Next check</TableHead>
									<TableHead>Photos</TableHead>
								</TableRow>
							</TableHeader>
							<TableBody>
								{filtered.map(
									({
										panel,
										status,
										total,
										completed,
										history,
										next,
										steps,
									}) => (
										<TableRow
											key={panel.id}
											data-state={
												panel.id === active?.panel.id ? "selected" : undefined
											}
											onClick={() => setSelected(panel.id)}
											className="cursor-pointer"
										>
											<TableCell>
												<button
													type="button"
													className="font-semibold underline-offset-4 hover:underline"
													onClick={() => setSelected(panel.id)}
												>
													{panel.id}
												</button>
											</TableCell>
											<TableCell>
												<Status status={status} />
											</TableCell>
											<TableCell>
												<div className="flex items-center gap-2 text-xs tabular-nums">
													{completed}/{total}
													<span className="hidden gap-1 sm:flex">
														{steps
															.filter((s) => s.state !== "skip")
															.map((s) => (
																<span
																	key={s.index}
																	title={s.title + " · " + s.state}
																	className={
																		"h-1.5 w-5 rounded-full " +
																		(s.state === "pass"
																			? "bg-emerald-600"
																			: s.state === "hold"
																				? "bg-rose-500"
																				: "bg-muted-foreground/25")
																	}
																/>
															))}
													</span>
												</div>
											</TableCell>
											<TableCell>{next?.title ?? "Complete"}</TableCell>
											<TableCell>
												{history.reduce((n, r) => n + r.photos.length, 0)}
											</TableCell>
										</TableRow>
									),
								)}
								{!filtered.length && (
									<TableRow>
										<TableCell colSpan={5}>
											No panels match this status.
										</TableCell>
									</TableRow>
								)}
							</TableBody>
						</Table>
					</div>
					{active && (
						<article className="space-y-4 rounded-xl border bg-background p-4 sm:p-6">
							<div className="flex flex-wrap items-center justify-between gap-2">
								<h2 className="text-lg font-semibold">
									{active.panel.id} · Inspection history
								</h2>
								<p className="text-sm text-muted-foreground">
									{active.panel.drawing} · Rev {active.panel.revision}
								</p>
							</div>
							<ol className="grid gap-3 sm:grid-cols-5">
								{active.steps.map((step) => (
									<li
										key={step.index}
										className="flex items-center gap-2 text-sm"
									>
										{step.state === "pass" ? (
											<CheckCircle2 size={17} className="text-emerald-600" />
										) : step.state === "hold" ? (
											<TriangleAlert size={17} className="text-rose-600" />
										) : (
											<Circle size={16} className="text-muted-foreground" />
										)}
										{step.title}
										{step.state === "skip" ? " · N/A" : ""}
									</li>
								))}
							</ol>
							{!active.history.length && (
								<p className="text-sm text-muted-foreground">
									No inspections yet. Select this panel in WhatsApp to start.
								</p>
							)}
							{[...active.history].reverse().map((r, i) => (
								<details key={r.id} open={i === 0} className="border-t pt-3">
									<summary className="cursor-pointer text-sm">
										<span className="mr-3 font-semibold">
											{stages[r.stage].title}
										</span>{" "}
										<Status status={failed(r) ? "Hold" : "Passed"} />{" "}
										<span className="ml-2 text-xs text-muted-foreground">
											{r.sample
												? "Sample record"
												: r.inspector +
													" · " +
													new Date(r.at).toLocaleString("en-GB")}
										</span>
									</summary>
									<div className="mt-3 grid gap-2 text-sm sm:grid-cols-2">
										{stages[r.stage].checks.map((q, j) => (
											<div key={q.title} className="rounded-lg bg-muted/40 p-3">
												<span
													className={
														r.answers[j] === "pass"
															? "text-emerald-600"
															: "text-rose-600"
													}
												>
													{r.answers[j].toUpperCase()}
												</span>{" "}
												· {q.title}
												{r.points?.[j] && (
													<>
														<p className="mt-1 font-medium tabular-nums">
															{formatDeviations(q, r.points[j].deviations)}
														</p>
														{r.points[j].note && (
															<p className="mt-1 whitespace-pre-line break-words">
																{r.points[j].note}
															</p>
														)}
														<Evidence
															photos={r.points[j].photos}
															label={r.panel + " · " + q.title}
														/>
													</>
												)}
											</div>
										))}
									</div>
									{r.mm !== undefined && (
										<p className="mt-2 text-sm">
											{stages[r.stage].measure} · {r.mm}
										</p>
									)}
									{r.note && (
										<p className="mt-2 rounded-md bg-rose-50 p-3 text-sm text-rose-900">
											{r.note}
										</p>
									)}
									{!r.points && (
										<Evidence
											photos={r.photos}
											label={r.panel + " · " + stages[r.stage].title}
										/>
									)}
								</details>
							))}
						</article>
					)}
					<p className="text-xs text-muted-foreground">
						Refreshes every 20 seconds while visible. With this project selected
						in WhatsApp, send any text to start an inspection.
					</p>
				</>
			)}
		</section>
	);
}
