import "server-only";

import * as XLSX from "xlsx";
import { normalizeForma2QuantityUnit } from "@/flows/default-construction/lib/forma2-quantities";
import {
	type InternalReportData,
	type InternalReportFact,
	summarizeReportHours,
} from "./internal-report-data";
import {
	type InternalReportRequest,
	type ReportPerson,
	reportDateRange,
	reportPeriodLabel,
} from "./internal-report-query";

type Cell = string | number | null;
type Hours = ReturnType<typeof summarizeReportHours>;
const hourHeaders = [
	"Apstiprināts (h)",
	"Gaida (h)",
	"Normstundas (h)",
	"Faktiskās ar normu (h)",
	"Apstiprināts bez normas (h)",
	"Ietaupījums (+) / pārtēriņš (−), h",
	"Atšķirība (%)",
];
const hourWidths = [18, 14, 18, 24, 26, 36, 18];
const hourNumberFormats = [
	"0.00",
	"0.00",
	"0.00",
	"0.00",
	"0.00",
	"+0.00;-0.00;0.00",
	"+0.00%;-0.00%;0.00%",
];
const workerHeaders = ["Darbinieks", "Loma", ...hourHeaders];
const workerWidths = [30, 18, ...hourWidths];
const varianceExplanation =
	"Normstundas = apstiprinātais apjoms × laika norma. Starpība = normstundas − faktiskās stundas ar normu. Pozitīva starpība ir ietaupījums, negatīva – pārtēriņš. Procentus rēķina pret normstundām.";

function hours(minutes: number | null): number | null {
	return minutes === null ? null : minutes / 60;
}

function hourCells(summary: Hours): Cell[] {
	return [
		hours(summary.approvedMinutes),
		hours(summary.pendingMinutes),
		hours(summary.normMinutes),
		hours(summary.comparableMinutes),
		hours(summary.unmeasuredMinutes),
		hours(summary.varianceMinutes),
		summary.varianceRatio,
	];
}

function hourFormats(offset: number) {
	return Object.fromEntries(
		hourNumberFormats.map((format, index) => [offset + index, format]),
	);
}

function metadata(data: InternalReportData): Cell[][] {
	return [
		["Projekts", data.projectName],
		["Periods", reportPeriodLabel(data.period)],
	];
}

function appendSheet(
	workbook: XLSX.WorkBook,
	args: {
		name: string;
		metadata: Cell[][];
		columns: string[];
		rows: Cell[][];
		widths: number[];
		formats?: Record<number, string>;
		filter?: boolean;
	},
) {
	const headerRow = args.metadata.length + 1;
	const sheet = XLSX.utils.aoa_to_sheet([
		...args.metadata,
		[],
		args.columns,
		...args.rows,
	]);
	sheet["!cols"] = args.widths.map((wch) => ({ wch }));
	for (const [r, row] of args.metadata.entries()) {
		for (const [c, value] of row.entries()) {
			if (typeof value !== "number" || Number.isInteger(value)) continue;
			const cell = sheet[XLSX.utils.encode_cell({ r, c })];
			if (cell?.t === "n") cell.z = "0.00";
		}
	}
	for (const [column, format] of Object.entries(args.formats ?? {})) {
		for (let r = headerRow + 1; r <= headerRow + args.rows.length; r += 1) {
			const cell = sheet[XLSX.utils.encode_cell({ r, c: Number(column) })];
			if (cell?.t === "n") cell.z = format;
		}
	}
	if (args.filter && args.rows.length)
		sheet["!autofilter"] = {
			ref: XLSX.utils.encode_range({
				s: { r: headerRow, c: 0 },
				e: { r: headerRow + args.rows.length, c: args.columns.length - 1 },
			}),
		};
	XLSX.utils.book_append_sheet(workbook, sheet, args.name);
}

function groupFacts(
	facts: InternalReportFact[],
	keyFor: (fact: InternalReportFact) => string | null,
) {
	const groups = new Map<string, InternalReportFact[]>();
	for (const fact of facts) {
		const key = keyFor(fact);
		if (key === null) continue;
		const group = groups.get(key);
		if (group) group.push(fact);
		else groups.set(key, [fact]);
	}
	return groups;
}

function monthsFor(data: InternalReportData, request: InternalReportRequest) {
	if (request.period.type === "month") return [request.period.month];
	const months = [
		...new Set(
			data.facts.flatMap(({ entry }) =>
				entry.date && entry.status !== "historical"
					? [entry.date.slice(0, 7)]
					: [],
			),
		),
	].sort();
	return months.length ? months : [data.period.from.slice(0, 7)];
}

function monthDays(month: string) {
	const { through } = reportDateRange({ type: "month", month });
	return Array.from({ length: Number(through.slice(8, 10)) }, (_, index) =>
		String(index + 1).padStart(2, "0"),
	);
}

function appendTimesheet(
	workbook: XLSX.WorkBook,
	data: InternalReportData,
	month: string,
	people: ReportPerson[],
	facts: InternalReportFact[],
) {
	const days = monthDays(month);
	const monthFacts = facts.filter(
		({ entry }) =>
			entry.date?.startsWith(`${month}-`) && entry.status !== "historical",
	);
	const byPerson = groupFacts(monthFacts, (fact) => fact.personKey);
	const rowFor = (name: string, personFacts: InternalReportFact[]): Cell[] => {
		const byDate = groupFacts(personFacts, (fact) => fact.entry.date);
		const total = summarizeReportHours(personFacts);
		return [
			name,
			...days.map((day) =>
				hours(
					summarizeReportHours(byDate.get(`${month}-${day}`) ?? [])
						.approvedMinutes || null,
				),
			),
			hours(total.approvedMinutes),
			hours(total.pendingMinutes),
		];
	};
	appendSheet(workbook, {
		name: `Tabele ${month}`,
		metadata: [
			...metadata(data),
			["Mēnesis", month],
			["Stundas", "Dienu kolonnās ir apstiprinātās stundas."],
		],
		columns: ["Darbinieks", ...days, "Apstiprināts kopā (h)", "Gaida kopā (h)"],
		rows: [
			...people.map((person) =>
				rowFor(person.name, byPerson.get(person.key) ?? []),
			),
			rowFor("Kopā", monthFacts),
		],
		widths: [30, ...days.map(() => 7), 23, 18],
		formats: Object.fromEntries(
			Array.from({ length: days.length + 2 }, (_, index) => [
				index + 1,
				"0.00",
			]),
		),
	});
}

function appendProjectSummary(
	workbook: XLSX.WorkBook,
	data: InternalReportData,
	months: string[],
) {
	const byMonth = groupFacts(
		data.facts,
		({ entry }) => entry.date?.slice(0, 7) ?? null,
	);
	appendSheet(workbook, {
		name: "Projekts",
		metadata: [
			...metadata(data),
			[
				"Forma 2 kopējais stundu budžets (h)",
				hours(data.budget.plannedMinutes),
			],
			["Pozīcijas bez stundu budžeta", data.budget.unbudgetedPositions],
			[
				"Budžeta aprēķins",
				"Plānotais apjoms × laika norma. Kopsummā iekļautas pozīcijas ar norādītu apjomu un normu.",
			],
			["Aprēķins", varianceExplanation],
		],
		columns: ["Mēnesis", ...hourHeaders],
		rows: [
			...months.map((month) => [
				month,
				...hourCells(summarizeReportHours(byMonth.get(month) ?? [])),
			]),
			["Kopā", ...hourCells(summarizeReportHours(data.facts))],
		],
		widths: [44, ...hourWidths],
		formats: hourFormats(1),
	});
}

function workerSummaryRow(
	person: ReportPerson,
	facts: InternalReportFact[],
): Cell[] {
	return [
		person.name,
		person.kind === "manager" ? "Vadītājs" : "Darbinieks",
		...hourCells(summarizeReportHours(facts)),
	];
}

function appendWorkerSummary(
	workbook: XLSX.WorkBook,
	data: InternalReportData,
	people: ReportPerson[],
	facts: InternalReportFact[],
) {
	const byPerson = groupFacts(facts, (fact) => fact.personKey);
	appendSheet(workbook, {
		name: "Darbinieki",
		metadata: [...metadata(data), ["Aprēķins", varianceExplanation]],
		columns: workerHeaders,
		rows: [
			...people.map((person) =>
				workerSummaryRow(person, byPerson.get(person.key) ?? []),
			),
			["Kopā", null, ...hourCells(summarizeReportHours(facts))],
		],
		widths: workerWidths,
		formats: hourFormats(2),
	});
}

function appendWorkerMonthlySummary(
	workbook: XLSX.WorkBook,
	data: InternalReportData,
	months: string[],
	people: ReportPerson[],
	facts: InternalReportFact[],
) {
	const byMonth = groupFacts(
		facts,
		({ entry }) => entry.date?.slice(0, 7) ?? null,
	);
	const rows = months.flatMap((month) => {
		const byPerson = groupFacts(
			byMonth.get(month) ?? [],
			(fact) => fact.personKey,
		);
		return people.map((person) => [
			month,
			...workerSummaryRow(person, byPerson.get(person.key) ?? []),
		]);
	});
	appendSheet(workbook, {
		name: "Darbinieki pa mēnešiem",
		metadata: [
			...metadata(data),
			[
				"Mēneši",
				"Sadalījums pa mēnešiem ar projekta darba ierakstiem atlasītajā periodā.",
			],
			["Aprēķins", varianceExplanation],
		],
		columns: ["Mēnesis", ...workerHeaders],
		rows,
		widths: [14, ...workerWidths],
		formats: hourFormats(3),
		filter: true,
	});
}

function sumQuantity(facts: InternalReportFact[], status: DiaryEntryStatus) {
	let total: number | null = null;
	for (const fact of facts) {
		if (fact.entry.status === status && fact.attributedQuantity !== null)
			total = (total ?? 0) + fact.attributedQuantity;
	}
	return total;
}

type DiaryEntryStatus = InternalReportFact["entry"]["status"];

function appendDailyWorks(
	workbook: XLSX.WorkBook,
	data: InternalReportData,
	facts: InternalReportFact[],
) {
	const groups = groupFacts(facts, ({ entry, personKey }) =>
		entry.date && personKey
			? JSON.stringify([
					entry.date,
					personKey,
					entry.taskId ?? entry.work,
					entry.location,
					normalizeForma2QuantityUnit(entry.unit ?? ""),
				])
			: null,
	);
	const rows = [...groups.values()]
		.map((group) => {
			const { entry, submittedBy, task } = group[0];
			const unit =
				task &&
				normalizeForma2QuantityUnit(task.unit) ===
					normalizeForma2QuantityUnit(entry.unit ?? "")
					? task.unit
					: entry.unit;
			return [
				entry.date,
				submittedBy,
				task?.code ?? null,
				entry.work,
				entry.location,
				unit,
				sumQuantity(group, "approved"),
				sumQuantity(group, "pending"),
				...hourCells(summarizeReportHours(group)),
			];
		})
		.sort(
			(a, b) =>
				String(a[0]).localeCompare(String(b[0])) ||
				String(a[1]).localeCompare(String(b[1]), "lv") ||
				String(a[3]).localeCompare(String(b[3]), "lv"),
		);
	appendSheet(workbook, {
		name: "Darbi pa dienām",
		metadata: [
			...metadata(data),
			[
				"Apjomi",
				"Kopdarba apjoms sadalīts proporcionāli iesniegtajām darba stundām.",
			],
		],
		columns: [
			"Datums",
			"Darbinieks",
			"Forma 2",
			"Darbs",
			"Lokācija",
			"Mērvienība",
			"Apstiprināts apjoms",
			"Gaida apjoms",
			...hourHeaders,
		],
		rows,
		widths: [14, 28, 12, 45, 22, 14, 20, 20, ...hourWidths],
		formats: { 6: "0.00#", 7: "0.00#", ...hourFormats(8) },
		filter: true,
	});
}

function statusLabel(status: DiaryEntryStatus) {
	if (status === "approved") return "Apstiprināts";
	if (status === "pending") return "Gaida apstiprinājumu";
	return "Vēsturisks";
}

function appendRecords(
	workbook: XLSX.WorkBook,
	data: InternalReportData,
	facts: InternalReportFact[],
) {
	appendSheet(workbook, {
		name: "Darbu dati",
		metadata: [
			...metadata(data),
			[
				"Vēsturiskie dati",
				"Vēsturisko ierakstu reģistrētās stundas netiek summētas darbinieku tabelēs.",
			],
		],
		columns: [
			"Datums",
			"Ieraksta Nr.",
			"Iesniedzējs",
			"Statuss",
			"Forma 2",
			"Darbs",
			"Lokācija",
			"Apjoms",
			"Attiecināmais apjoms",
			"Mērvienība",
			"Reģistrētās stundas (h)",
			"Normstundas (h)",
			"Komentāri",
		],
		rows: facts.map(
			({ entry, submittedBy, task, attributedQuantity, normMinutes }) => [
				entry.date,
				entry.number,
				submittedBy,
				statusLabel(entry.status),
				task?.code ?? null,
				entry.work,
				entry.location,
				entry.quantity,
				attributedQuantity,
				entry.unit,
				hours(entry.minutes),
				hours(normMinutes),
				entry.comments ?? null,
			],
		),
		widths: [14, 14, 28, 24, 12, 45, 24, 14, 22, 14, 23, 18, 52],
		formats: { 7: "0.00#", 8: "0.00#", 10: "0.00", 11: "0.00" },
		filter: true,
	});
}

export function buildInternalReportWorkbook(
	data: InternalReportData,
	request: InternalReportRequest,
) {
	const workbook = XLSX.utils.book_new();
	const selected = request.people ? new Set(request.people) : null;
	const people = selected
		? data.people.filter((person) => selected.has(person.key))
		: data.people;
	const facts = selected
		? data.facts.filter(
				(fact) => fact.personKey !== null && selected.has(fact.personKey),
			)
		: data.facts;
	const months = monthsFor(data, request);
	const sheets = new Set(request.sheets);
	if (sheets.has("timesheet"))
		for (const month of months)
			appendTimesheet(workbook, data, month, people, facts);
	if (sheets.has("project")) appendProjectSummary(workbook, data, months);
	if (sheets.has("workers")) {
		appendWorkerSummary(workbook, data, people, facts);
		if (data.period.from.slice(0, 7) !== data.period.through.slice(0, 7))
			appendWorkerMonthlySummary(workbook, data, months, people, facts);
	}
	if (sheets.has("daily")) appendDailyWorks(workbook, data, facts);
	if (sheets.has("records")) appendRecords(workbook, data, facts);
	return workbook;
}
