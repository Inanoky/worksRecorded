import {
	accounts,
	applyAccounting,
	checkPaidInvoices,
	defaultDeadline,
	sumOf,
} from "./accounting";
import { initialApprovals, processApproval } from "./approvals";
import fixture from "./fixture.json";
import type { LocalData } from "./store";

const day = "2026-12-04";
const fresh = (): LocalData => ({ ...fixture, approvals: initialApprovals() });
test("prior Ozolu data retains its customer balances and derives all supplier totals from material rows", () => {
	const data = fresh();
	const book = accounts(data, day);
	expect(book).toMatchObject({
		received: 588000,
		billed: 810000,
		toCollect: 222000,
		paid: 0,
		toPay: 0,
		cash: 588000,
	});
	expect(book.expenses).toHaveLength(4);
	expect(sumOf(book.expenses, "cents")).toBe(252979);
	expect(book.overdue).toHaveLength(4);
	expect(accounts(data, "2026-12-05").overdue).toHaveLength(5);
	expect(book.income[0]).toMatchObject({
		remaining: 222000,
		paid: 120000,
		overdue: false,
	});
	expect(defaultDeadline("2026-12-22")).toBe("2027-01-05");
});
test("customer billing validates invoice number, cents and dates and tracks a rescheduled partial receipt", () => {
	const data = fresh();
	const bill = {
		type: "bill",
		number: "R-3",
		date: "2026-11-25",
		subject: "Darbi",
		amount: "150,25",
		due: "2026-12-01",
	} as const;
	for (const amount of ["-1", "1.999", "3e2", "", "0,00"])
		expect(() => applyAccounting(data, { ...bill, amount }, day)).toThrow();
	for (const due of ["2026-11-24", "2026-11-31", ""])
		expect(() => applyAccounting(data, { ...bill, due }, day)).toThrow();
	data.accounting = applyAccounting(data, bill, day);
	expect(() =>
		applyAccounting(data, { ...bill, number: "  r-3 " }, day),
	).toThrow("jau pastāv");
	const invoiceId = accounts(data, day).income[0].id;
	const payment = {
		type: "payment",
		date: day,
		amount: "50.25",
		invoiceId,
	} as const;
	for (const date of ["2026-11-24", "2026-12-05"])
		expect(() => applyAccounting(data, { ...payment, date }, day)).toThrow();
	data.accounting = applyAccounting(data, payment, day);
	expect(accounts(data, day).income[0]).toMatchObject({
		paid: 5025,
		remaining: 10000,
		overdue: true,
	});
	data.accounting = applyAccounting(
		data,
		{ type: "deadline", invoiceId, due: "2026-12-10" },
		day,
	);
	expect(accounts(data, day).income[0].overdue).toBe(false);
	expect(() =>
		applyAccounting(data, { ...payment, amount: "100,01" }, day),
	).toThrow("pārsniedz");
});
test("supplier payments follow the real approval steps, cannot be lost to warehouse edits and can be reversed", () => {
	const data = fresh();
	const row = accounts(data, day).expenses[0];
	const invoiceCaseId = row.id;
	const payment = {
		type: "payment",
		invoiceId: row.id,
		date: day,
		amount: "50,55",
	} as const;
	expect(() => applyAccounting(data, payment, day)).toThrow("apstipriniet");
	processApproval(
		data.approvals,
		{ invoiceCaseId, decision: "submit" },
		row.cents,
	);
	for (let i = 0; i < 3; i++) {
		expect(() => applyAccounting(data, payment, day)).toThrow("apstipriniet");
		processApproval(data.approvals, { invoiceCaseId, decision: "approve" });
	}
	expect(accounts(data, day).toPay).toBe(row.cents);
	data.accounting = applyAccounting(data, payment, day);
	const book = accounts(data, day);
	expect(book).toMatchObject({
		paid: 5055,
		cash: 582945,
		toPay: row.cents - 5055,
	});
	const changed: LocalData = JSON.parse(JSON.stringify(data));
	changed.snapshot.forma2.data.clientCosts.sources = [];
	expect(() => checkPaidInvoices(data, changed)).toThrow("Izdevumi");
	const paymentId = book.expenses[0].payments[0].id;
	data.accounting = applyAccounting(
		data,
		{ type: "undo", invoiceId: row.id, paymentId },
		day,
	);
	expect(accounts(data, day)).toMatchObject({
		paid: 0,
		cash: 588000,
		toPay: row.cents,
	});
	expect(() => checkPaidInvoices(data, changed)).not.toThrow();
});
test("rejected invoices cannot become payable or be counted as overdue", () => {
	const data = fresh();
	const row = accounts(data, day).expenses[0];
	processApproval(
		data.approvals,
		{ invoiceCaseId: row.id, decision: "submit" },
		row.cents,
	);
	processApproval(data.approvals, {
		invoiceCaseId: row.id,
		decision: "reject",
		comment: "Dublikāts",
	});
	expect(accounts(data, day).expenses[0]).toMatchObject({
		overdue: false,
		payable: false,
		approval: "rejected",
	});
});

test("warehouse invoice dates and payment deadlines follow the same Riga calendar day as Rēķini", () => {
	const data: LocalData = JSON.parse(JSON.stringify(fresh()));
	const materials = data.snapshot.forma2.data.clientCosts.sources;
	for (const line of materials) {
		if (line.invoiceNumber === "OM-2026-114")
			line.warehouse = { invoiceDate: "2026-11-09T22:00:00.000Z" };
	}
	const bill = accounts(data, day).expenses.find(
		(row) => row.number === "OM-2026-114",
	);
	expect(bill).toMatchObject({ date: "2026-11-10", due: "2026-11-24" });
});
