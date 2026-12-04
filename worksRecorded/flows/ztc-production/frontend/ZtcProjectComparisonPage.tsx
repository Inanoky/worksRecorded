"use client";

import { useId, useMemo, useState } from "react";
import { FimaProjectNavigationLink } from "@/components/fima/FimaProjectNavigationLink";
import { Button, buttonVariants } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import {
	Table,
	TableBody,
	TableCell,
	TableHead,
	TableHeader,
	TableRow,
} from "@/components/ui/table";
import {
	getZtcComparisonMetrics,
	type ZtcComparisonSummary,
	type ZtcComparisonTotals,
} from "@/flows/ztc-production/lib/ztc-project-comparison";
import { cn } from "@/lib/utils/utils";
import { useZtcProjectComparison } from "./useZtcProjectComparison";
import { ZtcProjectComparisonChart } from "./ZtcProjectComparisonChart";

const numbers = new Intl.NumberFormat("lv-LV", { maximumFractionDigits: 1 });
const currency = new Intl.NumberFormat("lv-LV", {
	style: "currency",
	currency: "EUR",
});
const summaryNumbers = new Intl.NumberFormat("lv-LV", {
	minimumFractionDigits: 2,
	maximumFractionDigits: 2,
});
const laborNumbers = new Intl.NumberFormat("lv-LV", {
	minimumFractionDigits: 2,
	maximumFractionDigits: 4,
});
const summaryValue = (value: number | null, format = summaryNumbers) =>
	value == null ? "—" : format.format(value);
const unitLabel = (unit: string) =>
	unit === "m2" ? "m²" : unit === "m3" ? "m³" : unit;
const signed = (value: number) =>
	`${value > 0 ? "+" : ""}${numbers.format(value)}`;

function Variance({ total }: { total: ZtcComparisonTotals }) {
	const metrics = getZtcComparisonMetrics(total);
	return (
		<div
			className={cn(
				"tabular-nums",
				metrics.difference != null && metrics.difference > 0
					? "text-amber-800 dark:text-amber-300"
					: metrics.difference != null
						? "text-emerald-800 dark:text-emerald-300"
						: "text-muted-foreground",
			)}
		>
			<span className="font-medium">
				{metrics.variance != null
					? `${signed(metrics.variance)} %`
					: metrics.difference != null
						? `${signed(metrics.difference)} st.`
						: "—"}
			</span>
		</div>
	);
}

function Coverage({ total }: { total: ZtcComparisonTotals }) {
	const coverage = getZtcComparisonMetrics(total).coverage;
	return (
		<span className="tabular-nums">
			{coverage == null ? "—" : `${numbers.format(coverage)} %`}
		</span>
	);
}

function SummaryCells({ summary }: { summary: ZtcComparisonSummary }) {
	const difference = summary.laborNormTotal.hoursDifference;
	const tone =
		difference == null
			? ""
			: difference > 0
				? "text-amber-800 dark:text-amber-300"
				: "text-emerald-800 dark:text-emerald-300";
	return (
		<>
			<TableCell className="text-right tabular-nums">
				{summaryValue(summary.elementM2)}
			</TableCell>
			<TableCell className={cn("text-right tabular-nums", tone)}>
				{summaryValue(summary.technicalHours)}
			</TableCell>
			<TableCell className="text-right tabular-nums">
				{summaryValue(summary.laborNormTotal.plannedHours)}
			</TableCell>
			<TableCell className={cn("text-right tabular-nums", tone)}>
				{summaryValue(summary.laborNormTotal.actual, laborNumbers)}
			</TableCell>
			<TableCell className="text-right tabular-nums">
				{summaryValue(summary.laborNormTotal.planned, laborNumbers)}
			</TableCell>
			<TableCell className="text-right tabular-nums">
				{summaryValue(summary.hours)}
			</TableCell>
			<TableCell className="text-right tabular-nums">
				{summaryValue(summary.money, currency)}
			</TableCell>
			<TableCell className="text-right tabular-nums">
				{summaryValue(summary.costPerM2, currency)}
			</TableCell>
		</>
	);
}

function summaryVariance(summary: ZtcComparisonSummary) {
	const norm = summary.laborNormTotal;
	return norm.plannedHours != null &&
		norm.plannedHours > 0 &&
		norm.hoursDifference != null
		? norm.hoursDifference / norm.plannedHours
		: null;
}

export function ZtcProjectComparisonPage() {
	const taskId = useId();
	const sortId = useId();
	const breakdownId = useId();
	const { data, loading, refreshing, error, denied, refresh } =
		useZtcProjectComparison();
	const [taskKey, setTaskKey] = useState("");
	const [sort, setSort] = useState("variance");
	const [selectedKey, setSelectedKey] = useState<string | null>(null);
	const taskOptions = useMemo(() => {
		const tasks = new Map<
			string,
			{ key: string; name: string; unit: string }
		>();
		for (const site of data?.sites ?? [])
			for (const project of site.projects)
				for (const task of project.tasks) tasks.set(task.key, task);
		return [...tasks.values()].sort(
			(a, b) =>
				a.name.localeCompare(b.name, "lv") || a.unit.localeCompare(b.unit),
		);
	}, [data]);
	const activeTask = taskOptions.find((task) => task.key === taskKey);
	const projects = useMemo(() => {
		const result = (data?.sites ?? []).flatMap((site) =>
			site.projects.flatMap((project) => {
				const tasks = taskKey
					? project.tasks.filter((task) => task.key === taskKey)
					: project.tasks;
				if (taskKey && !tasks.length) return [];
				return [
					{
						...project,
						siteId: site.siteId,
						siteName: site.name,
						selectionKey: JSON.stringify([site.siteId, project.key]),
						tasks,
						summary: taskKey ? tasks[0].summary : project.summary,
					},
				];
			}),
		);
		return result.sort((a, b) => {
			if (sort === "name") return a.name.localeCompare(b.name, "lv");
			if (sort === "hours")
				return (
					b.summary.hours - a.summary.hours ||
					a.name.localeCompare(b.name, "lv")
				);
			const av = summaryVariance(a.summary);
			const bv = summaryVariance(b.summary);
			return av == null
				? bv == null
					? a.name.localeCompare(b.name, "lv")
					: 1
				: bv == null
					? -1
					: bv - av;
		});
	}, [data, taskKey, sort]);
	const selected =
		projects.find((project) => project.selectionKey === selectedKey) ??
		projects[0];
	const unassignedHours =
		data?.sites.reduce(
			(sum, site) => sum + site.unassignedAdditionalHours,
			0,
		) ?? 0;

	return (
		<section
			className="min-w-0 space-y-6"
			data-performance-ready={data ? "ztc-project-comparison" : undefined}
		>
			<header className="flex flex-wrap items-start justify-between gap-4">
				<h1 className="text-2xl font-semibold">Projektu salīdzinājums</h1>
				<FimaProjectNavigationLink
					href="/dashboard/sites"
					className={buttonVariants({ variant: "outline" })}
				>
					Izvēlēties projektu
				</FimaProjectNavigationLink>
			</header>
			{denied ? (
				<p role="alert" className="rounded-lg border p-6">
					Jums nav piekļuves ZTC projektu salīdzinājumam.
				</p>
			) : (
				<>
					<div className="flex flex-wrap items-end gap-4">
						<label
							className="grid max-w-full gap-2 text-sm font-medium"
							htmlFor={taskId}
						>
							Darbu veids
							<select
								id={taskId}
								className="h-10 max-w-full rounded-md border bg-background px-3 text-sm focus-visible:outline-2 focus-visible:outline-ring"
								value={taskKey}
								onChange={(event) => setTaskKey(event.target.value)}
							>
								<option value="">Visi ražošanas darbi</option>
								{taskOptions.map((task) => (
									<option key={task.key} value={task.key}>
										{task.name} · {unitLabel(task.unit)}
									</option>
								))}
								{taskKey && !activeTask ? (
									<option value={taskKey}>Darbs vairs nav pieejams</option>
								) : null}
							</select>
						</label>
						<label
							className="grid min-w-0 max-w-full gap-2 text-sm font-medium"
							htmlFor={sortId}
						>
							Kārtošana
							<select
								id={sortId}
								className="h-10 min-w-0 max-w-full rounded-md border bg-background px-3 text-sm focus-visible:outline-2 focus-visible:outline-ring"
								value={sort}
								onChange={(event) => setSort(event.target.value)}
							>
								<option value="variance">Lielākais normas pārsniegums</option>
								<option value="hours">Visvairāk stundu</option>
								<option value="name">Projekta nosaukums</option>
							</select>
						</label>
						<Button
							variant="outline"
							className="sm:ml-auto"
							disabled={refreshing}
							aria-busy={refreshing}
							onClick={() => void refresh?.()}
						>
							{refreshing ? "Atjaunina…" : "Atjaunot"}
						</Button>
					</div>
					{error ? (
						<div role="alert" className="rounded-lg border p-4 text-sm">
							<p>
								{error}
								{data ? " Tiek rādīti iepriekš saglabātie dati." : ""}
							</p>
						</div>
					) : null}
					{!data && (loading || refreshing) ? (
						<output
							aria-label="Ielādē projektu salīdzinājumu"
							className="space-y-4"
						>
							{[0, 1, 2, 3].map((key) => (
								<Skeleton key={key} className="h-12 w-full" />
							))}
						</output>
					) : data && !projects.length ? (
						<div className="rounded-lg border p-6">
							<h2 className="text-lg font-medium">Nav salīdzināmu ierakstu</h2>
						</div>
					) : data ? (
						<>
							<ZtcProjectComparisonChart
								projects={projects}
								selectedKey={selected?.selectionKey ?? null}
								onSelect={setSelectedKey}
							/>
							<Table aria-label="Projektu salīdzinājums">
								<TableHeader>
									<TableRow>
										<TableHead>Projekts</TableHead>
										{[
											"Elementu laukums, m²",
											"Tehniskās stundas",
											"Plānotās stundas",
											"Faktiskā izstrāde, st./m²",
											"Plānotā izstrāde, st./m²",
											"Kopējās stundas",
											"Kopējās izmaksas",
											"Izmaksas uz m²",
										].map((label) => (
											<TableHead
												key={label}
												className="whitespace-normal text-right"
											>
												{label}
											</TableHead>
										))}
									</TableRow>
								</TableHeader>
								<TableBody>
									{projects.map((project) => (
										<TableRow
											key={project.selectionKey}
											data-state={
												selected?.selectionKey === project.selectionKey
													? "selected"
													: undefined
											}
										>
											<TableCell className="max-w-xs whitespace-normal">
												<button
													type="button"
													className="text-left font-medium underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-ring"
													aria-pressed={
														selected?.selectionKey === project.selectionKey
													}
													aria-controls={breakdownId}
													onClick={() => setSelectedKey(project.selectionKey)}
												>
													{project.name}
													{data.sites.length > 1
														? ` · ${project.siteName}`
														: ""}
												</button>
											</TableCell>
											<SummaryCells summary={project.summary} />
										</TableRow>
									))}
								</TableBody>
							</Table>
							{selected ? (
								<section
									id={breakdownId}
									className="space-y-4"
									aria-label="Projekta darbu sadalījums"
								>
									<div className="flex flex-wrap items-center justify-between gap-4">
										<h2 className="text-xl font-semibold">
											{selected.name}
											{data.sites.length > 1 ? ` · ${selected.siteName}` : ""}
										</h2>
										<FimaProjectNavigationLink
											href={`/dashboard/sites/${selected.siteId}/dashboard`}
											className={buttonVariants({ variant: "outline" })}
										>
											Atvērt žurnālu
										</FimaProjectNavigationLink>
									</div>
									<Table aria-label={`Darbu sadalījums: ${selected.name}`}>
										<TableHeader>
											<TableRow>
												<TableHead>Darbs</TableHead>
												<TableHead className="text-right">Apjoms</TableHead>
												<TableHead className="text-right">
													Stundas kopā
												</TableHead>
												<TableHead className="text-right">
													Faktiskās / normas st.
												</TableHead>
												<TableHead className="text-right">Novirze</TableHead>
												<TableHead className="text-right">
													Salīdzinātās stundas, %
												</TableHead>
											</TableRow>
										</TableHeader>
										<TableBody>
											{selected.tasks.map((task) => (
												<TableRow key={task.key}>
													<TableCell className="max-w-sm whitespace-normal">
														{task.name}
													</TableCell>
													<TableCell className="text-right tabular-nums">
														{numbers.format(task.quantity)}{" "}
														{unitLabel(task.unit)}
													</TableCell>
													<TableCell className="text-right tabular-nums">
														{numbers.format(task.hours)}
													</TableCell>
													<TableCell className="text-right tabular-nums">
														{task.comparedRecords
															? `${numbers.format(task.comparedHours)} / ${numbers.format(task.plannedHours)}`
															: "—"}
													</TableCell>
													<TableCell className="text-right">
														<Variance total={task} />
													</TableCell>
													<TableCell className="text-right">
														<Coverage total={task} />
													</TableCell>
												</TableRow>
											))}
										</TableBody>
									</Table>
								</section>
							) : null}
						</>
					) : null}
					{unassignedHours > 0 && !taskKey ? (
						<p className="text-sm">
							Papildu darbi bez projekta: {numbers.format(unassignedHours)} st.
						</p>
					) : null}
				</>
			)}
		</section>
	);
}
