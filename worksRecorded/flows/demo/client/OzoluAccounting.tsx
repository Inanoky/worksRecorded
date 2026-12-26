"use client";

import { ArrowDownLeft, ArrowUpRight, ChevronRight, Plus } from "lucide-react";
import { type ReactNode, useEffect, useState } from "react";
import { WorkspaceView } from "@/components/projects/WorkspaceActivity";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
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
import { AccountingDialog } from "./AccountingDialog";
import { ApprovalStatus } from "./ApprovalStatus";
import {
	type AccountingCommand,
	type AccountRow,
	type Accounts,
	accounts,
	sumOf,
} from "./accounting";
import { navigate, openAccounting, useAccountingRoute } from "./navigation";
import { money } from "./offer";
import { dateLabel, useProjectDetails } from "./project";
import type { LocalData } from "./store";

const tabs = [
	["summary", "Kopsavilkums"],
	["income", "Ieņēmumi"],
	["expenses", "Izdevumi"],
	["materials", "Materiāli"],
] as const;
function openRow(row: AccountRow) {
	openAccounting(row.approval ? "expenses" : "income", row.id);
}

function Summary({ book }: { book: Accounts }) {
	const pending = book.expenses.filter(
		(r) => !r.payable && r.approval !== "rejected" && r.remaining > 0,
	);
	return (
		<div className="space-y-5">
			<div className="grid gap-3 md:grid-cols-3">
				<Card className="gap-2 border-emerald-900 bg-emerald-950 p-5 text-white shadow-none">
					<h2 className="text-sm font-medium">Neto naudas plūsma</h2>
					<p className="text-2xl font-semibold tabular-nums">
						{money(book.cash)}
					</p>
					<p className="text-xs leading-5 text-emerald-100">
						Saņemts {money(book.received)} · Samaksāts {money(book.paid)}
					</p>
				</Card>
				{(
					[
						[
							"income",
							"Jāsaņem no pasūtītāja",
							book.toCollect,
							`Izrakstīti rēķini par ${money(book.billed)}`,
						],
						[
							"expenses",
							"Jāmaksā piegādātājiem",
							book.toPay,
							"Vēl nav apstiprināti (" +
								pending.length +
								") · " +
								money(sumOf(pending, "remaining")),
						],
					] as const
				).map(([tab, title, value, hint]) => (
					<button
						type="button"
						key={tab}
						onClick={() => openAccounting(tab)}
						className="grid gap-2 rounded-xl border bg-card p-5 text-left hover:border-emerald-600"
					>
						<span className="flex items-center justify-between text-sm font-medium">
							{title}
							<ChevronRight className="size-4 text-muted-foreground" />
						</span>
						<span className="text-2xl font-semibold tabular-nums">
							{money(value)}
						</span>
						<span className="text-xs leading-5 text-muted-foreground">
							{hint}
						</span>
					</button>
				))}
			</div>
			<div className="grid items-start gap-5 lg:grid-cols-2">
				<Card className="min-w-0 gap-2 p-5 shadow-none">
					<h2 className="font-semibold">
						Kavētie rēķini ({book.overdue.length})
					</h2>
					{!book.overdue.length && (
						<p className="text-sm text-muted-foreground">Nav kavētu rēķinu.</p>
					)}
					{book.overdue.map((row) => (
						<button
							type="button"
							key={row.id}
							className="flex items-center justify-between gap-3 border-t py-3 text-left text-sm hover:bg-muted/40"
							onClick={() => openRow(row)}
						>
							<span className="min-w-0 break-words">
								<span className="font-medium">{row.number}</span> ·{" "}
								{row.subject}
								<span className="block text-xs text-red-700 dark:text-red-400">
									Termiņš {dateLabel(row.due)}
								</span>
							</span>
							<span className="text-right font-medium tabular-nums">
								{money(row.remaining)}
								<span className="block text-xs text-muted-foreground">
									{!row.approval
										? "Jāsaņem"
										: row.payable
											? "Jāmaksā"
											: "Nav apstiprināts"}
								</span>
							</span>
						</button>
					))}
				</Card>
				<Card className="min-w-0 gap-2 p-5 shadow-none">
					<h2 className="font-semibold">Pēdējie maksājumi</h2>
					{!book.movements.length && (
						<p className="text-sm text-muted-foreground">
							Nav reģistrētu maksājumu.
						</p>
					)}
					{book.movements.slice(0, 6).map(({ payment, row }) => (
						<button
							type="button"
							key={payment.id}
							onClick={() => openRow(row)}
							className="flex items-center gap-3 border-t py-3 text-left text-sm hover:bg-muted/40"
						>
							{row.approval ? (
								<ArrowUpRight className="size-4 shrink-0" />
							) : (
								<ArrowDownLeft className="size-4 shrink-0 text-emerald-700" />
							)}
							<span className="mr-auto min-w-0 break-words">
								{row.number}
								<span className="block text-xs text-muted-foreground">
									{dateLabel(payment.date)}
								</span>
							</span>
							<span
								className={cn(
									"font-medium tabular-nums",
									!row.approval && "text-emerald-700 dark:text-emerald-300",
								)}
							>
								{row.approval ? "−" : "+"}
								{money(payment.cents)}
							</span>
						</button>
					))}
				</Card>
			</div>
		</div>
	);
}

function Register({
	book,
	expense,
	customer,
}: {
	book: Accounts;
	expense: boolean;
	customer: string;
}) {
	const [search, setSearch] = useState("");
	const [filter, setFilter] = useState("all");
	const rows = expense ? book.expenses : book.income;
	const visible = rows.filter((row) => {
		if (filter === "overdue" && !row.overdue) return false;
		if (filter === "open" && !(row.remaining > 0 && row.payable)) return false;
		if (filter === "paid" && !(row.remaining === 0 && row.paid > 0))
			return false;
		return `${row.number} ${row.subject}`
			.toLocaleLowerCase("lv")
			.includes(search.trim().toLocaleLowerCase("lv"));
	});
	const paidLabel = expense ? "Samaksāts" : "Saņemts";
	return (
		<div className="space-y-4">
			<div className="flex flex-wrap items-center justify-between gap-3">
				<div>
					<h2 className="font-semibold">
						{expense ? "Piegādātāju rēķini" : customer}
					</h2>
					<p className="text-sm text-muted-foreground">
						{expense
							? "Apstiprināšana notiek sadaļā Rēķini. Apmaksu reģistrē pēc apstiprināšanas."
							: "Pasūtītājam izrakstītie rēķini un saņemtie maksājumi"}
					</p>
				</div>
				{expense ? (
					<Button
						size="sm"
						variant="outline"
						onClick={() => navigate("invoices")}
					>
						Atvērt Rēķinus <ChevronRight />
					</Button>
				) : (
					<Button size="sm" onClick={() => openAccounting("income", "new")}>
						<Plus />
						Jauns rēķins
					</Button>
				)}
			</div>
			<div className="flex flex-wrap items-center gap-2">
				<Input
					value={search}
					onChange={(event) => setSearch(event.target.value)}
					className="w-full sm:max-w-xs"
					aria-label="Meklēt rēķinus"
					placeholder={
						expense
							? "Rēķina numurs vai piegādātājs"
							: "Rēķina numurs vai apraksts"
					}
				/>
				<select
					className="h-9 rounded-md border bg-background px-2 text-sm"
					aria-label="Apmaksas filtrs"
					value={filter}
					onChange={(event) => setFilter(event.target.value)}
				>
					<option value="all">Visi rēķini</option>
					<option value="open">
						{expense ? "Jāmaksā (apstiprināti)" : "Jāsaņem"}
					</option>
					<option value="overdue">Kavētie</option>
					<option value="paid">Apmaksātie</option>
				</select>
				<p className="ml-auto text-sm text-muted-foreground">
					{paidLabel} {money(sumOf(visible, "paid"))} ·{" "}
					{expense ? "Jāmaksā" : "Jāsaņem"}{" "}
					{money(
						sumOf(
							visible.filter((r) => r.payable),
							"remaining",
						),
					)}
				</p>
			</div>
			<Card className="gap-0 overflow-hidden py-0 shadow-none">
				<Table aria-label={expense ? "Izdevumi" : "Ieņēmumi"}>
					<TableHeader className="bg-muted/40">
						<TableRow>
							<TableHead className="pl-4">Rēķins</TableHead>
							<TableHead>{expense ? "Piegādātājs" : "Apraksts"}</TableHead>
							{expense && <TableHead>Apstiprināšana</TableHead>}
							<TableHead>Termiņš</TableHead>
							<TableHead className="text-right">Summa</TableHead>
							<TableHead className="text-right">{paidLabel}</TableHead>
							<TableHead className="text-right">Atlikums</TableHead>
							<TableHead>Apmaksa</TableHead>
							<TableHead>
								<span className="sr-only">Darbības</span>
							</TableHead>
						</TableRow>
					</TableHeader>
					<TableBody>
						{visible.map((row) => (
							<TableRow key={row.id}>
								<TableCell className="py-3 pl-4">
									<button
										className="font-medium text-emerald-700 hover:underline dark:text-emerald-300"
										type="button"
										onClick={() => openRow(row)}
									>
										{row.number}
									</button>
									<div className="text-xs text-muted-foreground">
										{row.date ? dateLabel(row.date) : "—"}
									</div>
								</TableCell>
								<TableCell className="min-w-36 max-w-60 whitespace-normal break-words">
									{row.subject}
								</TableCell>
								{row.approval && (
									<TableCell>
										<button
											type="button"
											aria-label={`Atvērt apstiprināšanu · ${row.number}`}
											onClick={() => navigate("invoices", row.id)}
										>
											<ApprovalStatus status={row.approval} />
										</button>
									</TableCell>
								)}
								<TableCell
									className={
										row.overdue ? "text-red-700 dark:text-red-400" : ""
									}
								>
									{row.due ? dateLabel(row.due) : "—"}
									{row.overdue && <div className="text-xs">Kavēts</div>}
								</TableCell>
								{(["cents", "paid", "remaining"] as const).map((field) => (
									<TableCell key={field} className="text-right tabular-nums">
										{money(row[field])}
									</TableCell>
								))}
								<TableCell
									className={
										row.remaining === 0 && row.paid > 0
											? "text-emerald-700 dark:text-emerald-300"
											: ""
									}
								>
									{row.cents <= 0 || (row.approval === "rejected" && !row.paid)
										? "—"
										: !row.remaining
											? "Apmaksāts"
											: row.paid
												? "Daļēja"
												: "Nav apmaksāts"}
								</TableCell>
								<TableCell className="pr-3 text-right">
									<Button
										variant="outline"
										size="sm"
										onClick={() => openRow(row)}
									>
										{row.payable && row.remaining > 0
											? "Reģistrēt maksājumu"
											: "Skatīt"}
									</Button>
								</TableCell>
							</TableRow>
						))}
						{!visible.length && (
							<TableRow>
								<TableCell
									className="py-8 text-center text-muted-foreground"
									colSpan={expense ? 9 : 8}
								>
									Rēķini nav atrasti.
								</TableCell>
							</TableRow>
						)}
					</TableBody>
				</Table>
			</Card>
		</div>
	);
}

export function OzoluAccounting({
	data,
	save,
	children,
	active,
}: {
	data: LocalData;
	save: (command: AccountingCommand) => void;
	children: ReactNode;
	active: boolean;
}) {
	const { tab, entry } = useAccountingRoute();
	const materials = tab === "materials";
	const [visitedMaterials, setVisitedMaterials] = useState(false);
	useEffect(() => {
		if (materials) setVisitedMaterials(true);
	}, [materials]);
	const { sales } = useProjectDetails();
	const book = accounts(data);
	const selected =
		tab === "expenses" || tab === "income"
			? book[tab].find((row) => row.id === entry)
			: undefined;
	return (
		<div
			className={cn("space-y-5", tab !== "materials" && "mx-auto max-w-7xl")}
		>
			<div className="flex flex-wrap items-center justify-between gap-3">
				<h1 className="text-2xl font-semibold tracking-tight">Grāmatvedība</h1>
				<nav
					aria-label="Grāmatvedības sadaļas"
					className="flex flex-wrap gap-1 rounded-lg bg-muted p-1"
				>
					{tabs.map(([value, label]) => (
						<Button
							variant={value === tab ? "outline" : "ghost"}
							key={value}
							size="sm"
							aria-current={value === tab ? "page" : undefined}
							onClick={() => openAccounting(value)}
						>
							{label}
						</Button>
					))}
				</nav>
			</div>
			{tab === "summary" && <Summary book={book} />}
			{(tab === "income" || tab === "expenses") && (
				<Register
					key={tab}
					book={book}
					expense={tab === "expenses"}
					customer={sales.customer}
				/>
			)}
			{(materials || visitedMaterials) && (
				<div hidden={!materials} inert={!materials}>
					<WorkspaceView active={active && materials}>{children}</WorkspaceView>
				</div>
			)}
			{active && (selected || (tab === "income" && entry === "new")) && (
				<AccountingDialog
					key={entry}
					customer={sales.customer}
					row={selected}
					today={book.today}
					save={save}
					close={() => openAccounting(tab)}
				/>
			)}
		</div>
	);
}
