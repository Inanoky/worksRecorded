"use client";

import { RefreshCw } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Button, buttonVariants } from "@/components/ui/button";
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

const number = new Intl.NumberFormat("lv-LV", { maximumFractionDigits: 2 });
const money = new Intl.NumberFormat("lv-LV", {
	style: "currency",
	currency: "EUR",
});

export function LimeniProjectComparisonPage({
	data,
}: {
	data: LimeniProjectComparisonData;
}) {
	const router = useRouter();
	const [refreshing, refresh] = useTransition();
	const [selectedGroup, setSelectedGroup] =
		useState<LimeniComparisonGroup | null>(null);
	const [selectedProject, setSelectedProject] = useState<string | null>(null);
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
		.map((project) => ({
			...project,
			rate: limeniWorkCostPerSquareMetre(project.works[group]),
		}))
		.sort(
			(a, b) =>
				(a.rate ?? Infinity) - (b.rate ?? Infinity) ||
				a.name.localeCompare(b.name, "lv"),
		);
	const comparable = rows.filter((row) => row.rate !== null);
	const maxRate = Math.max(
		0,
		...comparable.map(({ rate }) => Math.abs(rate ?? 0)),
	);
	const project = rows.find(({ id }) => id === selectedProject) ?? rows[0];
	const work = project?.works[group];
	const activeGroup = limeniComparisonGroups[group];

	return (
		<section className="min-w-0 space-y-6">
			<header className="flex flex-wrap items-start justify-between gap-4">
				<div>
					<h1 className="text-2xl font-semibold">Projektu salīdzinājums</h1>
					<p className="mt-1 text-sm text-muted-foreground">
						Forma 2 faktiskās izmaksas uz rasējumos izmērīto m².
					</p>
				</div>
				<Button
					variant="outline"
					disabled={refreshing}
					onClick={() => refresh(() => router.refresh())}
				>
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
						<div className="flex flex-wrap items-end justify-between gap-3">
							<label className="grid max-w-full gap-2 text-sm font-medium">
								Darbu veids
								<select
									className="h-9 max-w-full rounded-md border bg-background px-3 text-sm focus-visible:outline-ring"
									value={group}
									onChange={(event) => {
										setSelectedGroup(
											event.target.value as LimeniComparisonGroup,
										);
										setSelectedProject(null);
									}}
								>
									{limeniComparisonGroupIds.map((id) => (
										<option key={id} value={id}>
											{limeniComparisonGroups[id].label}
										</option>
									))}
								</select>
							</label>
							<span className="text-sm text-muted-foreground">€/m²</span>
						</div>
						{comparable.length ? (
							<ul className="space-y-1">
								{comparable.map((row) => {
									const rate = row.rate ?? 0;
									const incomplete = Boolean(
										row.works[group]?.missingArea ||
											row.works[group]?.missingCost,
									);
									return (
										<li key={row.id}>
											<button
												type="button"
												className="grid w-full grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1 rounded-md p-2 text-left text-sm hover:bg-muted/50 focus-visible:outline-ring aria-pressed:bg-muted sm:grid-cols-[minmax(0,12rem)_minmax(0,1fr)_6rem]"
												aria-pressed={row.id === project?.id}
												onClick={() => setSelectedProject(row.id)}
												aria-label={`${row.name}, ${number.format(rate)} eiro par kvadrātmetru${incomplete ? ", nepilnīgi dati" : ""}`}
											>
												<span className="truncate" title={row.name}>
													{row.name}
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
													{incomplete && "*"}
												</span>
											</button>
										</li>
									);
								})}
							</ul>
						) : (
							<p className="text-sm text-muted-foreground">
								Šim darbu veidam vēl nav salīdzināmu izmaksu un izmērītās
								platības.
							</p>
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
									<TableRow
										key={row.id}
										className={
											row.id === project?.id ? "bg-muted/40" : undefined
										}
									>
										<TableCell className="font-medium">
											<button
												type="button"
												className="text-left underline-offset-4 hover:underline focus-visible:outline-ring"
												aria-pressed={row.id === project?.id}
												onClick={() => setSelectedProject(row.id)}
											>
												{row.name}
											</button>
										</TableCell>
										{limeniComparisonGroupIds.map((id) => {
											const total = row.works[id];
											const rate = limeniWorkCostPerSquareMetre(total);
											return (
												<TableCell
													key={id}
													className={cn(
														"text-right tabular-nums",
														id === group && "bg-muted/40 font-medium",
													)}
												>
													{rate === null
														? "—"
														: `${number.format(rate)}${total?.missingArea || total?.missingCost ? "*" : ""}`}
												</TableCell>
											);
										})}
									</TableRow>
								))}
							</TableBody>
						</Table>
						<p className="border-t px-4 py-3 text-xs text-muted-foreground">
							* Trūkst daļas platības vai izmaksu datu. — Nepietiek datu
							aprēķinam.
						</p>
					</section>
					{project && (
						<section
							aria-label="Atlasītā projekta izmaksas"
							className="space-y-4 rounded-lg border bg-card p-4 sm:p-6"
						>
							<div className="flex flex-wrap items-center justify-between gap-3">
								<h2 className="text-base font-semibold">
									{project.name} · {activeGroup.label}
								</h2>
								<Link
									prefetch={false}
									href={`/dashboard/sites/${project.id}/analytics`}
									className={buttonVariants({ variant: "outline", size: "sm" })}
								>
									Atvērt Forma 2
								</Link>
							</div>
							{work ? (
								<dl className="grid grid-cols-2 gap-3 text-sm sm:grid-cols-5">
									{[
										[
											"Izmērītā platība",
											work.area > 0 ? `${number.format(work.area)} m²` : "—",
										],
										["Darbs", money.format(work.laborCents / 100)],
										["Materiāli", money.format(work.materialCents / 100)],
										["Mehānismi", money.format(work.machineCents / 100)],
										[
											"Kopā uzskaitīts",
											work.pricedRecords
												? money.format(
														(work.laborCents +
															work.materialCents +
															work.machineCents) /
															100,
													)
												: "—",
										],
									].map(([label, value]) => (
										<div key={label}>
											<dt className="text-muted-foreground">{label}</dt>
											<dd className="font-medium tabular-nums">{value}</dd>
										</div>
									))}
								</dl>
							) : (
								<p className="text-sm text-muted-foreground">
									Šim darbu veidam nav piesaistītu ierakstu.
								</p>
							)}
							{project.unassignedCostCents !== 0 && (
								<p className="text-xs text-muted-foreground">
									Pozīcijām nepiesaistītās projekta izmaksas{" "}
									{money.format(project.unassignedCostCents / 100)}
								</p>
							)}
						</section>
					)}
				</>
			) : (
				<p className="rounded-lg border p-4 text-sm text-muted-foreground">
					Vēl nav projektu ar importētu Forma 2 tāmi.
				</p>
			)}
			{rows.length > 0 && data.projectsWithoutEstimate > 0 && (
				<p className="text-xs text-muted-foreground">
					Projektu skaits bez importētas Forma 2 tāmes:{" "}
					{data.projectsWithoutEstimate}.
				</p>
			)}
		</section>
	);
}
