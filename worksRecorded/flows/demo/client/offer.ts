import { DEMO_PROJECT_NAME } from "../constants";
import { windowPositions, windowTotal } from "../windows";
import fixture from "./fixture.json";

export const offerNumber = "OZ-2026-01";
const currency = new Intl.NumberFormat("lv-LV", {
	style: "currency",
	currency: "EUR",
});

export function money(cents: number) {
	return currency.format(cents / 100);
}

export const baseScope =
	"Grīdu izbūve, iekšdarbi un inženiertīklu izbūve 1. un 2. stāvā.";

export const proposal = {
	customer: "SIA Ozolu mājokļi",
	contact: "Laura Bērziņa",
	email: "laura@ozoli.example",
	phone: "+371 20 000 026",
	manager: "Jānis Ozols",
	start: "2026-11-03",
	deadline: "2026-11-30",
	warrantyMonths: "24",
	scope:
		"20 PVC logu izgatavošana un montāža 1. un 2. stāvā. Ailu uzmērīšana, trīskāršs stiklojums, piegāde, šuvju blīvēšana, iekšējās un ārējās palodzes, furnitūras regulēšana.",
	terms:
		"Norēķini par pieņemtajiem darbiem 14 dienu laikā pēc rēķina saņemšanas.",
};

const lines = windowPositions.map(({ group, position: item }) => ({
	code: item.code,
	category: group,
	name: item.name,
	quantity: item.plannedQuantity,
	unit: item.unit,
	cents: Math.round(item.plannedTotalCost * 100),
}));

export const offerGroups = [...new Set(lines.map((item) => item.category))].map(
	(category) => {
		const items = lines.filter((item) => item.category === category);
		return {
			category,
			items,
			subtotal: items.reduce((sum, item) => sum + item.cents, 0),
		};
	},
);
export const total = fixture.snapshot.forma2.data.clientCosts.positions.reduce(
	(sum, item) =>
		item.kind === "work" ? sum + Math.round(item.plannedTotalCost * 100) : sum,
	windowTotal,
);

export function downloadFile(name: string, file: Blob) {
	const url = URL.createObjectURL(file);
	const link = document.createElement("a");
	link.href = url;
	link.download = name;
	link.click();
	window.setTimeout(() => URL.revokeObjectURL(url), 30000);
}

export function downloadOffer() {
	const rows = [
		[DEMO_PROJECT_NAME, offerNumber],
		["Pozīcija", "Sadaļa", "Darbs", "Daudzums", "Mērv.", "Summa (EUR)"],
		...lines.map((item) => [
			item.code,
			item.category,
			item.name,
			String(item.quantity).replace(".", ","),
			item.unit,
			(item.cents / 100).toFixed(2).replace(".", ","),
		]),
		["", "", "Kopā", "", "", (windowTotal / 100).toFixed(2).replace(".", ",")],
	];
	const csv = rows
		.map((row) =>
			row.map((field) => `"${field.replaceAll('"', '""')}"`).join(";"),
		)
		.join("\r\n");
	downloadFile(
		`Tāme-${offerNumber}.csv`,
		new Blob(["\uFEFF", csv], { type: "text/csv;charset=utf-8" }),
	);
}
