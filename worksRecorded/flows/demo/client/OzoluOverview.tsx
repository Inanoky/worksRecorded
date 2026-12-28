import {
	ArrowRight,
	CalendarDays,
	FileText,
	Mail,
	Phone,
	ShieldCheck,
	Users,
} from "lucide-react";
import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import type { Forma2ResultRow } from "@/flows/default-construction/lib/forma2-analytics";
import { DEMO_PROJECT_NAME } from "../constants";
import { accounts, sumOf } from "./accounting";
import {
	navigate,
	openAccounting,
	openPlanningTab,
	type ViewName,
} from "./navigation";
import { OzoluGanttPreview } from "./OzoluGanttPreview";
import { money, offerNumber, total } from "./offer";
import {
	dateLabel,
	needsReview,
	projectManager,
	useProjectDetails,
	warrantyEnd,
} from "./project";
import type { LocalData } from "./store";

export function completedValue(
	rows: Pick<
		Forma2ResultRow,
		"kind" | "plannedQuantity" | "actualQuantity" | "plannedTotalCost"
	>[],
) {
	return rows.reduce((sum, row) => {
		if (
			row.kind !== "work" ||
			!row.plannedQuantity ||
			row.plannedQuantity <= 0 ||
			!row.actualQuantity ||
			row.actualQuantity <= 0
		)
			return sum;
		const fraction = Math.min(1, row.actualQuantity / row.plannedQuantity);
		return sum + Math.round(Math.round(row.plannedTotalCost * 100) * fraction);
	}, 0);
}

function Jump({ view, children }: { view: ViewName; children: ReactNode }) {
	return (
		<Button
			variant="ghost"
			size="sm"
			className="text-emerald-700 dark:text-emerald-300"
			onClick={() => navigate(view)}
		>
			{children}
			<ArrowRight />
		</Button>
	);
}
function Detail({ label, children }: { label: string; children: ReactNode }) {
	return (
		<div className="min-w-0">
			<dt className="text-xs text-muted-foreground">{label}</dt>
			<dd className="mt-1 break-words text-sm font-medium">
				{children || "—"}
			</dd>
		</div>
	);
}

export function OzoluOverview({ data }: { data: LocalData }) {
	const project = useProjectDetails();
	const { sales, team } = project;
	const manager = projectManager(project);
	const budget = data.snapshot.forma2.data;
	const done = completedValue(budget.resultRows);
	const percent = total ? Math.min(100, Math.round((done / total) * 100)) : 0;
	const {
		income: billing,
		billed,
		received,
		expenses: suppliers,
		approved,
		paid,
		toPay,
	} = accounts(data);
	const sum = sumOf(suppliers, "cents");
	const approvedSum = sumOf(approved, "cents");
	const stats = [
		["Līguma summa", total],
		["Izpildītie darbi", done],
		["Izrakstīti rēķini", billed],
		["Saņemts", received],
	] as const;
	return (
		<div className="mx-auto max-w-7xl space-y-5">
			<div className="flex flex-wrap items-center justify-between gap-3">
				<div>
					<h1 className="text-2xl font-semibold tracking-tight">Pārskats</h1>
					<p className="mt-1 text-sm text-muted-foreground">
						{DEMO_PROJECT_NAME} · {offerNumber}
					</p>
				</div>
				<Button variant="outline" onClick={() => navigate("contracts")}>
					<FileText />
					Dokumenti
				</Button>
			</div>
			<Card className="gap-0 overflow-hidden py-0 shadow-none">
				<div className="grid grid-cols-2 gap-4 p-5 md:grid-cols-4 md:gap-6">
					{stats.map(([label, amount]) => (
						<div key={label} className="min-w-0">
							<p className="text-xs text-muted-foreground sm:text-sm">
								{label}
							</p>
							<p className="mt-1 text-lg font-semibold tracking-tight tabular-nums sm:text-2xl">
								{money(amount)}
							</p>
						</div>
					))}
				</div>
				<div className="space-y-2 border-t bg-muted/20 px-5 py-4">
					<div className="flex flex-wrap items-center justify-between gap-1">
						<h2 className="text-sm font-medium">Līguma izpilde · {percent}%</h2>
						<Jump view="forma2">Budžets</Jump>
					</div>
					<div className="h-2 overflow-hidden rounded-full bg-muted">
						<div
							className="h-full rounded-full bg-emerald-600"
							style={{ width: `${percent}%` }}
						/>
					</div>
					<div className="flex flex-wrap justify-between gap-2 text-xs text-muted-foreground">
						<span>
							Izpilde aprēķināta pēc uzskaitītā darbu apjoma un tāmes cenām.
						</span>
						<span>Atlicis izpildīt {money(Math.max(0, total - done))}</span>
					</div>
				</div>
			</Card>
			<div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]">
				<div className="min-w-0 space-y-5">
					<Card className="gap-4 p-5 shadow-none">
						<div className="flex flex-wrap items-center justify-between gap-2">
							<h2 className="flex items-center gap-2 font-semibold">
								<Users className="size-4 text-emerald-700" />
								Kontaktinformācija
							</h2>
							<Jump view="team">Komanda ({team.length})</Jump>
						</div>
						<dl className="grid gap-4 sm:grid-cols-2">
							<Detail label="Pasūtītājs">{sales.customer}</Detail>
							<Detail label="Kontaktpersona">
								{sales.contact}
								{sales.phone && (
									<a
										className="mt-1 flex items-center gap-1.5 text-xs text-emerald-700 hover:underline dark:text-emerald-300"
										href={`tel:${sales.phone.replace(/[^+\d]/g, "")}`}
									>
										<Phone className="size-3 shrink-0" />
										{sales.phone}
									</a>
								)}
								{sales.email && (
									<a
										href={`mailto:${sales.email}`}
										className="mt-1 flex items-center gap-1.5 break-all text-xs text-emerald-700 hover:underline"
									>
										<Mail className="size-3 shrink-0" />
										{sales.email}
									</a>
								)}
							</Detail>
							<Detail label="Pārdošanas vadītājs">{sales.manager}</Detail>
							<Detail label="Projekta vadītājs">
								{manager?.name ?? "Nav piešķirts"}
								{manager?.email && (
									<a
										href={`mailto:${manager.email}`}
										className="mt-1 block break-all text-xs text-emerald-700 hover:underline"
									>
										{manager.email}
									</a>
								)}
							</Detail>
						</dl>
						{(!manager || needsReview(project)) && (
							<div className="flex flex-wrap items-center justify-between gap-1 rounded-md bg-muted/50 px-3 py-1 text-xs">
								<span>
									{manager
										? "Jāpārskata izmaiņas pārdošanas datos."
										: "Projekts vēl nav nodots vadītājam."}
								</span>
								<Jump view="estimate">Pārdošana</Jump>
							</div>
						)}
					</Card>
					<Card className="gap-4 p-5 shadow-none">
						<div className="flex flex-wrap items-center justify-between gap-2">
							<h2 className="flex items-center gap-2 font-semibold">
								<CalendarDays className="size-4 text-emerald-700" />
								Darbi un termiņi
							</h2>
							<Button
								variant="ghost"
								size="sm"
								className="text-emerald-700 dark:text-emerald-300"
								onClick={() => openPlanningTab(true)}
							>
								Plānošana <ArrowRight />
							</Button>
						</div>
						<p className="break-words text-sm">{sales.scope}</p>
						<dl className="grid grid-cols-2 gap-4">
							<Detail label="Darbu sākums">{dateLabel(sales.start)}</Detail>
							<Detail label="Darbu beigu termiņš">
								{dateLabel(sales.deadline)}
							</Detail>
						</dl>
						<OzoluGanttPreview data={data} />
						<div className="flex flex-wrap items-center justify-between gap-1 border-t pt-3 text-sm">
							<span className="flex items-center gap-2">
								<ShieldCheck className="size-4 text-emerald-700" />
								{sales.warrantyMonths} mēn. garantija līdz{" "}
								{dateLabel(warrantyEnd(sales))}
							</span>
							<Jump view="warranty">Garantija</Jump>
						</div>
					</Card>
				</div>
				<div className="min-w-0 space-y-5">
					<Card className="gap-4 p-5 shadow-none">
						<div className="flex flex-wrap items-center justify-between gap-2">
							<h2 className="font-semibold">Norēķini ar pasūtītāju</h2>
							<Button
								size="sm"
								variant="ghost"
								className="text-emerald-700"
								onClick={() => openAccounting("income")}
							>
								Ieņēmumi <ArrowRight />
							</Button>
						</div>
						<dl className="grid grid-cols-2 gap-3">
							<Detail label="Vēl jāsaņem">{money(billed - received)}</Detail>
							<Detail
								label={
									done >= billed ? "Izpilde bez rēķina" : "Rēķini virs izpildes"
								}
							>
								{money(Math.abs(done - billed))}
							</Detail>
						</dl>
						<div className="overflow-x-auto">
							<table className="w-full text-left text-sm">
								<thead className="text-xs text-muted-foreground">
									<tr>
										<th className="pb-2 font-medium">Rēķins</th>
										<th className="text-right font-medium">Summa</th>
										<th className="text-right font-medium">Saņemts</th>
									</tr>
								</thead>
								<tbody>
									{billing.slice(0, 3).map((r) => (
										<tr className="border-t tabular-nums" key={r.number}>
											<td className="py-2 pr-2">
												<button
													type="button"
													className="text-emerald-700 hover:underline"
													onClick={() => openAccounting("income", r.id)}
												>
													{r.number}
												</button>
												<div className="text-xs text-muted-foreground">
													{dateLabel(r.date)}
												</div>
											</td>
											<td className="whitespace-nowrap px-2 text-right">
												{money(r.cents)}
											</td>
											<td className="whitespace-nowrap text-right">
												{money(r.paid)}
											</td>
										</tr>
									))}
								</tbody>
							</table>
						</div>
						<div>
							<h3 className="text-xs text-muted-foreground">
								Apmaksas nosacījumi
							</h3>
							<p className="mt-1 break-words text-sm">{sales.terms}</p>
						</div>
					</Card>
					<Card className="gap-3 p-5 shadow-none">
						<div className="flex flex-wrap items-center justify-between gap-2">
							<h2 className="font-semibold">Piegādātāju rēķini</h2>
							<div>
								<Jump view="invoices">Rēķini</Jump>
								<Button
									size="sm"
									variant="ghost"
									className="text-emerald-700"
									onClick={() => openAccounting("expenses")}
								>
									Izdevumi <ArrowRight />
								</Button>
							</div>
						</div>
						<dl className="grid grid-cols-2 gap-3">
							<Detail label={`Saņemti (${suppliers.length})`}>
								{money(sum)}
							</Detail>
							<Detail label={`Apstiprināti (${approved.length})`}>
								{money(approvedSum)}
							</Detail>
							<Detail label="Samaksāts">{money(paid)}</Detail>
							<Detail label="Vēl jāmaksā par apstiprinātajiem rēķiniem">
								{money(toPay)}
							</Detail>
						</dl>
					</Card>
				</div>
			</div>
		</div>
	);
}
