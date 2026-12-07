"use client";

import { RefreshCw } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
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

export function LimeniProjectComparisonPage({
	data,
}: {
	data: LimeniProjectComparisonData;
}) {
	const router = useRouter();
	const [refreshing, refresh] = useTransition();
	const [selectedGroup, setSelectedGroup] =
		useState<LimeniComparisonGroup | null>(null);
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
											<div className="grid w-full grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1 p-2 text-sm sm:grid-cols-[minmax(0,12rem)_minmax(0,1fr)_6rem]">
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
													<span className="sr-only">
														{" "}
														eiro par kvadrātmetru
													</span>
													{incomplete && (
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
									<TableRow key={row.id}>
										<TableCell className="font-medium">{row.name}</TableCell>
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
				</>
			) : (
				<p className="rounded-lg border p-4 text-sm text-muted-foreground">
					Vēl nav projektu ar importētu Forma 2 tāmi.
				</p>
			)}
		</section>
	);
}
