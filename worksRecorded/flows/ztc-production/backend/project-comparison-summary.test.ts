import { attachZtcLaborNormToMetadata } from "@/flows/ztc-production/lib/ztc-labor-norm";
import {
	getZtcComparisonMetrics,
	sumZtcComparisonTasks,
} from "@/flows/ztc-production/lib/ztc-project-comparison";
import type { ZtcRateProject } from "@/flows/ztc-production/lib/ztc-rate-resolver";
import { buildZtcScopeSummary } from "@/flows/ztc-production/lib/ztc-scope-summary";
import type { ZtcDiaryRow } from "@/flows/ztc-production/lib/ztc-site-diary-utils";
import { buildZtcProjectComparison } from "./project-comparison-summary";

const rates: ZtcRateProject[] = [
	{
		projectName: "Visi projekti",
		works: [{ task: "Sienu montāža", unit: "m2", rate: "5", laborNorm: "0,5" }],
	},
];
const row = (patch: Partial<ZtcDiaryRow> = {}): ZtcDiaryRow => ({
	Date: "2026-11-30",
	Location: "Projekts A",
	Works: "Sienu montāža",
	Units: "m2",
	Amounts: 20,
	TimeInvolved: 12,
	Location_Custom_2: "5",
	Works_Custom_2: "1",
	WorkersInvolved: 1,
	...patch,
});

it("compares earned norm hours for recorded work rather than total project area", () => {
	const { projects } = buildZtcProjectComparison(
		[row(), row({ Amounts: 10, TimeInvolved: 6 })],
		rates,
	);
	const total = sumZtcComparisonTasks(projects[0].tasks);
	expect(total).toMatchObject({
		hours: 18,
		comparedHours: 18,
		plannedHours: 15,
		pay: 150,
		quantity: 30,
	});
	expect(getZtcComparisonMetrics(total)).toEqual({
		variance: 20,
		difference: 3,
		coverage: 100,
		payPerUnit: 5,
	});
});

it("uses saved historical norms before current configured norms", () => {
	const { projects } = buildZtcProjectComparison(
		[row({ Comments_Custom_2: attachZtcLaborNormToMetadata(null, 1, "m2") })],
		rates,
	);
	expect(projects[0].tasks[0].plannedHours).toBe(20);
});

it("keeps units separate and excludes mismatched units from norm comparisons", () => {
	const { projects } = buildZtcProjectComparison(
		[row(), row({ Units: "gab", TimeInvolved: 4 })],
		rates,
	);
	expect(projects[0].tasks).toHaveLength(2);
	expect(projects[0].tasks[1]).toMatchObject({ comparedRecords: 0, hours: 4 });
});

it("normalizes equivalent area units", () => {
	const { projects } = buildZtcProjectComparison(
		[row(), row({ Units: "m²" })],
		rates,
	);
	expect(projects[0].tasks).toHaveLength(1);
	expect(projects[0].tasks[0].comparedRecords).toBe(2);
});

it("retains unknown norms and missing hours without treating them as zero effort", () => {
	const { projects } = buildZtcProjectComparison(
		[
			row(),
			row({ Works: "Cits darbs", TimeInvolved: 8 }),
			row({ TimeInvolved: null }),
		],
		rates,
	);
	const total = sumZtcComparisonTasks(projects[0].tasks);
	expect(total).toMatchObject({
		hours: 20,
		comparedHours: 12,
		plannedHours: 10,
		comparedRecords: 1,
		records: 3,
	});
	expect(getZtcComparisonMetrics(total).coverage).toBe(60);
});

it("separates additional work and details, ignores quality checks, and reports unassigned extras", () => {
	const result = buildZtcProjectComparison(
		[
			row(),
			row({ Works_Custom_1: "Papilddarbi", TimeInvolved: 3 }),
			row({ Works_Custom_1: "Papilddetāļas", TimeInvolved: 2 }),
			row({ Works: "Kvalitātes kontrole", TimeInvolved: 100 }),
			row({ Location: "Papilddarbi", TimeInvolved: 4 }),
		],
		rates,
	);
	expect(result.projects[0]).toMatchObject({
		additionalHours: 5,
		additionalPay: 200,
	});
	expect(result.projects[0].tasks[0].hours).toBe(12);
	expect(result.unassignedAdditionalHours).toBe(4);
	expect(result.projects).toHaveLength(1);
});

it("does not calculate unit pay from missing rates or incomplete quantities", () => {
	const missingRate = buildZtcProjectComparison(
		[row({ Location_Custom_2: null })],
		rates,
	).projects[0].tasks[0];
	const missingQuantity = buildZtcProjectComparison(
		[row({ Amounts: null })],
		rates,
	).projects[0].tasks[0];
	expect(getZtcComparisonMetrics(missingRate).payPerUnit).toBeNull();
	expect(getZtcComparisonMetrics(missingQuantity).payPerUnit).toBeNull();
	expect(missingQuantity.comparedRecords).toBe(0);
});

it("does not invent a percentage when a configured norm is zero", () => {
	const task = buildZtcProjectComparison(
		[row({ Comments_Custom_2: attachZtcLaborNormToMetadata(null, 0) })],
		rates,
	).projects[0].tasks[0];
	expect(getZtcComparisonMetrics(task)).toMatchObject({
		variance: null,
		difference: 12,
	});
});

it("matches Project Kopsavilkums and counts element area once across multiple records", () => {
	const drawing = (elementName: string, totalAreaM2: number) =>
		JSON.stringify({
			type: "ztc_drawing_context",
			elements: [
				{ elementName, totalAreaM2, works: [{ name: "Sienu montāža" }] },
			],
		});
	const rows = [
		row({
			Amounts: 100,
			TimeInvolved: 12,
			Comments_Custom_2: drawing("E1", 100),
		}),
		row({
			Amounts: 100,
			TimeInvolved: 6,
			Comments_Custom_2: drawing("E1", 100),
		}),
		row({ Amounts: 50, TimeInvolved: 4, Comments_Custom_2: drawing("E2", 50) }),
		row({
			Works: "Papildu darbs",
			Works_Custom_1: "Papilddarbi",
			Units: "st",
			TimeInvolved: 3,
			Location_Custom_2: "10",
		}),
	];
	const result = buildZtcProjectComparison(rows, rates).projects[0];
	expect(
		buildZtcScopeSummary(rows, rates, { projectName: "Projekts A" }),
	).toMatchObject(result.summary);
	expect(result.summary).toMatchObject({
		elementM2: 150,
		technicalHours: 22,
		hours: 25,
		money: 1280,
		costPerM2: 8.53,
		laborNormTotal: { plannedHours: 125, actual: 0.1467, planned: 0.8333 },
	});
});

it("leaves project area and area cost unknown when only recorded work quantities exist", () => {
	const result = buildZtcProjectComparison([row()], rates).projects[0];
	expect(result.summary).toMatchObject({
		elementM2: null,
		costPerM2: null,
		hours: 12,
		money: 100,
	});
});

it("recomputes area cost when drawing area or recorded costs change", () => {
	const drawing = (area: number) =>
		JSON.stringify({
			type: "ztc_drawing_context",
			elements: [{ elementName: "E1", totalAreaM2: area }],
		});
	const first = buildZtcProjectComparison(
		[row({ Comments_Custom_2: drawing(100) })],
		rates,
	).projects[0];
	const next = buildZtcProjectComparison(
		[row({ Comments_Custom_2: drawing(200), Location_Custom_2: "8" })],
		rates,
	).projects[0];
	expect(first.summary).toMatchObject({ elementM2: 100, costPerM2: 1 });
	expect(next.summary).toMatchObject({ elementM2: 200, costPerM2: 0.8 });
});

it("uses the newest drawing area when ordered project records contain older copies", () => {
	const drawing = (area: number) =>
		JSON.stringify({
			type: "ztc_drawing_context",
			elements: [{ elementName: "E1", totalAreaM2: area }],
		});
	const rows = [
		row({ Date: "2026-12-04", Comments_Custom_2: drawing(200) }),
		row({ Date: "2026-11-30", Comments_Custom_2: drawing(100) }),
	];
	const result = buildZtcProjectComparison(rows, rates).projects[0];
	expect(result.summary).toMatchObject({
		elementM2: 200,
		money: 200,
		costPerM2: 1,
	});
});
