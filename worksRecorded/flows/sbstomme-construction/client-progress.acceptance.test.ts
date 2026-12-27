/** @jest-environment node */

import * as XLSX from "xlsx";
import {
	buildClientProgressReport,
	type ProgressDiaryRecord,
} from "./client-progress-data";
import { clientProgressRange } from "./client-progress-report";
import { buildClientProgressWorkbook } from "./client-progress-workbook";
import { diaryContentVersion } from "./diary-record";

jest.mock("@/lib/utils/db", () => ({ prisma: {} }));

const project = {
	name: "MyOrg Prefab",
	contractor: "MyOrg",
	address: "Testa iela 12",
	preparedBy: "Būvdarbu vadītājs",
};
const monday = "2026-01-05";
const tuesday = "2026-01-06";
const saturday = "2026-01-10";
const dates = (date: string) => new Date(`${date}T00:00:00.000Z`);

function record(
	id: string,
	date: string,
	values: Partial<ProgressDiaryRecord> = {},
): ProgressDiaryRecord {
	return {
		id,
		Date: dates(date),
		Works: "Wall panels",
		Location: "Plan 15 TRH 3-4",
		Units: "gab",
		Amounts: 12,
		TimeInvolved: 2,
		WorkersInvolved: 1,
		workerId: "anna",
		Worker: { name: "Anna", surname: "Ozola" },
		Comments: null,
		sbStommeApprovedAt: dates(date),
		sbStommeApprovedByUserId: "foreman",
		evalMetadata: {
			sbStommeWorkForm: { documentId: "estimate", positionId: "wall" },
		},
		...values,
	};
}

function plan(id: string, date: string, work: string, quantity: number) {
	return {
		id,
		date: dates(date),
		work,
		location: "Plan 15 TRH 3-4",
		quantity,
		unit: "gab",
	};
}

function archiveText(bytes: Uint8Array, name: string) {
	const archive = XLSX.CFB.read(Buffer.from(bytes), { type: "buffer" });
	const entry = XLSX.CFB.find(archive, name);
	return entry?.content ? Buffer.from(entry.content).toString("utf8") : "";
}

it("exports the same MyOrg day inside the week with one shared physical quantity, distinct people and hours per job", async () => {
	const plans = [
		plan("mon", monday, "Wall panels", 18),
		plan("tue", tuesday, "Wall panels", 17),
		plan("wed", "2026-01-07", "Wall panels", 6),
		plan("thu", "2026-01-08", "Wall panels", 7),
		plan("fri", "2026-01-09", "Wall panels", 1),
	];
	const records = [
		record("A", monday, {
			TimeInvolved: 3,
			Comments: "Anna Ozola pabeidza sienu montāžu. Izmaksas 100 SEK.",
		}),
		record("B", monday, {
			workerId: "peter",
			Worker: { name: "Pēteris", surname: "Kalns" },
		}),
		record("C", monday, {
			Works: "Snow removal",
			Amounts: null,
			Units: null,
			TimeInvolved: 1.5,
			Comments: "Notīrīts sniegs pie montāžas zonas.",
			evalMetadata: {
				sbStommeWorkForm: { documentId: "estimate", positionId: "snow" },
			},
		}),
		record("pending", monday, {
			workerId: "pending",
			Amounts: 500,
			TimeInvolved: 12,
			sbStommeApprovedAt: null,
		}),
		record("D", tuesday, { Amounts: 15 }),
		record("E", "2026-01-07", { Amounts: 0 }),
		record("F", "2026-01-08", { Amounts: 0 }),
		record("G", "2026-01-09", { Amounts: 0 }),
		record("H", "2026-01-09", {
			Works: "Balconies",
			Amounts: 6,
			evalMetadata: null,
		}),
		record("I", saturday, {
			Works: "Winter work",
			Amounts: null,
			Units: null,
			evalMetadata: null,
		}),
		record("outside", "2026-01-12", { Amounts: 900 }),
	];
	const build = (mode: "day" | "week") =>
		buildClientProgressReport({
			project,
			range: clientProgressRange({ mode, date: monday }),
			plans,
			records,
			additionalWorks: ["Snow removal"],
		});
	const week = build("week");
	const day = build("day");
	expect(day.days).toEqual([week.days[0]]);
	expect(week.days.map(({ date }) => date)).toEqual([
		monday,
		tuesday,
		"2026-01-07",
		"2026-01-08",
		"2026-01-09",
		saturday,
	]);
	expect(day.days[0]).toMatchObject({
		employed: 2,
		rows: [
			{
				plannedQuantity: 18,
				actualQuantity: 12,
				hours: 5,
				notesLv: "pabeidza sienu montāžu.",
			},
			{
				actualWork: "Snow removal / Plan 15 TRH 3-4",
				hours: 1.5,
				notesLv: "Notīrīts sniegs pie montāžas zonas.",
				additional: true,
			},
		],
	});
	const bytes = await buildClientProgressWorkbook(week);
	const workbook = XLSX.read(bytes, { type: "array", cellStyles: true });
	expect(workbook.SheetNames).toEqual(["Week 02 Prefab"]);
	const sheet = workbook.Sheets[workbook.SheetNames[0]];
	const rows = XLSX.utils.sheet_to_json<(string | number | null)[]>(sheet, {
		header: 1,
		defval: null,
	});
	const summary = rows.find((row) => row[5] === "SUMMARY");
	expect(summary?.slice(6, 9)).toEqual([49, 33, -16]);
	expect(sheet.J10.v).toBe(2);
	expect(sheet.N10.v).toContain("Work hours: 5 h");
	expect(sheet.O10.v).toBe("pabeidza sienu montāžu.");
	expect(sheet["!cols"]?.[14]?.hidden).toBeTruthy();
	const workbookXml = archiveText(bytes, "/xl/workbook.xml");
	const sheetXml = archiveText(bytes, "/xl/worksheets/sheet1.xml");
	expect(workbookXml).toMatch(/Print_Area.*\$A\$1:\$N\$\d+/);
	expect(workbookXml).not.toContain("externalReferences");
	expect(sheetXml).toContain('ySplit="8"');
	expect(sheetXml).toContain('orientation="landscape"');
	expect(sheetXml).not.toMatch(/Anna Ozola|100 SEK/);
});

it("preserves unknown amounts, explicit zero, legacy qualitative work and separate unit totals", async () => {
	const stale = record("stale", monday);
	const report = buildClientProgressReport({
		project,
		range: clientProgressRange({ mode: "week", date: "2026-01-01" }),
		plans: [plan("winter", "2026-01-01", "Wall panels", 6)],
		records: [
			record("stale", "2026-01-01", {
				evalMetadata: { sbStommeApprovedVersion: diaryContentVersion(stale) },
			}),
			record("floor", "2026-01-01", {
				Works: "Floor",
				Amounts: 3,
				Units: "m²",
				evalMetadata: null,
			}),
			record("qualitative", "2026-01-01", {
				Works: "Finishing",
				Works_Custom_1: "Inspect finishing",
				Works_Custom_2: "-6 °C",
				Amounts: null,
				Units: null,
				evalMetadata: null,
			}),
		],
	});
	expect(report.range).toMatchObject({
		from: "2025-12-29",
		through: "2026-01-04",
		week: 1,
	});
	const [date] = report.days;
	expect(date).toMatchObject({ employed: 1, weather: "-6 °C" });
	expect(date.rows).toEqual(
		expect.arrayContaining([
			expect.objectContaining({
				plannedWork: "Wall panels / Plan 15 TRH 3-4 (gab)",
				plannedQuantity: 6,
				actualQuantity: null,
			}),
			expect.objectContaining({
				actualWork: "Floor / Plan 15 TRH 3-4 (m²)",
				plannedQuantity: 0,
				actualQuantity: 3,
			}),
			expect.objectContaining({
				plannedWork: "Inspect finishing",
				actualWork: "Finishing / Plan 15 TRH 3-4",
				plannedQuantity: null,
				actualQuantity: null,
			}),
		]),
	);
	const bytes = await buildClientProgressWorkbook(report);
	const workbook = XLSX.read(bytes, { type: "array" });
	const rows = XLSX.utils.sheet_to_json<(string | number | null)[]>(
		workbook.Sheets[workbook.SheetNames[0]],
		{ header: 1, defval: null },
	);
	expect(
		rows
			.filter((row) => String(row[5]).startsWith("SUMMARY"))
			.map((row) => row.slice(5, 9)),
	).toEqual([
		["SUMMARY (gab)", 6, "", ""],
		["SUMMARY (m²)", 0, 3, 3],
	]);
});
