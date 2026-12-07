"use client";

import { RefreshCw } from "lucide-react";
import { useRouter } from "next/navigation";
import { useRef, useState, useTransition } from "react";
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
	type LimeniComparisonRecord,
	type LimeniProjectComparisonData,
	limeniComparisonGroupIds,
	limeniComparisonGroups,
	limeniWorkCostPerSquareMetre,
} from "../lib/limeni-project-comparison";

const number = new Intl.NumberFormat("lv-LV", { maximumFractionDigits: 2 });
const date = new Intl.DateTimeFormat("lv-LV", {
	dateStyle: "short",
	timeZone: "Europe/Riga",
});

type IncompleteWork = {
	project: string;
	group: LimeniComparisonGroup;
	records: LimeniComparisonRecord[];
};

export function LimeniProjectComparisonPage({
	data,
}: {
	data: LimeniProjectComparisonData;
}) {
	const router = useRouter();
	const [refreshing, refresh] = useTransition();
	const detailTrigger = useRef<HTMLButtonElement>(null);
	const [incompleteWork, setIncompleteWork] = useState<IncompleteWork | null>(
		null,
	);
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
						Forma 2 faktiskās izmaksas par rasējumos izmērīto m² vai Begin darba
						izmaksas par faktisko m² projektos bez tāmes.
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
																setIncompleteWork({
																	project: row.name,
																	group: id,
																	records,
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
				open={incompleteWork !== null}
				onOpenChange={(open) => {
					if (!open) setIncompleteWork(null);
				}}
			>
				{incompleteWork && (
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
								{incompleteWork.project} ·{" "}
								{limeniComparisonGroups[incompleteWork.group].label}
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
									{incompleteWork.records.map((record) => (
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
