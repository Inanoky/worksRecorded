/** @jest-environment node */

import type { Prisma } from "@prisma/client";
import * as XLSX from "xlsx";
import { getProjectNavLinks } from "@/components/dashboard/NavLinks";
import {
	buildInternalReportData,
	readInternalReportData,
	summarizeReportHours,
} from "./internal-report-data";
import {
	type InternalReportRequest,
	internalReportRequestSchema,
	type ReportDateRange,
	reportDateRange,
} from "./internal-report-query";
import { buildInternalReportWorkbook } from "./internal-report-workbook";

const monthRequest: InternalReportRequest = {
	period: { type: "month", month: "2026-12" },
	sheets: ["timesheet", "project", "workers", "daily", "records"],
};

const date = new Date("2026-12-15T00:00:00.000Z");
const positions = [
	{
		id: "walls",
		name: "Sienu montāža",
		code: "1",
		kind: "work",
		unit: "m2",
		plannedQuantity: 100,
		laborNormHoursPerUnit: 2,
	},
	{
		id: "forms",
		name: "Veidņi",
		code: "2",
		kind: "work",
		unit: "m",
		plannedQuantity: 20,
		laborNormHoursPerUnit: 0.5,
	},
	{
		id: "extra",
		name: "Papildu darbi",
		code: "3",
		kind: "work",
		unit: "gab",
		plannedQuantity: 5,
		laborNormHoursPerUnit: null,
	},
];

function workerRow(
	id: string,
	workerId: string,
	name: string,
	quantity: number,
	hours: number,
	overrides: Partial<
		Parameters<typeof buildInternalReportData>[0]["records"][number]
	> = {},
) {
	return {
		id,
		diaryNumber: Number(id.replace(/^r/, "")) || 1,
		Date: date,
		Works: "Sienu montāža",
		Location: "1. stāvs",
		Amounts: quantity,
		Units: "m²",
		Comments_Custom_1: null,
		WorkersInvolved: 1,
		TimeInvolved: hours,
		workerId,
		userId: null,
		Worker: { name, surname: "Testa" },
		sbStommeApprovedAt: date,
		sbStommeApprovedByUserId: "manager",
		evalMetadata: {
			sbStommeWorkForm: { documentId: "estimate", positionId: "walls" },
		},
		...overrides,
	};
}

function dataset(
	period: ReportDateRange = reportDateRange(monthRequest.period),
) {
	return buildInternalReportData({
		projectName: "Barkaby",
		analytics: {
			defaultConstructionForma2: {
				document: { id: "estimate", positions },
				allocations: [],
			},
		},
		siteDiaryRecordsMap: {},
		people: [{ key: "worker:idle", name: "Bez ierakstiem", kind: "worker" }],
		period,
		records: [
			workerRow("r1", "a", "Anna", 10, 6),
			workerRow("r2", "b", "Jānis", 10, 3),
			workerRow("r3", "c", "Marta", 10, 1, {
				sbStommeApprovedAt: null,
				sbStommeApprovedByUserId: null,
			}),
			workerRow("r4", "a", "Anna", 1, 3, {
				Date: new Date("2026-12-16T00:00:00Z"),
			}),
			workerRow("r5", "a", "Anna", 1, 2, {
				Works: "=Papildu darbs",
				Units: "gab",
				evalMetadata: {
					sbStommeWorkForm: { documentId: "estimate", positionId: "extra" },
				},
			}),
			workerRow("r6", "b", "Jānis", 4, 2, {
				workerId: null,
				Worker: null,
				userId: "foreman",
				User: { firstName: "Artis", lastName: "Vadītājs" },
				Works: "Veidņi",
				Units: "m",
				evalMetadata: {
					sbStommeManagement: {
						ownWork: true,
						weather: null,
						position: { documentId: "estimate", positionId: "forms" },
					},
				},
			}),
			workerRow("r7", "b", "Jānis", 20, 10, {
				workerId: null,
				Worker: null,
				userId: "foreman",
				evalMetadata: null,
				WorkersInvolved: 4,
				sbStommeApprovedAt: null,
				sbStommeApprovedByUserId: null,
			}),
			workerRow("r8", "a", "Anna", 4, 8, {
				Date: new Date("2026-11-30T00:00:00Z"),
			}),
			workerRow("r9", "b", "Jānis", 7, 0.5, {
				evalMetadata: {
					sbStommeWorkForm: { documentId: "estimate", positionId: "walls" },
					sbStommeApprovedVersion: "outdated",
				},
			}),
		],
	});
}

function reportRow(rows: unknown[][], name: string) {
	const row = rows.find((item) => item[0] === name);
	if (!row) throw new Error(`Missing Excel row: ${name}`);
	return row;
}

it("calculates approved hours, separates pending and historical hours, and attributes shared quantities before employee filtering", () => {
	const data = dataset();
	expect(data.budget).toEqual({
		plannedMinutes: 12600,
		unbudgetedPositions: 1,
	});
	expect(summarizeReportHours(data.facts)).toEqual({
		approvedMinutes: 960,
		pendingMinutes: 90,
		comparableMinutes: 840,
		normMinutes: 1320,
		unmeasuredMinutes: 120,
		varianceMinutes: 480,
		varianceRatio: 8 / 22,
	});
	const anna = data.facts.filter((fact) => fact.personKey === "worker:a");
	expect(anna.find((fact) => fact.entry.id === "r1")?.attributedQuantity).toBe(
		6,
	);
	expect(summarizeReportHours(anna)).toMatchObject({
		approvedMinutes: 660,
		comparableMinutes: 540,
		normMinutes: 840,
		unmeasuredMinutes: 120,
		varianceMinutes: 300,
	});
	expect(data.people.map((person) => person.key)).toEqual(
		expect.arrayContaining([
			"worker:a",
			"worker:b",
			"worker:c",
			"user:foreman",
			"worker:idle",
		]),
	);
	expect(data.facts.find((fact) => fact.entry.id === "r7")?.entry.status).toBe(
		"historical",
	);
	expect(data.facts.find((fact) => fact.entry.id === "r9")?.entry.status).toBe(
		"pending",
	);
	expect(data.facts.some((fact) => fact.entry.id === "r8")).toBe(false);
});

it("keeps missing norms blank and does not treat unmeasured hours as savings or overspending", () => {
	const fact = dataset().facts.find((item) => item.entry.id === "r5");
	if (!fact) throw new Error("Missing test work record");
	expect(summarizeReportHours([fact])).toEqual({
		approvedMinutes: 120,
		pendingMinutes: 0,
		comparableMinutes: 0,
		normMinutes: null,
		unmeasuredMinutes: 120,
		varianceMinutes: null,
		varianceRatio: null,
	});
	const over = dataset().facts.filter((item) => item.entry.id === "r4");
	expect(summarizeReportHours(over)).toMatchObject({
		varianceMinutes: -60,
		varianceRatio: -0.5,
	});
});

it("creates the chosen Excel sheets, with all days of the month, individual hours and full-project totals", () => {
	const data = dataset();
	const workbook = buildInternalReportWorkbook(data, {
		...monthRequest,
		people: ["worker:a"],
	});
	const bytes = XLSX.write(workbook, { type: "buffer", bookType: "xlsx" });
	const parsed = XLSX.read(bytes, { type: "buffer" });
	expect(parsed.SheetNames).toEqual([
		"Tabele 2026-12",
		"Projekts",
		"Darbinieki",
		"Darbi pa dienām",
		"Darbu dati",
	]);
	const table = XLSX.utils.sheet_to_json<unknown[]>(
		parsed.Sheets["Tabele 2026-12"],
		{ header: 1, defval: null },
	);
	const header = reportRow(table, "Darbinieks");
	const anna = reportRow(table, "Anna Testa");
	expect(header).toContain("31");
	expect(anna[header.indexOf("15")]).toBe(8);
	expect(anna[header.indexOf("16")]).toBe(3);
	expect(anna[header.indexOf("Apstiprināts kopā (h)")]).toBe(11);
	expect(table.some((row) => row[0] === "Jānis Testa")).toBe(false);

	const project = XLSX.utils.sheet_to_json<unknown[]>(parsed.Sheets.Projekts, {
		header: 1,
		defval: null,
	});
	expect(project).toContainEqual(
		expect.arrayContaining(["Forma 2 kopējais stundu budžets (h)", 210]),
	);
	const projectHeader = reportRow(project, "Mēnesis");
	const month = reportRow(project, "2026-12");
	expect(month[projectHeader.indexOf("Apstiprināts (h)")]).toBe(16);
	expect(month[projectHeader.indexOf("Gaida (h)")]).toBe(1.5);

	const detail = Object.values(parsed.Sheets["Darbu dati"]);
	expect(detail).toContainEqual(
		expect.objectContaining({ t: "s", v: "=Papildu darbs" }),
	);
	expect(
		detail.some(
			(cell) => typeof cell === "object" && cell !== null && "f" in cell,
		),
	).toBe(false);
});

it("exports empty assigned workers and only the selected types", () => {
	const workbook = buildInternalReportWorkbook(dataset(), {
		...monthRequest,
		sheets: ["timesheet", "workers"],
	});
	expect(workbook.SheetNames).toEqual(["Tabele 2026-12", "Darbinieki"]);
	const rows = XLSX.utils.sheet_to_json<unknown[]>(
		workbook.Sheets["Tabele 2026-12"],
		{ header: 1, defval: null },
	);
	const header = reportRow(rows, "Darbinieks");
	const idle = reportRow(rows, "Bez ierakstiem");
	expect(idle[header.indexOf("Apstiprināts kopā (h)")]).toBe(0);
});

it("creates a separate timesheet for each reported month within a selected date range", () => {
	const request: InternalReportRequest = {
		period: { type: "range", from: "2026-11-30", through: "2026-12-31" },
		sheets: ["timesheet", "project"],
	};
	const data = dataset(reportDateRange(request.period));
	const workbook = buildInternalReportWorkbook(data, request);
	expect(workbook.SheetNames).toEqual([
		"Tabele 2026-11",
		"Tabele 2026-12",
		"Projekts",
	]);
	const november = XLSX.utils.sheet_to_json<unknown[]>(
		workbook.Sheets["Tabele 2026-11"],
		{ header: 1, defval: null },
	);
	const header = reportRow(november, "Darbinieks");
	expect(header).toContain("30");
	expect(header).not.toContain("31");
	expect(reportRow(november, "Anna Testa")[header.indexOf("30")]).toBe(8);
});

it("reads the authorized project's active diary rows for inclusive calendar dates, plus current and historical employee options", async () => {
	const tx = {
		analytics: { findUnique: jest.fn().mockResolvedValue(null) },
		sitediaryrecords: { findMany: jest.fn().mockResolvedValue([]) },
		workers: {
			findMany: jest
				.fn()
				.mockResolvedValue([{ id: "idle", name: "Anna", surname: "Testa" }]),
		},
		user: { findMany: jest.fn().mockResolvedValue([]) },
	};
	const data = await readInternalReportData(
		tx as unknown as Prisma.TransactionClient,
		{
			id: "site",
			organizationId: "org",
			name: "Projekts",
			siteDiaryRecordsMap: {},
		},
		{ from: "2026-12-01", through: "2026-12-31" },
	);
	expect(tx.sitediaryrecords.findMany).toHaveBeenCalledWith(
		expect.objectContaining({
			where: {
				siteId: "site",
				archivedAt: null,
				OR: [{ organizationId: "org" }, { organizationId: null }],
				Date: {
					gte: new Date("2026-12-01T00:00:00Z"),
					lt: new Date("2027-01-01T00:00:00Z"),
				},
			},
		}),
	);
	expect(tx.workers.findMany).toHaveBeenCalledWith(
		expect.objectContaining({
			where: expect.objectContaining({
				OR: expect.arrayContaining([
					expect.objectContaining({ organizationId: "org" }),
					{
						sitediaryrecords: {
							some: {
								siteId: "site",
								archivedAt: null,
								OR: [{ organizationId: "org" }, { organizationId: null }],
							},
						},
					},
				]),
			}),
		}),
	);
	expect(data.people).toEqual([
		{ key: "worker:idle", name: "Anna Testa", kind: "worker" },
	]);
});

it("validates exact calendar periods, including leap years, and empty sheet selections", () => {
	expect(reportDateRange({ type: "month", month: "2024-02" })).toEqual({
		from: "2024-02-01",
		through: "2024-02-29",
	});
	expect(
		internalReportRequestSchema.safeParse({
			...monthRequest,
			period: { type: "range", from: "2026-12-18", through: "2026-12-14" },
		}).success,
	).toBe(false);
	expect(
		internalReportRequestSchema.safeParse({
			...monthRequest,
			period: { type: "month", month: "2026-13" },
		}).success,
	).toBe(false);
	expect(
		internalReportRequestSchema.safeParse({ ...monthRequest, sheets: [] })
			.success,
	).toBe(false);
	expect(
		internalReportRequestSchema.safeParse({
			...monthRequest,
			period: { type: "all" },
		}).success,
	).toBe(false);
});

it("shows the report builder only in SB Stomme project navigation", () => {
	expect(
		getProjectNavLinks("lv", { showSbStommeReports: true }),
	).toContainEqual(
		expect.objectContaining({ name: "Atskaites", path: "reports" }),
	);
	expect(
		getProjectNavLinks("lv", { showAnalytics: true }).some(
			(link) => link.path === "reports",
		),
	).toBe(false);
});
