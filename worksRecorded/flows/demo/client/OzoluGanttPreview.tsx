import { ChartGantt, ChevronDown } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils/utils";
import { dateLabel } from "./project";
import { day, iso, tasksOf } from "./schedule";
import type { LocalData } from "./store";

const previewRows = 5;

export function OzoluGanttPreview({ data }: { data: LocalData }) {
	const [expanded, setExpanded] = useState(false);
	const tasks = tasksOf(data).sort(
		(a, b) =>
			a.startDate.localeCompare(b.startDate) ||
			a.endDate.localeCompare(b.endDate),
	);
	if (!tasks.length)
		return (
			<p className="text-sm text-muted-foreground">
				Darbu grafiks vēl nav izveidots.
			</p>
		);
	const start = day(tasks[0].startDate);
	const days = Math.max(...tasks.map((task) => day(task.endDate))) - start + 1;
	const tickCount = Math.min(4, days);
	const ticks = Array.from({ length: tickCount }, (_, i) =>
		Math.round((i * (days - 1)) / Math.max(1, tickCount - 1)),
	);
	const shown =
		expanded || tasks.length <= previewRows
			? tasks
			: Array.from(
					{ length: previewRows },
					(_, i) =>
						tasks[Math.round((i * (tasks.length - 1)) / (previewRows - 1))],
				);
	return (
		<figure
			aria-label="Ganta diagramma"
			className="min-w-0 overflow-hidden rounded-lg border text-xs"
		>
			<figcaption className="flex items-center bg-muted/50 font-medium">
				<span className="flex w-[43%] shrink-0 items-center gap-1.5 px-2 py-2 sm:w-2/5">
					<ChartGantt className="size-4 shrink-0 text-emerald-700" />
					Darbu grafiks · {tasks.length}
				</span>
				<span className="relative min-w-0 flex-1 self-stretch text-[10px] tabular-nums text-muted-foreground sm:text-xs">
					{ticks.map((offset, i) => (
						<time
							dateTime={iso(start + offset)}
							key={offset}
							className={cn(
								"absolute top-1/2 -translate-y-1/2",
								i === 0
									? "left-1.5"
									: i === ticks.length - 1
										? "right-1.5"
										: "-translate-x-1/2",
							)}
							style={
								i > 0 && i < ticks.length - 1
									? { left: `${((offset + 0.5) / days) * 100}%` }
									: undefined
							}
						>
							{dateLabel(iso(start + offset)).slice(0, 5)}
						</time>
					))}
				</span>
			</figcaption>
			<ul>
				{shown.map((task) => {
					const duration = day(task.endDate) - day(task.startDate) + 1;
					const dates = `${dateLabel(task.startDate)} – ${dateLabel(task.endDate)}`;
					return (
						<li
							key={task.id}
							className="flex border-t"
							title={`${task.work} · ${task.location} · ${dates}`}
						>
							<div className="w-[43%] shrink-0 px-2 py-1 sm:w-2/5">
								<div className="truncate font-medium">{task.work}</div>
								<div className="truncate text-[10px] text-muted-foreground sm:text-[11px]">
									{task.location} ·{" "}
									<span className="sm:hidden">{duration} d.</span>
									<span aria-hidden="true" className="hidden sm:inline">
										{dateLabel(task.startDate).slice(0, 5)} –{" "}
										{dateLabel(task.endDate).slice(0, 5)}
									</span>
								</div>
								<span className="sr-only">{dates}</span>
							</div>
							<div aria-hidden="true" className="relative flex-1 border-l">
								{ticks.slice(1, -1).map((offset) => (
									<span
										key={offset}
										className="absolute inset-y-0 border-l border-dashed"
										style={{ left: `${((offset + 0.5) / days) * 100}%` }}
									/>
								))}
								<span
									className={cn(
										"absolute top-1/2 flex h-4 min-w-px -translate-y-1/2 items-center justify-center rounded text-[10px] font-medium text-white",
										task.location === "1. stāvs"
											? "bg-emerald-700"
											: "bg-sky-700",
									)}
									style={{
										left: `${((day(task.startDate) - start) / days) * 100}%`,
										width: `${(duration / days) * 100}%`,
									}}
								>
									{duration / days >= 0.2 && (
										<span className="hidden sm:block">{duration} d.</span>
									)}
								</span>
							</div>
						</li>
					);
				})}
			</ul>
			{tasks.length > previewRows && (
				<Button
					size="sm"
					variant="ghost"
					className="w-full rounded-none border-t text-xs text-muted-foreground"
					aria-expanded={expanded}
					onClick={() => setExpanded(!expanded)}
				>
					{expanded ? "Rādīt mazāk" : `Rādīt visus darbus (${tasks.length})`}
					<ChevronDown className={cn("size-3.5", expanded && "rotate-180")} />
				</Button>
			)}
		</figure>
	);
}
