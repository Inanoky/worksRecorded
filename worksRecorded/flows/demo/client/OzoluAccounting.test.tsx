import { fireEvent, render, screen, within } from "@testing-library/react";
import { useSyncExternalStore } from "react";
import { accounts } from "./accounting";
import { currentView, navigate, openAccounting } from "./navigation";
import { OzoluAccounting } from "./OzoluAccounting";
import { OzoluOverview } from "./OzoluOverview";
import { money } from "./offer";

let store: typeof import("./store");
const previous = globalThis.structuredClone;
beforeAll(async () => {
	globalThis.structuredClone = (value) => JSON.parse(JSON.stringify(value));
	store = await import("./store");
});
afterAll(() => {
	globalThis.structuredClone = previous;
	localStorage.clear();
});
function Accounting() {
	const data = useSyncExternalStore(store.subscribe, store.getData);
	return (
		<OzoluAccounting data={data} active save={store.saveAccounting}>
			<div>Material table</div>
		</OzoluAccounting>
	);
}
function enter(field: string, value: string) {
	fireEvent.change(screen.getByLabelText(field), { target: { value } });
}
test("accounting opens the existing warehouse and links supplier details directly to the right approval", () => {
	navigate("warehouse");
	render(<Accounting />);
	expect(screen.getByText("Neto naudas plūsma")).toBeVisible();
	fireEvent.click(screen.getByText("Materiāli"));
	const table = screen.getByText("Material table");
	expect(table).toBeVisible();
	fireEvent.click(screen.getByText("Kopsavilkums"));
	expect(table).not.toBeVisible();
	fireEvent.click(screen.getByText("Materiāli"));
	expect(table).toBeVisible();
	fireEvent.click(screen.getByText("Izdevumi"));
	const supplier = accounts(store.getData()).expenses[0];
	enter("Meklēt rēķinus", supplier.number);
	expect(screen.getAllByRole("row")).toHaveLength(2);
	fireEvent.click(screen.getByText(supplier.number));
	expect(screen.queryByText("Reģistrēt apmaksu")).not.toBeInTheDocument();
	fireEvent.click(screen.getByText("Atvērt sadaļā Rēķini"));
	expect(currentView()).toBe("invoices");
	expect(new URLSearchParams(location.hash.split("?")[1]).get("invoice")).toBe(
		supplier.id,
	);
	expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
});
test("a customer invoice and partial payment persist, update overview and permit correction", () => {
	openAccounting("income");
	const screenView = render(<Accounting />);
	fireEvent.click(screen.getByText("Jauns rēķins"));
	enter("Rēķina numurs", "OZ-R-003");
	enter("Summa, EUR", "105,30");
	enter("Apraksts", "Papildu darbi");
	fireEvent.click(screen.getByText("Pievienot rēķinu"));
	fireEvent.click(screen.getByText("OZ-R-003"));
	enter("Maksājuma summa, EUR", "120");
	fireEvent.click(screen.getByText("Reģistrēt saņemto maksājumu"));
	expect(screen.getByRole("alert")).toHaveTextContent("pārsniedz");
	enter("Maksājuma summa, EUR", "50,20");
	fireEvent.click(screen.getByText("Reģistrēt saņemto maksājumu"));
	expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
	expect(accounts(store.getData())).toMatchObject({
		billed: 820530,
		toCollect: 227510,
		received: 593020,
	});
	expect(localStorage.getItem("worksrecorded:ozolu:client:v4")).toContain(
		"OZ-R-003",
	);
	screenView.unmount();
	const overview = render(<OzoluOverview data={store.getData()} />);
	expect(document.body.textContent?.replace(/\s/g, "")).toContain(
		money(227510).replace(/\s/g, ""),
	);
	fireEvent.click(screen.getByText("OZ-R-003"));
	overview.unmount();
	render(<Accounting />);
	const dialog = within(screen.getByRole("dialog"));
	fireEvent.click(dialog.getByText("Atcelt ierakstu"));
	fireEvent.click(dialog.getByText("Apstiprināt atcelšanu"));
	expect(accounts(store.getData()).received).toBe(588000);
});
