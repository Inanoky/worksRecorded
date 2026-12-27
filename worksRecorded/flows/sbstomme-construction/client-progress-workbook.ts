import "server-only";

import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { cwd } from "node:process";
import * as XLSX from "xlsx";
import { normalizeForma2QuantityUnit } from "@/flows/default-construction/lib/forma2-quantities";
import type {
	ClientProgressReport,
	ClientProgressRow,
} from "./client-progress-report";

const spreadsheet = "http://schemas.openxmlformats.org/spreadsheetml/2006/main";
const office =
	"http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const packageRelationships =
	"http://schemas.openxmlformats.org/package/2006/relationships";
const drawing =
	"http://schemas.openxmlformats.org/drawingml/2006/spreadsheetDrawing";
const xmlStart = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';

const style = {
	plain: 0,
	title: 1,
	metadata: 2,
	heading: 3,
	text: 4,
	number: 5,
	date: 6,
	clock: 7,
	comments: 8,
	additional: 9,
	notes: 10,
	totalLabel: 11,
	total: 12,
	day: 13,
} as const;
type Style = (typeof style)[keyof typeof style];

function escapeXml(value: string) {
	return value
		.replace(
			new RegExp(
				"[\\u0000-\\u0008\\u000b\\u000c\\u000e-\\u001f\\ufffe\\uffff]",
				"g",
			),
			"",
		)
		.replace(
			/[&<>"']/gu,
			(character) =>
				({
					"&": "&amp;",
					"<": "&lt;",
					">": "&gt;",
					'"': "&quot;",
					"'": "&apos;",
				})[character] ?? character,
		);
}

function cell(
	at: string,
	value: string | number | null,
	format: Style = style.plain,
) {
	const position = `r="${at}" s="${format}"`;
	if (value === null || value === "") return `<c ${position}/>`;
	if (typeof value === "number") return `<c ${position}><v>${value}</v></c>`;
	return `<c ${position} t="inlineStr"><is><t xml:space="preserve">${escapeXml(value)}</t></is></c>`;
}

function formula(
	at: string,
	expression: string,
	value: number | null,
	format: Style,
) {
	const result = value === null ? "<v/>" : `<v>${value}</v>`;
	return `<c r="${at}" s="${format}"${value === null ? ' t="str"' : ""}><f>${escapeXml(expression)}</f>${result}</c>`;
}

function row(index: number, height: number, cells: string[]) {
	return `<row r="${index}" ht="${height}" customHeight="1">${cells.join("")}</row>`;
}

function fmt(
	font: number,
	fill: number,
	border: number,
	align: string,
	number = 0,
) {
	return `<xf numFmtId="${number}" fontId="${font}" fillId="${fill}" borderId="${border}" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyNumberFormat="1" applyAlignment="1"><alignment horizontal="${align}" vertical="center" wrapText="1"/></xf>`;
}

function stylesXml() {
	const formats = [
		fmt(0, 0, 0, "left"),
		fmt(1, 0, 0, "center"),
		fmt(0, 0, 0, "left"),
		fmt(2, 2, 1, "center"),
		fmt(0, 0, 1, "left"),
		fmt(0, 0, 1, "center"),
		fmt(0, 0, 1, "center", 165),
		fmt(0, 0, 1, "center", 166),
		fmt(0, 0, 1, "left"),
		fmt(3, 3, 1, "left"),
		fmt(0, 4, 1, "left"),
		fmt(2, 2, 1, "right"),
		fmt(2, 2, 1, "center"),
		fmt(0, 0, 1, "center"),
	];
	const font = (size: number, bold = false, color = "FF181818") =>
		`<font>${bold ? "<b/>" : ""}<sz val="${size}"/><color rgb="${color}"/><name val="Calibri"/><family val="2"/></font>`;
	const solid = (rgb: string) =>
		`<fill><patternFill patternType="solid"><fgColor rgb="${rgb}"/><bgColor indexed="64"/></patternFill></fill>`;
	const edge = (side: string) =>
		`<${side} style="thin"><color rgb="FF434343"/></${side}>`;
	return `<styleSheet xmlns="${spreadsheet}"><numFmts count="2"><numFmt numFmtId="165" formatCode="yyyy-mm-dd"/><numFmt numFmtId="166" formatCode="hh:mm"/></numFmts><fonts count="4">${font(11)}${font(16, true)}${font(11, true)}${font(11, true, "FF9C0006")}</fonts><fills count="5"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill>${solid("FFF2F2F2")}${solid("FFFFEB9C")}${solid("FFE7E6E6")}</fills><borders count="2"><border><left/><right/><top/><bottom/><diagonal/></border><border>${["left", "right", "top", "bottom"].map(edge).join("")}<diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="${formats.length}">${formats.join("")}</cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`;
}

const hoursFormat = new Intl.NumberFormat("en-GB", {
	maximumFractionDigits: 2,
	useGrouping: false,
});
const excelDate = (date: string) =>
	Date.parse(`${date}T00:00:00.000Z`) / 86_400_000 + 25_569;
const weekday = new Intl.DateTimeFormat("en-GB", {
	weekday: "short",
	timeZone: "UTC",
});
const rounded = (number: number) => Number(number.toFixed(6));

function splitComments(value: string) {
	return value.match(/[\s\S]{1,720}(?=\s|$)|[\s\S]{1,720}/gu) ?? [""];
}

function textHeight(text: string, width: number) {
	return (
		text
			.split("\n")
			.reduce(
				(lines, line) => lines + Math.max(1, Math.ceil(line.length / width)),
				0,
			) *
			15 +
		5
	);
}

function reportRows(report: ClientProgressReport) {
	const rows = [
		row(2, 26, [cell("B2", "Progress report on building site", style.title)]),
		row(3, 18, [
			cell("E3", "Employer:", style.metadata),
			cell("F3", "", style.metadata),
		]),
		row(4, 18, [
			cell("B4", "Week:", style.metadata),
			cell("C4", report.range.week, style.metadata),
			cell("E4", `Contractor: ${report.project.contractor}`, style.metadata),
		]),
		row(5, 18, [
			cell("B5", "Period:", style.metadata),
			cell(
				"C5",
				`${report.range.from} – ${report.range.through}`,
				style.metadata,
			),
			cell("E5", `Project: ${report.project.name}`, style.metadata),
		]),
		row(6, 18, [
			cell("E6", `Address: ${report.project.address}`, style.metadata),
		]),
		row(
			7,
			31,
			Object.entries({
				B: "Date",
				C: "Day",
				D: "Weather",
				E: "Planned works on site\n(part of building)",
				F: "Actual performed work\n(part of building)",
				G: "Planned Qty",
				H: "Actual Qty",
				I: "Difference",
				J: "Number Employed",
				K: "Planned Working time",
				N: "Comments and problems",
				O: "Detalizētas darba piezīmes (LV)",
			}).map(([key, text]) =>
				cell(`${key}7`, text, key === "O" ? style.notes : style.heading),
			),
		),
		row(8, 17, [
			cell("K8", "From", style.heading),
			cell("L8", "Until", style.heading),
			cell("M8", "Hours", style.heading),
		]),
	];
	const merges = [
		"B2:N2",
		"F3:K3",
		"E4:K4",
		"C5:D5",
		"E5:K5",
		"E6:K6",
		"K7:M7",
		...["B", "C", "D", "E", "F", "G", "H", "I", "J", "N", "O"].map(
			(col) => `${col}7:${col}8`,
		),
	];
	const quantities = new Map<
		string,
		{ number: number; label: string; entries: ClientProgressRow[] }
	>();
	let current = 10;
	for (const day of report.days) {
		const start = current;
		const body: {
			line: number;
			height: number;
			work: string[];
			notes: string[];
		}[] = [];
		for (const entry of day.rows) {
			const line = current++;
			const unit = entry.unit
				? normalizeForma2QuantityUnit(entry.unit)
				: "unspecified";
			const measured =
				entry.plannedQuantity !== null || entry.actualQuantity !== null;
			let summaryNumber: number | undefined;
			if (measured && unit !== "%") {
				const summary = quantities.get(unit) ?? {
					number: quantities.size + 1,
					label: unit === "gab" ? "gab" : entry.unit || "unit unspecified",
					entries: [],
				};
				summary.entries.push(entry);
				quantities.set(unit, summary);
				summaryNumber = summary.number;
			}
			const note = [
				entry.additional ? "Additional work" : "",
				entry.comments,
				entry.hours === null
					? ""
					: `Work hours: ${hoursFormat.format(entry.hours)} h`,
			]
				.filter(Boolean)
				.join("\n");
			const [comment, ...continued] = splitComments(note);
			const variance =
				entry.plannedQuantity !== null && entry.actualQuantity !== null
					? rounded(entry.actualQuantity - entry.plannedQuantity)
					: null;
			const noteStyle = entry.additional ? style.additional : style.comments;
			body.push({
				line,
				height: Math.max(
					textHeight(entry.plannedWork, 43),
					textHeight(entry.actualWork, 43),
					textHeight(comment, 50),
				),
				work: [
					cell(`E${line}`, entry.plannedWork, style.text),
					cell(`F${line}`, entry.actualWork, style.text),
					cell(`G${line}`, entry.plannedQuantity, style.number),
					cell(`H${line}`, entry.actualQuantity, style.number),
					formula(
						`I${line}`,
						`IF(COUNT(G${line}:H${line})=2,H${line}-G${line},"")`,
						variance,
						style.number,
					),
				],
				notes: [
					cell(`N${line}`, comment, noteStyle),
					cell(`O${line}`, entry.notesLv, style.notes),
					...(summaryNumber === undefined
						? []
						: [cell(`P${line}`, summaryNumber)]),
				],
			});
			for (const continuation of continued) {
				const next = current++;
				body.push({
					line: next,
					height: textHeight(continuation, 50),
					work: [..."EFGHI"].map((col) =>
						cell(`${col}${next}`, null, style.text),
					),
					notes: [cell(`N${next}`, continuation, noteStyle)],
				});
			}
		}
		if (!body.length)
			body.push({
				line: current++,
				height: 20,
				work: [cell(`F${start}`, "No work recorded", style.text)],
				notes: [],
			});
		for (const { line, height, work, notes } of body) {
			const first = line === start;
			rows.push(
				row(line, height, [
					cell(`B${line}`, first ? excelDate(day.date) : null, style.date),
					cell(
						`C${line}`,
						first ? weekday.format(new Date(`${day.date}T00:00:00Z`)) : null,
						style.day,
					),
					cell(`D${line}`, first ? day.weather : null, style.day),
					...work,
					cell(`J${line}`, first ? day.employed : null, style.day),
					cell(`K${line}`, null, style.clock),
					cell(`L${line}`, null, style.clock),
					cell(`M${line}`, null, style.number),
					...notes,
				]),
			);
		}
		if (current - start > 1)
			for (const col of "BCDJKLM")
				merges.push(`${col}${start}:${col}${current - 1}`);
		current += 1;
	}
	if (!report.days.length)
		rows.push(
			row(current++, 20, [cell("F10", "No work recorded", style.text)]),
		);
	const detailEnd = current - 1;
	const bounds = (col: string) => `$${col}$10:$${col}$${detailEnd}`;
	const unitRange = bounds("P");
	for (const [, { number, label, entries }] of [...quantities].sort(
		([a], [b]) => a.localeCompare(b),
	)) {
		const line = current++;
		const planned = entries.map(({ plannedQuantity }) => plannedQuantity);
		const actual = entries.map(({ actualQuantity }) => actualQuantity);
		const sum = (values: (number | null)[]) =>
			values.some((value) => value !== null)
				? rounded(
						values.reduce<number>((total, value) => total + (value ?? 0), 0),
					)
				: null;
		const plannedTotal = sum(planned);
		const actualTotal = sum(actual);
		const key = `$P${line}`;
		const totalFormula = (column: string) =>
			`IF(COUNTIFS(${unitRange},${key},${bounds(column)},"<>")>0,SUMIF(${unitRange},${key},${bounds(column)}),"")`;
		const incomplete = `COUNTIFS(${unitRange},${key},${bounds("G")},"<>",${bounds("H")},"")+COUNTIFS(${unitRange},${key},${bounds("G")},"",${bounds("H")},"<>")`;
		rows.push(
			row(line, 22, [
				cell(
					`F${line}`,
					quantities.size === 1 ? "SUMMARY" : `SUMMARY (${label})`,
					style.totalLabel,
				),
				formula(`G${line}`, totalFormula("G"), plannedTotal, style.total),
				formula(`H${line}`, totalFormula("H"), actualTotal, style.total),
				formula(
					`I${line}`,
					`IF(${incomplete}>0,"",H${line}-G${line})`,
					plannedTotal !== null &&
						actualTotal !== null &&
						entries.every(
							(entry) =>
								entry.plannedQuantity !== null && entry.actualQuantity !== null,
						)
						? rounded(actualTotal - plannedTotal)
						: null,
					style.total,
				),
				cell(`P${line}`, number),
			]),
		);
	}
	if (!quantities.size) {
		rows.push(
			row(current, 22, [cell(`F${current}`, "SUMMARY", style.totalLabel)]),
		);
		current += 1;
	}
	current += 1;
	merges.push(`B${current}:D${current}`, `B${current + 1}:E${current + 1}`);
	rows.push(
		row(current, 18, [
			cell(`B${current}`, "Report prepared by:", style.metadata),
		]),
		row(current + 1, 20, [
			cell(`B${current + 1}`, report.project.preparedBy, style.metadata),
		]),
		row(current + 2, 20, [
			cell(
				`F${current + 2}`,
				"Signature: ________________________",
				style.metadata,
			),
		]),
	);
	return { rows, merges, last: current + 2 };
}

function sheetXml(data: ReturnType<typeof reportRows>) {
	const widths = [2, 14, 8, 16, 51, 51, 12, 12, 12, 12, 8, 8, 8, 58, 60, 16];
	return `<worksheet xmlns="${spreadsheet}" xmlns:r="${office}"><sheetPr><pageSetUpPr fitToPage="1"/></sheetPr><dimension ref="A1:P${data.last}"/><sheetViews><sheetView showGridLines="0" workbookViewId="0"><pane ySplit="8" topLeftCell="A9" activePane="bottomLeft" state="frozen"/><selection pane="bottomLeft" activeCell="A9" sqref="A9"/></sheetView></sheetViews><sheetFormatPr defaultRowHeight="15"/><cols>${widths.map((width, index) => `<col min="${index + 1}" max="${index + 1}" width="${width}" customWidth="1"${index >= 14 ? ' hidden="1"' : ""}/>`).join("")}</cols><sheetData>${data.rows.join("")}</sheetData><mergeCells count="${data.merges.length}">${data.merges.map((ref) => `<mergeCell ref="${ref}"/>`).join("")}</mergeCells><pageMargins left="0.25" right="0.25" top="0.35" bottom="0.35" header="0.2" footer="0.2"/><pageSetup paperSize="9" orientation="landscape" fitToWidth="1" fitToHeight="0"/><drawing r:id="rId1"/></worksheet>`;
}

function relationships(entries: [string, string][]) {
	return `<Relationships xmlns="${packageRelationships}">${entries.map(([type, target], index) => `<Relationship Id="rId${index + 1}" Type="${office}/${type}" Target="${target}"/>`).join("")}</Relationships>`;
}

export async function buildClientProgressWorkbook(
	report: ClientProgressReport,
) {
	const logo = await readFile(join(cwd(), "public", "sb-stomme-logo.png"));
	const sheetName =
		report.range.mode === "week"
			? `Week ${String(report.range.week).padStart(2, "0")} Prefab`
			: report.range.from;
	const data = reportRows(report);
	const parts = XLSX.CFB.utils.cfb_new();
	const add = (path: string, contents: string) =>
		XLSX.CFB.utils.cfb_add(parts, path, Buffer.from(`${xmlStart}${contents}`));
	add(
		"/[Content_Types].xml",
		'<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="png" ContentType="image/png"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/><Override PartName="/xl/drawings/drawing1.xml" ContentType="application/vnd.openxmlformats-officedocument.drawing+xml"/></Types>',
	);
	add("/_rels/.rels", relationships([["officeDocument", "xl/workbook.xml"]]));
	add(
		"/xl/_rels/workbook.xml.rels",
		relationships([
			["worksheet", "worksheets/sheet1.xml"],
			["styles", "styles.xml"],
		]),
	);
	add(
		"/xl/workbook.xml",
		`<workbook xmlns="${spreadsheet}" xmlns:r="${office}"><bookViews><workbookView/></bookViews><sheets><sheet name="${sheetName}" sheetId="1" r:id="rId1"/></sheets><definedNames><definedName name="_xlnm.Print_Area" localSheetId="0">'${sheetName}'!$A$1:$N$${data.last}</definedName><definedName name="_xlnm.Print_Titles" localSheetId="0">'${sheetName}'!$1:$8</definedName></definedNames><calcPr calcMode="autoNoTable" fullCalcOnLoad="1" iterate="1" iterateCount="100" iterateDelta="0.001"/></workbook>`,
	);
	add("/xl/worksheets/sheet1.xml", sheetXml(data));
	add("/xl/styles.xml", stylesXml());
	add(
		"/xl/worksheets/_rels/sheet1.xml.rels",
		relationships([["drawing", "../drawings/drawing1.xml"]]),
	);
	add(
		"/xl/drawings/_rels/drawing1.xml.rels",
		relationships([["image", "../media/logo.png"]]),
	);
	add(
		"/xl/drawings/drawing1.xml",
		`<xdr:wsDr xmlns:xdr="${drawing}" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="${office}"><xdr:oneCellAnchor><xdr:from><xdr:col>13</xdr:col><xdr:colOff>2400300</xdr:colOff><xdr:row>1</xdr:row><xdr:rowOff>38100</xdr:rowOff></xdr:from><xdr:ext cx="1162050" cy="990600"/><xdr:pic><xdr:nvPicPr><xdr:cNvPr id="1" name="SB Stomme logo"/><xdr:cNvPicPr><a:picLocks noChangeAspect="1"/></xdr:cNvPicPr></xdr:nvPicPr><xdr:blipFill><a:blip r:embed="rId1"/><a:stretch><a:fillRect/></a:stretch></xdr:blipFill><xdr:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="1162050" cy="990600"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></xdr:spPr></xdr:pic><xdr:clientData/></xdr:oneCellAnchor></xdr:wsDr>`,
	);
	XLSX.CFB.utils.cfb_add(parts, "/xl/media/logo.png", logo);
	return new Uint8Array(
		XLSX.CFB.write(parts, {
			type: "buffer",
			fileType: "zip",
			compression: true,
		}) as Buffer,
	);
}
