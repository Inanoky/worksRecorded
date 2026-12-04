"use client";

import { useId, useMemo, useState } from "react";
import {
	createZtcComparisonBars,
	ZTC_CHART_METRICS,
	type ZtcChartMetric,
	type ZtcChartProject,
} from "@/flows/ztc-production/lib/ztc-comparison-chart";
import { cn } from "@/lib/utils/utils";

const number = new Intl.NumberFormat("lv-LV", { maximumFractionDigits: 2 });
const precise = new Intl.NumberFormat("lv-LV", { maximumFractionDigits: 4 });

export function ZtcProjectComparisonChart({
	projects,
	selectedKey,
	onSelect,
}: {
	projects: ZtcChartProject[];
	selectedKey: string | null;
	onSelect: (key: string) => void;
}) {
	const metricId = useId();
	const [metric, setMetric] = useState<ZtcChartMetric>("costPerM2");
	const [hoveredKey, setHoveredKey] = useState<string | null>(null);
	const chart = useMemo(
		() => createZtcComparisonBars(projects, metric),
		[projects, metric],
	);
	const format = metric === "labor" ? precise : number;
	const value = (amount: number | null) =>
		amount == null ? "—" : `${format.format(amount)} ${chart.definition.unit}`;

	return (
		<section
			aria-label="Projektu salīdzinājuma grafiks"
			className="min-w-0 rounded-lg border p-4 sm:p-6"
		>
			<div className="mb-6 flex flex-wrap items-center justify-between gap-4">
				<label
					htmlFor={metricId}
					className="flex min-w-0 max-w-full items-center gap-4 text-sm font-medium"
				>
					Rādīt
					<select
						id={metricId}
						aria-label="Grafika rādītājs"
						className="h-10 min-w-0 max-w-full rounded-md border bg-background px-3 text-sm focus-visible:outline-2 focus-visible:outline-ring"
						value={metric}
						onChange={(event) =>
							setMetric(event.target.value as ZtcChartMetric)
						}
					>
						{Object.entries(ZTC_CHART_METRICS).map(([key, definition]) => (
							<option key={key} value={key}>
								{definition.label}
							</option>
						))}
					</select>
				</label>
				{chart.definition.paired ? (
					<div className="flex gap-4 text-xs">
						<span className="flex items-center gap-2">
							<span className="size-2 rounded-sm bg-primary" />
							Fakts
						</span>
						<span className="flex items-center gap-2">
							<span className="size-2 rounded-sm bg-slate-400 dark:bg-slate-500" />
							Plāns
						</span>
					</div>
				) : null}
			</div>
			<div className="mb-4 text-xs text-muted-foreground">
				{chart.definition.unit}
			</div>
			<div className="flex min-w-0 gap-4">
				<div
					aria-hidden="true"
					className="relative h-48 w-12 shrink-0 text-right text-xs text-muted-foreground tabular-nums sm:h-56"
				>
					{chart.ticks.map((tick) => (
						<span
							key={tick}
							className="absolute right-0 -translate-y-1/2"
							style={{ top: `${chart.position(tick)}%` }}
						>
							{format.format(tick)}
						</span>
					))}
				</div>
				<div
					className="min-w-0 flex-1 overflow-x-auto"
					data-testid="ztc-comparison-bars"
				>
					<div className="relative" style={{ minWidth: projects.length * 96 }}>
						<div
							aria-hidden="true"
							className="pointer-events-none absolute inset-x-0 top-0 h-48 sm:h-56"
						>
							{chart.ticks.map((tick) => (
								<div
									key={tick}
									className="absolute inset-x-0 border-t"
									style={{ top: `${chart.position(tick)}%` }}
								/>
							))}
							{chart.baseline > 0 && chart.baseline < 100 ? (
								<div
									className="absolute inset-x-0 border-t border-foreground/30"
									style={{ top: `${chart.baseline}%` }}
								/>
							) : null}
						</div>
						<div className="relative flex">
							{chart.rows.map((row, index) => {
								const selected = row.project.selectionKey === selectedKey;
								const active = row.project.selectionKey === hoveredKey;
								const description = `${row.project.name}: ${chart.definition.label} ${value(row.actual)}${chart.definition.paired ? `; Plāns ${value(row.planned)}` : ""}`;
								return (
									<button
										key={row.project.selectionKey}
										type="button"
										className="group relative min-w-0 flex-1 rounded-md outline-none hover:bg-muted/50 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
										aria-label={description}
										aria-pressed={selected}
										onClick={() => onSelect(row.project.selectionKey)}
										onPointerEnter={() =>
											setHoveredKey(row.project.selectionKey)
										}
										onPointerLeave={() => setHoveredKey(null)}
										onFocus={() => setHoveredKey(row.project.selectionKey)}
										onBlur={() => setHoveredKey(null)}
									>
										<span
											aria-hidden="true"
											className="relative mx-auto flex h-48 w-12 gap-1 sm:h-56"
										>
											{[
												row.actual,
												...(chart.definition.paired ? [row.planned] : []),
											].map((amount, series) => {
												const bar = chart.bar(amount ?? 0);
												return (
													<span
														key={series === 0 ? "actual" : "planned"}
														className="relative h-full flex-1"
													>
														<span
															className={cn(
																"absolute inset-0 origin-top rounded-sm transition-transform duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none",
																series === 0
																	? selected || active
																		? "bg-primary"
																		: "bg-primary/60"
																	: "bg-slate-300 dark:bg-slate-600",
															)}
															style={{
																transform: `translateY(${bar.top}%) scaleY(${bar.scale})`,
															}}
														/>
													</span>
												);
											})}
											{row.actual == null ? (
												<span className="absolute inset-x-0 bottom-2 text-center text-xs text-muted-foreground">
													—
												</span>
											) : null}
										</span>
										<span
											className={cn(
												"block truncate px-2 pb-2 pt-4 text-xs",
												selected ? "font-semibold" : "text-muted-foreground",
											)}
											title={row.project.name}
										>
											{row.project.name}
										</span>
										{active ? (
											<span
												role="tooltip"
												className={cn(
													"pointer-events-none absolute top-2 z-10 w-48 max-w-full rounded-md border bg-popover p-3 text-left text-xs text-popover-foreground shadow-sm",
													index === 0
														? "left-0"
														: index === chart.rows.length - 1
															? "right-0"
															: "left-1/2 -translate-x-1/2",
												)}
											>
												<span className="mb-2 block break-words font-medium">
													{row.project.name} · {row.project.siteName}
												</span>
												<span className="block">
													{chart.definition.paired ? "Fakts: " : ""}
													{value(row.actual)}
												</span>
												{chart.definition.paired ? (
													<span className="mt-1 block text-muted-foreground">
														Plāns: {value(row.planned)}
													</span>
												) : null}
											</span>
										) : null}
									</button>
								);
							})}
						</div>
					</div>
				</div>
			</div>
		</section>
	);
}
