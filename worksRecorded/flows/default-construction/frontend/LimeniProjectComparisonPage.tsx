"use client";

import { RefreshCw, X } from "lucide-react";
import { useId, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogHeader,
	DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import {
	Table,
	TableBody,
	TableCell,
	TableHead,
	TableHeader,
	TableRow,
} from "@/components/ui/table";
import { cn } from "@/lib/utils/utils";
import {
	type LimeniComparisonGroup,
	type LimeniProjectComparisonData,
	limeniComparisonGroupIds,
	limeniComparisonGroups,
	limeniWorkCostPerSquareMetre,
} from "../lib/limeni-project-comparison";
import { LimeniComparisonProjectPicker } from "./LimeniComparisonProjectPicker";

const number = new Intl.NumberFormat("lv-LV", { maximumFractionDigits: 2 });
const benchmarkNumber = new Intl.NumberFormat("lv-LV", {
	maximumFractionDigits: 2,
	useGrouping: false,
});
const date = new Intl.DateTimeFormat("lv-LV", {
	dateStyle: "short",
	timeZone: "Europe/Riga",
});

const filterSelectClass =
	"h-9 max-w-full rounded-md border bg-background px-3 text-sm focus-visible:outline-ring";
const plotColumns = "sm:grid-cols-[minmax(0,12rem)_minmax(0,1fr)_6rem]";

const benchmarkStatuses = {
	below: { label: "Zem normas", color: "bg-emerald-600 dark:bg-emerald-500" },
	equal: { label: "Atbilst normai", color: "bg-muted-foreground" },
	above: { label: "Virs normas", color: "bg-red-600 dark:bg-red-500" },
};

type DataCoverageFilter = "all" | "complete" | "partial";

export function LimeniProjectComparisonPage({
	data,
	refreshing,
	checkedAt,
	onRefresh,
}: {
	data: LimeniProjectComparisonData;
	refreshing: boolean;
	checkedAt?: number;
	onRefresh: () => void;
}) {
	const benchmarkSliderId = useId();
	const detailTrigger = useRef<HTMLButtonElement>(null);
	const [detail, setDetail] = useState<{
		projectId: string;
		group: LimeniComparisonGroup;
	} | null>(null);
	const detailProject = detail
		? data.projects.find((project) => project.id === detail.projectId)
		: null;
	const detailRecords =
		detail && detailProject
			? (detailProject.works[detail.group]?.incompleteRecords ?? [])
			: [];
	const [projectIds, setProjectIds] = useState<ReadonlySet<string>>(
		() => new Set(),
	);
	const [coverage, setCoverage] = useState<DataCoverageFilter>("all");
	const [benchmarks, setBenchmarks] = useState<
		Partial<Record<LimeniComparisonGroup, string>>
	>({});
	function toggleProject(id: string) {
		setProjectIds((previous) => {
			const next = new Set(previous);
			if (!next.delete(id)) next.add(id);
			return next;
		});
	}
	const [group, setSelectedGroup] = useState<LimeniComparisonGroup>(
		() =>
			[...limeniComparisonGroupIds].sort((a, b) => {
				const count = (id: LimeniComparisonGroup) =>
					data.projects.filter(
						(project) =>
							limeniWorkCostPerSquareMetre(project.works[id]) !== null,
					).length;
				return count(b) - count(a);
			})[0],
	);
	const rows = data.projects
		.map((project) => {
			const work = project.works[group];
			const incomplete = Boolean(work?.missingArea || work?.missingCost);
			return {
				...project,
				rate: limeniWorkCostPerSquareMetre(work),
				incomplete,
			};
		})
		.sort(
			(a, b) =>
				(a.rate ?? Infinity) - (b.rate ?? Infinity) ||
				a.name.localeCompare(b.name, "lv"),
		);
	const comparable = rows.filter((row) => row.rate !== null);
	const projectOptions = [...rows].sort((a, b) =>
		a.name.localeCompare(b.name, "lv"),
	);
	const selectedProjects = projectOptions.filter(({ id }) =>
		projectIds.has(id),
	);
	const selectedIds = new Set(selectedProjects.map(({ id }) => id));
	const chartRows = comparable.filter(
		(row) =>
			(!selectedIds.size || selectedIds.has(row.id)) &&
			(coverage === "all" ||
				coverage === (row.incomplete ? "partial" : "complete")),
	);
	const maxRate = Math.max(
		0,
		...comparable.map(({ rate }) => Math.abs(rate ?? 0)),
	);
	const middle = Math.floor(comparable.length / 2);
	const medianRate =
		comparable.length % 2
			? (comparable[middle]?.rate ?? 0)
			: ((comparable[middle - 1]?.rate ?? 0) +
					(comparable[middle]?.rate ?? 0)) /
				2;
	const defaultBenchmark = benchmarkNumber.format(Math.max(0, medianRate));
	const benchmarkInput = benchmarks[group] ?? defaultBenchmark;
	const parsedBenchmark = parseFloat(benchmarkInput.replace(",", "."));
	const benchmark = Number.isFinite(parsedBenchmark)
		? parsedBenchmark
		: Number(defaultBenchmark.replace(",", "."));
	const plotMax = Math.max(maxRate, benchmark) || 1;
	const benchmarkMax = Math.ceil(plotMax);

	function updateBenchmark(value: string) {
		setBenchmarks((previous) => ({ ...previous, [group]: value }));
	}

	return (
		<section className="min-w-0 space-y-6">
			<header className="flex flex-wrap items-start justify-between gap-4">
				<div>
					<h1 className="text-2xl font-semibold">Projektu salīdzinājums</h1>
					<p className="mt-1 text-sm text-muted-foreground">
						Forma 2 faktiskās izmaksas par rasējumos izmērīto m² vai Begin darba
						izmaksas par faktisko m² projektos bez tāmes.
					</p>
				</div>
				<div className="flex items-center gap-3">
					{checkedAt !== undefined && (
						<time
							className="text-xs text-muted-foreground"
							dateTime={new Date(checkedAt).toISOString()}
						>
							Atjaunots{" "}
							{date.format(checkedAt) === date.format(Date.now())
								? ""
								: `${date.format(checkedAt)} `}
							{new Date(checkedAt).toLocaleTimeString("lv-LV", {
								hour: "2-digit",
								minute: "2-digit",
								timeZone: "Europe/Riga",
							})}
						</time>
					)}
					<Button variant="outline" disabled={refreshing} onClick={onRefresh}>
						<RefreshCw
							aria-hidden="true"
							className={cn(refreshing && "motion-safe:animate-spin")}
						/>
						{refreshing ? "Atjauno…" : "Atjaunot"}
					</Button>
				</div>
			</header>
			{rows.length ? (
				<>
					<section
						aria-label="Projektu salīdzinājuma grafiks"
						className="space-y-4 rounded-lg border bg-card p-4 sm:p-6"
					>
						<div className="flex flex-wrap items-end gap-3">
							<label className="grid max-w-full gap-2 text-sm font-medium">
								Darbu veids
								<select
									className={filterSelectClass}
									value={group}
									onChange={(event) => {
										setSelectedGroup(
											event.target.value as LimeniComparisonGroup,
										);
									}}
								>
									{limeniComparisonGroupIds.map((id) => (
										<option key={id} value={id}>
											{limeniComparisonGroups[id].label}
										</option>
									))}
								</select>
							</label>
							<LimeniComparisonProjectPicker
								projects={projectOptions}
								selectedIds={selectedIds}
								onToggle={toggleProject}
							/>
							<label className="grid max-w-full gap-2 text-sm font-medium">
								Datu pilnīgums
								<select
									className={filterSelectClass}
									value={coverage}
									onChange={(event) =>
										setCoverage(event.target.value as DataCoverageFilter)
									}
								>
									<option value="all">Visas likmes</option>
									<option value="complete">Pilnīgi dati</option>
									<option value="partial">Nepilnīgi dati (*)</option>
								</select>
							</label>
						</div>
						{selectedProjects.length > 0 && (
							<div className="flex flex-wrap items-center gap-2">
								<ul
									aria-label="Atlasītie projekti"
									className="flex min-w-0 flex-wrap gap-2"
								>
									{selectedProjects.map(({ id, name }) => (
										<li key={id} className="min-w-0 max-w-full">
											<Button
												variant="secondary"
												type="button"
												size="sm"
												aria-label={`Noņemt ${name}`}
												title={name}
												className="h-7 max-w-full rounded-full font-normal"
												onClick={() => toggleProject(id)}
											>
												<span className="truncate">{name}</span>
												<X aria-hidden="true" className="size-3.5" />
											</Button>
										</li>
									))}
								</ul>
								<Button
									variant="ghost"
									type="button"
									size="sm"
									className="h-7 text-muted-foreground"
									onClick={() => setProjectIds(new Set())}
								>
									Notīrīt projektus
								</Button>
							</div>
						)}
						{comparable.length > 0 && (
							<div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 rounded-md border bg-background px-3 py-2">
								<div className="grid w-full min-w-0 gap-1 sm:flex sm:w-auto sm:items-center sm:gap-3">
									<label
										htmlFor={benchmarkSliderId}
										className="text-sm font-medium"
									>
										Izmaksu norma
									</label>
									<div className="flex min-w-0 items-center gap-2">
										<input
											id={benchmarkSliderId}
											type="range"
											min={0}
											max={benchmarkMax}
											step={0.01}
											value={benchmark}
											aria-valuetext={`${benchmarkNumber.format(benchmark)} eiro par kvadrātmetru`}
											className="h-8 min-w-0 flex-1 cursor-pointer accent-primary focus-visible:outline-ring sm:w-44"
											onChange={(event) =>
												updateBenchmark(
													benchmarkNumber.format(event.target.valueAsNumber),
												)
											}
										/>
										<Input
											aria-label="Izmaksu norma (€/m²)"
											inputMode="decimal"
											className="w-24 shrink-0 text-right tabular-nums"
											value={benchmarkInput}
											onChange={(event) => {
												const value = event.target.value;
												if (/^\d*(?:[,.]\d{0,2})?$/.test(value))
													updateBenchmark(value);
											}}
											onBlur={() => {
												if (benchmarks[group] !== undefined)
													updateBenchmark(benchmarkNumber.format(benchmark));
											}}
										/>
										<span className="text-sm text-muted-foreground">€/m²</span>
									</div>
								</div>
								<div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
									{Object.values(benchmarkStatuses).map(({ label, color }) => (
										<span key={label} className="flex items-center gap-1.5">
											<span
												aria-hidden="true"
												className={cn("size-2 rounded-sm", color)}
											/>
											{label}
										</span>
									))}
								</div>
							</div>
						)}
						{chartRows.length ? (
							<div className="relative isolate">
								<div
									aria-hidden="true"
									className={cn(
										"pointer-events-none absolute inset-x-2 inset-y-0 z-10 grid gap-x-3",
										plotColumns,
									)}
								>
									<span className="relative sm:col-start-2">
										<span
											data-testid="comparison-benchmark-line"
											className="absolute inset-y-0 -translate-x-1/2 border-s-2 border-dashed border-foreground/70"
											style={{ left: `${(benchmark / plotMax) * 100}%` }}
										/>
									</span>
								</div>
								<ul aria-label="Projektu likmes" className="space-y-1">
									{chartRows.map((row) => {
										const rate = row.rate ?? 0;
										const displayedRate = Number(
											benchmarkNumber.format(rate).replace(",", "."),
										);
										const status =
											displayedRate < benchmark
												? benchmarkStatuses.below
												: displayedRate > benchmark
													? benchmarkStatuses.above
													: benchmarkStatuses.equal;
										return (
											<li key={row.id}>
												<div
													className={cn(
														"grid w-full grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1 p-2 text-sm",
														plotColumns,
													)}
												>
													<span
														className="relative z-20 truncate bg-card sm:static sm:bg-transparent"
														title={row.name}
													>
														{row.name}
														{row.source === "journal" && (
															<span className="block text-xs text-muted-foreground">
																Begin · Darbs
															</span>
														)}
													</span>
													<span
														aria-hidden="true"
														className="order-3 col-span-full h-3 overflow-hidden rounded-sm bg-muted sm:order-none sm:col-span-1"
													>
														<span
															className={cn(
																"block h-full min-w-1 rounded-sm",
																status.color,
															)}
															style={{
																width: `${(Math.abs(rate) / plotMax) * 100}%`,
															}}
														/>
													</span>
													<span
														className="relative z-20 bg-card text-right font-medium tabular-nums sm:static sm:bg-transparent"
														title={status.label}
													>
														{number.format(rate)}
														<span className="sr-only">
															{" "}
															eiro par kvadrātmetru,{" "}
															{status.label.toLocaleLowerCase("lv")}
														</span>
														{row.incomplete && (
															<>
																<span aria-hidden="true">*</span>
																<span className="sr-only">
																	, nepilnīgi dati
																</span>
															</>
														)}
													</span>
												</div>
											</li>
										);
									})}
								</ul>
							</div>
						) : (
							<output className="block text-sm text-muted-foreground">
								{selectedIds.size || coverage !== "all"
									? "Šiem filtriem atbilstošu likmju nav."
									: "Šim darbu veidam vēl nav aprēķinātu likmju."}
							</output>
						)}
					</section>
					<section
						aria-label="Izmaksas pa darbu veidiem"
						className="rounded-lg border bg-card"
					>
						<Table>
							<TableHeader>
								<TableRow>
									<TableHead scope="col">Projekts</TableHead>
									{limeniComparisonGroupIds.map((id) => (
										<TableHead
											key={id}
											scope="col"
											className={cn(
												"text-right",
												id === group && "bg-muted/60 text-foreground",
											)}
										>
											{limeniComparisonGroups[id].label}{" "}
											<span className="font-normal text-muted-foreground">
												(€/m²)
											</span>
										</TableHead>
									))}
								</TableRow>
							</TableHeader>
							<TableBody>
								{rows.map((row) => (
									<TableRow key={row.id}>
										<TableCell className="font-medium">
											{row.name}
											{row.source === "journal" &&
												Object.keys(row.works).length > 0 && (
													<span className="block text-xs font-normal text-muted-foreground">
														Begin · Darbs
													</span>
												)}
										</TableCell>
										{limeniComparisonGroupIds.map((id) => {
											const total = row.works[id];
											const rate = limeniWorkCostPerSquareMetre(total);
											const records = total?.incompleteRecords ?? [];
											const value =
												rate === null
													? "—"
													: `${number.format(rate)}${records.length ? "*" : ""}`;
											return (
												<TableCell
													key={id}
													className={cn(
														"text-right tabular-nums",
														id === group && "bg-muted/40 font-medium",
													)}
												>
													{records.length ? (
														<button
															type="button"
															className="cursor-pointer rounded-sm underline decoration-dotted underline-offset-4 focus-visible:outline-2 focus-visible:outline-ring"
															aria-label={`${row.name}, ${limeniComparisonGroups[id].label}, ${value}. Skatīt nepilnīgos ierakstus`}
															onClick={(event) => {
																detailTrigger.current = event.currentTarget;
																setDetail({
																	projectId: row.id,
																	group: id,
																});
															}}
														>
															{value}
														</button>
													) : (
														value
													)}
												</TableCell>
											);
										})}
									</TableRow>
								))}
							</TableBody>
						</Table>
						<p className="border-t px-4 py-3 text-xs text-muted-foreground">
							* Nepilnīgi dati. — Nepietiek datu aprēķinam. Klikšķiniet uz
							pasvītrotas šūnas, lai skatītu, kuriem ierakstiem trūkst datu.
						</p>
					</section>
				</>
			) : (
				<p className="rounded-lg border p-4 text-sm text-muted-foreground">
					Vēl nav projektu salīdzināšanai.
				</p>
			)}
			<Dialog
				open={Boolean(detailProject && detailRecords.length)}
				onOpenChange={(open) => {
					if (!open) setDetail(null);
				}}
			>
				{detail && detailProject && (
					<DialogContent
						className="min-w-0 sm:max-w-2xl"
						onCloseAutoFocus={(event) => {
							event.preventDefault();
							detailTrigger.current?.focus();
						}}
					>
						<DialogHeader>
							<DialogTitle>Nepilnīgie ieraksti</DialogTitle>
							<DialogDescription>
								{detailProject.name} ·{" "}
								{limeniComparisonGroups[detail.group].label}
							</DialogDescription>
						</DialogHeader>
						<div className="max-h-[55vh] overflow-auto">
							<Table>
								<TableHeader>
									<TableRow>
										<TableHead scope="col">Datums</TableHead>
										<TableHead scope="col">Darbs</TableHead>
										<TableHead scope="col">Trūkst</TableHead>
									</TableRow>
								</TableHeader>
								<TableBody>
									{detailRecords.map((record) => (
										<TableRow key={record.id}>
											<TableCell className="align-top">
												{record.date ? date.format(new Date(record.date)) : "—"}
											</TableCell>
											<TableCell className="align-top whitespace-normal">
												{[record.position, record.work]
													.filter(Boolean)
													.join(" · ")}
												{record.location && (
													<span className="block text-xs text-muted-foreground">
														{record.location}
													</span>
												)}
											</TableCell>
											<TableCell className="align-top whitespace-normal">
												{[
													record.missingArea && "Platība",
													record.missingCost && "Izmaksas",
												]
													.filter(Boolean)
													.join(", ")}
											</TableCell>
										</TableRow>
									))}
								</TableBody>
							</Table>
						</div>
					</DialogContent>
				)}
			</Dialog>
		</section>
	);
}
