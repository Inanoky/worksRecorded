"use client";

import { RefreshCw, X } from "lucide-react";
import { useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogHeader,
	DialogTitle,
} from "@/components/ui/dialog";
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
const date = new Intl.DateTimeFormat("lv-LV", {
	dateStyle: "short",
	timeZone: "Europe/Riga",
});

const filterSelectClass =
	"h-9 max-w-full rounded-md border bg-background px-3 text-sm focus-visible:outline-ring";

type DataCoverageFilter = "all" | "complete" | "partial";

export function LimeniProjectComparisonPage({
	data,
	refreshing,
	onRefresh,
}: {
	data: LimeniProjectComparisonData;
	refreshing: boolean;
	onRefresh: () => void;
}) {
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
	const [selectedGroup, setSelectedGroup] =
		useState<LimeniComparisonGroup | null>(null);
	const [projectIds, setProjectIds] = useState<ReadonlySet<string>>(
		() => new Set(),
	);
	const [coverage, setCoverage] = useState<DataCoverageFilter>("all");
	function toggleProject(id: string) {
		setProjectIds((previous) => {
			const next = new Set(previous);
			if (!next.delete(id)) next.add(id);
			return next;
		});
	}
	const group =
		selectedGroup ??
		[...limeniComparisonGroupIds].sort((a, b) => {
			const count = (id: LimeniComparisonGroup) =>
				data.projects.filter(
					(project) => limeniWorkCostPerSquareMetre(project.works[id]) !== null,
				).length;
			return count(b) - count(a);
		})[0];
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
	const activeGroup = limeniComparisonGroups[group];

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
				<Button variant="outline" disabled={refreshing} onClick={onRefresh}>
					<RefreshCw
						aria-hidden="true"
						className={cn(refreshing && "motion-safe:animate-spin")}
					/>
					{refreshing ? "Atjauno…" : "Atjaunot"}
				</Button>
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
							<span className="ml-auto text-sm text-muted-foreground">
								€/m²
							</span>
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
						{chartRows.length ? (
							<ul aria-label="Projektu likmes" className="space-y-1">
								{chartRows.map((row) => {
									const rate = row.rate ?? 0;
									return (
										<li key={row.id}>
											<div className="grid w-full grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1 p-2 text-sm sm:grid-cols-[minmax(0,12rem)_minmax(0,1fr)_6rem]">
												<span className="truncate" title={row.name}>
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
														className="block h-full rounded-sm"
														style={{
															width: `${maxRate ? (Math.abs(rate) / maxRate) * 100 : 0}%`,
															backgroundColor: activeGroup.color,
														}}
													/>
												</span>
												<span className="text-right font-medium tabular-nums">
													{number.format(rate)}
													<span className="sr-only">
														{" "}
														eiro par kvadrātmetru
													</span>
													{row.incomplete && (
														<>
															<span aria-hidden="true">*</span>
															<span className="sr-only">, nepilnīgi dati</span>
														</>
													)}
												</span>
											</div>
										</li>
									);
								})}
							</ul>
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
