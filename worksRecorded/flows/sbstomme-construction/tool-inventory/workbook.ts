import { createHash } from "node:crypto";
import * as XLSX from "xlsx";
import {
	normalizedOwner,
	normalizedText,
	normalizeInventoryDate,
	type ToolFields,
} from "./model";

export const MAX_IMPORT_BYTES = 4 * 1024 * 1024;
export const MAX_IMPORT_ROWS = 5000;

const headers = {
	name: /^(instrumenta nosaukums|nosaukums|tool name)$/,
	model: /^(modelis|model)$/,
	manufacturer: /^(ražotājs|manufacturer)$/,
	serialNumber: /^(sērijas (nr|numurs)|serial number)(\b|\s|$)/,
	owner: /^(īpašnieks|owner)(\s|$)/,
	purchaseDate: /^(iegādes datums|purchase date)$/,
	warrantyUntil: /^(garantijas termiņš|warranty until|warranty expiry)$/,
	location: /^(kur atrodas|atrašanās vieta|location)(\s|$)/,
	responsiblePerson: /^(atbildīgā persona|responsible person)$/,
} satisfies Record<keyof ToolFields | "location", RegExp>;

type Field = keyof typeof headers;
type Columns = Partial<Record<Field, number>>;
export type WorkbookTool = ToolFields & {
	location: string | null;
	sourceKey: string;
	sourceSheet: string;
	sourceRow: number;
};

function cellText(cell: XLSX.CellObject | undefined): string | null {
	if (!cell || cell.v === undefined || cell.v === null) return null;
	if (cell.t === "e") throw new Error("Excel šūnā ir kļūda.");
	const value =
		typeof cell.v === "number" && /^0\d+$/.test(cell.w ?? "")
			? cell.w
			: String(cell.v);
	return value?.trim() || null;
}

function cellDate(cell: XLSX.CellObject | undefined, date1904: boolean) {
	if (cell?.t === "n" && cell.z && XLSX.SSF.is_date(cell.z)) {
		const date = XLSX.SSF.parse_date_code(Number(cell.v), { date1904 });
		if (date) {
			const year = String(date.y).padStart(4, "0");
			const month = String(date.m).padStart(2, "0");
			return `${year}-${month}-${String(date.d).padStart(2, "0")}`;
		}
	}
	const value = cellText(cell);
	const month = /^(\d{4})[.-](0[1-9]|1[0-2])$/.exec(value ?? "");
	return month ? `${month[1]}-${month[2]}` : value;
}

function normalizedCellDate(
	cell: XLSX.CellObject | undefined,
	value: string | null,
) {
	const format =
		typeof cell?.z === "string"
			? cell.z.replace(/"[^"]*"|\[[^\]]*\]|\\./g, "")
			: "";
	const displayedMonth =
		cell?.t === "n" && /^\d{4}[.-](0[1-9]|1[0-2])$/.test(cell.w ?? "")
			? cell.w
			: undefined;
	const normalized = normalizeInventoryDate(displayedMonth ?? value);
	if (
		normalized &&
		cell?.t === "n" &&
		XLSX.SSF.is_date(format) &&
		/[ym]/i.test(format) &&
		!/d/i.test(format)
	) {
		return normalized.slice(0, 7);
	}
	return normalized;
}

function findColumns(sheet: XLSX.WorkSheet, range: XLSX.Range) {
	for (let row = range.s.r; row <= Math.min(range.e.r, range.s.r + 30); row++) {
		const columns: Columns = {};
		for (let col = range.s.c; col <= range.e.c; col++) {
			const value = normalizedText(
				cellText(sheet[XLSX.utils.encode_cell({ r: row, c: col })]) ?? "",
			)
				.replace(/[.?:(]/g, " ")
				.replace(/\s+/g, " ")
				.trim();
			for (const [field, pattern] of Object.entries(headers)) {
				if (pattern.test(value)) columns[field as Field] = col;
			}
		}
		if (columns.name !== undefined && columns.serialNumber !== undefined)
			return { row, columns };
	}
	return null;
}

export function readToolWorkbook(bytes: ArrayBuffer): WorkbookTool[] {
	const workbook = XLSX.read(bytes, { type: "array", cellNF: true });
	const tools: WorkbookTool[] = [];
	const occurrences = new Map<string, number>();
	const date1904 = Boolean(workbook.Workbook?.WBProps?.date1904);
	for (const sheetName of workbook.SheetNames) {
		const sheet = workbook.Sheets[sheetName];
		if (!sheet["!ref"]) continue;
		const range = XLSX.utils.decode_range(sheet["!ref"]);
		if (
			range.e.r - range.s.r > MAX_IMPORT_ROWS + 31 ||
			range.e.c - range.s.c > 100
		) {
			throw new Error(`Lapa “${sheetName}” pārsniedz importa apjomu.`);
		}
		const header = findColumns(sheet, range);
		if (!header) continue;
		for (let row = header.row + 1; row <= range.e.r; row++) {
			const cell = (field: Field) => {
				const col = header.columns[field];
				return col === undefined
					? undefined
					: sheet[XLSX.utils.encode_cell({ r: row, c: col })];
			};
			const text = (field: Field) => cellText(cell(field));
			const values = {
				name: text("name") ?? "",
				model: text("model"),
				manufacturer: text("manufacturer"),
				serialNumber: text("serialNumber"),
				owner: normalizedOwner(text("owner")),
				purchaseDate: cellDate(cell("purchaseDate"), date1904),
				warrantyUntil: cellDate(cell("warrantyUntil"), date1904),
				responsiblePerson: text("responsiblePerson"),
				location: text("location"),
			};
			if (!Object.values(values).some(Boolean)) continue;
			if (!values.name)
				throw new Error(
					`Lapā “${sheetName}”, rindā ${row + 1} trūkst instrumenta nosaukuma.`,
				);
			if (Object.values(values).some((value) => value && value.length > 500)) {
				throw new Error(
					`Lapā “${sheetName}”, rindā ${row + 1} ir pārāk garš lauks.`,
				);
			}
			const fingerprint = createHash("sha256")
				.update(JSON.stringify(values))
				.digest("hex");
			const occurrence = (occurrences.get(fingerprint) ?? 0) + 1;
			occurrences.set(fingerprint, occurrence);
			tools.push({
				...values,
				purchaseDate: normalizedCellDate(
					cell("purchaseDate"),
					values.purchaseDate,
				),
				warrantyUntil: normalizedCellDate(
					cell("warrantyUntil"),
					values.warrantyUntil,
				),
				sourceKey: `${fingerprint}:${occurrence}`,
				sourceSheet: sheetName,
				sourceRow: row + 1,
			});
			if (tools.length > MAX_IMPORT_ROWS)
				throw new Error(
					`Vienā reizē var importēt līdz ${MAX_IMPORT_ROWS} instrumentiem.`,
				);
		}
	}
	if (!tools.length)
		throw new Error(
			"Excel failā nav instrumentu saraksta ar nosaukuma un sērijas numura kolonnām.",
		);
	return tools;
}
