import * as XLSX from "xlsx";
import { resolveImportedLocation, serialCounts, toolWarnings } from "./model";
import { readToolWorkbook } from "./workbook";

function workbookBytes(rows: unknown[][]) {
	const workbook = XLSX.utils.book_new();
	const sheet = XLSX.utils.aoa_to_sheet(rows);
	XLSX.utils.book_append_sheet(workbook, sheet, "Instrumenti");
	return XLSX.write(workbook, {
		type: "array",
		bookType: "xlsx",
	}) as ArrayBuffer;
}

const title = [
	"No",
	"Iegādes\r\ndatums",
	"Instrumenta nosaukums",
	"Modelis",
	"Ražotājs",
	"Sērijas nr\r\nSvarīgs priekš Hilti",
	"Īpašnieks\r\nFleet vai\r\nSB STOMME",
	"Garantijas termiņš",
	"Kur Atrodas?\r\n(Objekta nosaukums, remontā, noliktavā)",
];

it("reads the sample layout with an offset header, full and partial dates, and incomplete serials", () => {
	const bytes = workbookBytes([
		[],
		[null, "Instrumentu un cita vērtīgā aprīkojuma uzskaite"],
		[],
		[null, ...title],
		[
			null,
			null,
			new Date(Date.UTC(2023, 0, 1)),
			"Kompresors",
			220,
			"STANLEY",
			"00123",
			null,
			null,
			"Tallbohov",
		],
		[
			null,
			null,
			2026.12,
			"Akumulators",
			"B22",
			"HILTI",
			"2?345",
			"Fleet",
			"68593?",
			null,
		],
		[
			null,
			null,
			null,
			"Putekļusūcējs",
			null,
			"NILFISK",
			" ",
			null,
			null,
			"Noliktavā",
		],
	]);
	const tools = readToolWorkbook(bytes);
	expect(tools).toHaveLength(3);
	expect(tools[0]).toMatchObject({
		name: "Kompresors",
		model: "220",
		serialNumber: "00123",
		purchaseDate: "2023-01-01",
		owner: null,
		location: "Tallbohov",
		sourceSheet: "Instrumenti",
		sourceRow: 5,
	});
	expect(tools[1]).toMatchObject({
		purchaseDate: "2026-12",
		serialNumber: "2?345",
		owner: "Hilti Fleet",
		warrantyUntil: "68593?",
		location: null,
	});
	expect(tools[2].serialNumber).toBeNull();
	expect(readToolWorkbook(bytes).map((tool) => tool.sourceKey)).toEqual(
		tools.map((tool) => tool.sourceKey),
	);
});

it("keeps identical inventory lines separate, with stable import keys", () => {
	const row = [null, 2026.12, "Akumulators", "B22", "Hilti", 504917377];
	const tools = readToolWorkbook(workbookBytes([title, row, row]));
	expect(tools).toHaveLength(2);
	expect(tools[0].sourceKey).not.toBe(tools[1].sourceKey);
	expect(tools[0].serialNumber).toBe("504917377");
	const counts = serialCounts(tools);
	expect(
		toolWarnings({ ...tools[0], ...resolveImportedLocation(null, []) }, counts),
	).toContain("Sērijas nr. atkārtojas");
});

it("maps known project names uniquely and preserves all unresolved locations", () => {
	const projects = [{ id: "project-a", name: "Tallbohov" }];
	expect(resolveImportedLocation(" tallbohov ", projects)).toEqual({
		locationKind: "project",
		locationSiteId: "project-a",
		locationName: "Tallbohov",
	});
	expect(
		resolveImportedLocation("Tallbohov", [
			...projects,
			{ id: "project-b", name: "Tallbohov" },
		]),
	).toMatchObject({
		locationKind: "unmapped",
		locationSiteId: null,
		locationName: "Tallbohov",
	});
	expect(resolveImportedLocation("Remontā", projects)).toMatchObject({
		locationKind: "repair",
		locationSiteId: null,
	});
	expect(resolveImportedLocation("Noliktavā", projects)).toMatchObject({
		locationKind: "warehouse",
		locationSiteId: null,
	});
	expect(resolveImportedLocation(null, projects)).toMatchObject({
		locationKind: "unknown",
		locationSiteId: null,
	});
});

it("rejects rows with inventory data but no name and unsupported spreadsheets", () => {
	expect(() =>
		readToolWorkbook(
			workbookBytes([title, [null, null, null, "Model", null, "123"]]),
		),
	).toThrow("trūkst instrumenta nosaukuma");
	expect(() =>
		readToolWorkbook(workbookBytes([["Unrelated", "Sheet"]])),
	).toThrow("nav instrumentu saraksta");
});

it("normalizes month and Latvian date text and preserves the precision of formatted Excel dates", () => {
	const workbook = XLSX.utils.book_new();
	const sheet = XLSX.utils.aoa_to_sheet([
		title,
		[null, "2026-12", "Month", null, null, "1"],
		[null, "7.2.2026", "Day", null, null, "2"],
		[
			null,
			new Date(Date.UTC(2026, 9, 15)),
			"Excel month format",
			null,
			null,
			"3",
		],
		[null, 2026.1, "Numeric October", null, null, "4"],
		[null, "31.02.2026", "Invalid", null, null, "5"],
	]);
	sheet.B4.z = "yyyy-mm";
	sheet.B5.z = "0.00";
	XLSX.utils.book_append_sheet(workbook, sheet, "Instrumenti");
	const bytes = XLSX.write(workbook, {
		type: "array",
		bookType: "xlsx",
	}) as ArrayBuffer;
	expect(readToolWorkbook(bytes).map((tool) => tool.purchaseDate)).toEqual([
		"2026-12",
		"2026-02-07",
		"2026-10",
		"2026-10",
		"31.02.2026",
	]);
});
