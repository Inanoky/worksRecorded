import { review, type statusLabels } from "./approvals";
import { invoices } from "./deliveries";
import type { LocalData } from "./store";

type CustomerBill = {
	id: string;
	number: string;
	date: string;
	due: string;
	subject: string;
	cents: number;
};
type Payment = { id: string; invoiceId: string; date: string; cents: number };
export type Ledger = {
	bills: CustomerBill[];
	deadlines: Record<string, string>;
	payments: Payment[];
};
export type AccountingCommand =
	| {
			type: "bill";
			number: string;
			date: string;
			due: string;
			subject: string;
			amount: string;
	  }
	| { type: "deadline"; invoiceId: string; due: string }
	| { type: "payment"; invoiceId: string; date: string; amount: string }
	| { type: "undo"; invoiceId: string; paymentId: string };

const initial: Ledger = {
	bills: [
		{
			id: "oz-r-002",
			number: "OZ-R-002",
			date: "2026-11-20",
			due: "2026-12-04",
			subject: "Novembrī izpildītie darbi",
			cents: 342000,
		},
		{
			id: "oz-r-001",
			number: "OZ-R-001",
			date: "2026-11-10",
			due: "2026-11-24",
			subject: "Pirmais darbu posms",
			cents: 468000,
		},
	],
	deadlines: {},
	payments: [
		{
			id: "receipt-1",
			invoiceId: "oz-r-001",
			date: "2026-11-18",
			cents: 468000,
		},
		{
			id: "receipt-2",
			invoiceId: "oz-r-002",
			date: "2026-11-25",
			cents: 120000,
		},
	],
};

const rigaDay = new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Riga" });
function accountingDay() {
	const today = rigaDay.format(new Date());
	return today < "2026-11-25" ? "2026-11-25" : today;
}
function validDate(day: string) {
	return (
		/^\d{4}-\d{2}-\d{2}$/.test(day) &&
		Number.isFinite(Date.parse(day)) &&
		new Date(day).toISOString().slice(0, 10) === day
	);
}
export function defaultDeadline(date: string) {
	if (!validDate(date)) return "";
	const end = new Date(date);
	end.setUTCDate(end.getUTCDate() + 14);
	return end.toISOString().slice(0, 10);
}
export function parseAmount(amount: string) {
	const text = amount.trim();
	if (!/^\d+([.,]\d{1,2})?$/.test(text))
		throw Error("Norādiet summu ar ne vairāk kā divām zīmēm aiz komata.");
	const [euros, fraction = ""] = text.split(/[.,]/);
	const cents = Number(euros) * 100 + Number(fraction.padEnd(2, "0"));
	if (!Number.isSafeInteger(cents) || cents <= 0)
		throw Error("Norādiet derīgu summu virs nulles.");
	return cents;
}
type Entry = Omit<CustomerBill, "due"> & {
	approval: keyof typeof statusLabels | null;
	due: string;
};
export function accounts(data: LocalData, today = accountingDay()) {
	const ledger = data.accounting ?? initial;
	function balance(entry: Entry): AccountRow {
		const due = ledger.deadlines[entry.id] ?? entry.due;
		const payments = ledger.payments
			.filter((p) => p.invoiceId === entry.id)
			.sort((a, b) => b.date.localeCompare(a.date));
		const paid = payments.reduce((sum, p) => sum + p.cents, 0);
		const remaining = entry.cents - paid;
		const overdue =
			remaining > 0 && !!due && due < today && entry.approval !== "rejected";
		const payable = entry.approval === null || entry.approval === "approved";
		return { ...entry, due, payments, paid, remaining, overdue, payable };
	}
	const income = ledger.bills.map((bill) =>
		balance({ ...bill, approval: null }),
	);
	const expenses = invoices(data.snapshot.forma2.data.clientCosts).map(
		(bill) => {
			const date =
				bill.date && Number.isFinite(Date.parse(bill.date))
					? rigaDay.format(new Date(bill.date))
					: "";
			return balance({
				id: bill.id,
				number: bill.number,
				subject: bill.supplier,
				cents: bill.cents,
				date,
				due: defaultDeadline(date),
				approval: review(data.approvals, bill.id).status,
			});
		},
	);
	const approved = expenses.filter((r) => r.payable);
	const rows = [...income, ...expenses];
	const overdue = rows
		.filter((r) => r.overdue)
		.sort((a, b) => a.due.localeCompare(b.due));
	const movements = rows
		.flatMap((row) => row.payments.map((payment) => ({ row, payment })))
		.sort((a, b) => b.payment.date.localeCompare(a.payment.date));
	const received = sumOf(income, "paid");
	const paid = sumOf(expenses, "paid");
	return {
		today,
		income,
		expenses,
		approved,
		overdue,
		movements,
		received,
		paid,
		billed: sumOf(income, "cents"),
		toCollect: sumOf(income, "remaining"),
		toPay: sumOf(approved, "remaining"),
		cash: received - paid,
	};
}
export type Accounts = ReturnType<typeof accounts>;
export type AccountRow = Entry & {
	payments: Payment[];
	paid: number;
	remaining: number;
	overdue: boolean;
	payable: boolean;
};
export function sumOf(
	rows: AccountRow[],
	field: "paid" | "cents" | "remaining",
): number {
	return rows.reduce((total, row) => total + row[field], 0);
}

function checkDeadline(date: string, due: string) {
	if (!validDate(due) || due < date)
		throw Error("Apmaksas termiņš nevar būt pirms rēķina datuma.");
}
export function applyAccounting(
	data: LocalData,
	command: AccountingCommand,
	today = accountingDay(),
): Ledger {
	const ledger = data.accounting ?? initial;
	if (command.type === "bill") {
		const number = command.number.trim();
		const subject = command.subject.trim();
		const { date, due } = command;
		if (!number || !subject) throw Error("Ievadiet rēķina numuru un aprakstu.");
		if (
			ledger.bills.some((b) => b.number.toLowerCase() === number.toLowerCase())
		)
			throw Error("Šāds rēķina numurs jau pastāv.");
		if (!validDate(date) || date > today)
			throw Error("Pārbaudiet rēķina datumu.");
		checkDeadline(date, due);
		const bill = {
			id: crypto.randomUUID(),
			date,
			due,
			number,
			subject,
			cents: parseAmount(command.amount),
		};
		return { ...ledger, bills: [bill, ...ledger.bills] };
	}
	const { income, expenses } = accounts(data, today);
	const row = [...income, ...expenses].find((r) => r.id === command.invoiceId);
	if (!row) throw Error("Rēķins nav atrasts.");
	if (command.type === "deadline") {
		checkDeadline(row.date, command.due);
		return {
			...ledger,
			deadlines: { ...ledger.deadlines, [row.id]: command.due },
		};
	}
	if (command.type === "undo") {
		if (!row.payments.some((p) => p.id === command.paymentId))
			throw Error("Maksājums nav atrasts.");
		return {
			...ledger,
			payments: ledger.payments.filter((p) => p.id !== command.paymentId),
		};
	}
	if (!row.payable)
		throw Error("Vispirms apstipriniet piegādātāja rēķinu sadaļā Rēķini.");
	const cents = parseAmount(command.amount);
	if (cents > row.remaining) throw Error("Summa pārsniedz rēķina atlikumu.");
	const { date } = command;
	if (!validDate(date) || date < row.date || date > today)
		throw Error("Maksājuma datumam jābūt starp rēķina datumu un šodienu.");
	const payment = { id: crypto.randomUUID(), invoiceId: row.id, date, cents };
	return { ...ledger, payments: [payment, ...ledger.payments] };
}

export function checkPaidInvoices(before: LocalData, after: LocalData) {
	const ledger = before.accounting;
	if (!ledger) return;
	const paidIds = new Set(
		ledger.payments
			.map((p) => p.invoiceId)
			.filter((id) => !ledger.bills.some((b) => b.id === id)),
	);
	if (!paidIds.size) return;
	const next = invoices(after.snapshot.forma2.data.clientCosts);
	for (const bill of invoices(before.snapshot.forma2.data.clientCosts)) {
		if (!paidIds.has(bill.id)) continue;
		const updated = next.find((item) => item.id === bill.id);
		if (!updated || updated.cents !== bill.cents || updated.date !== bill.date)
			throw Error(
				"Pirms rēķina datu maiņas atceliet reģistrētos maksājumus sadaļā Izdevumi.",
			);
	}
}
