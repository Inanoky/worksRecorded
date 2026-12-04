import {
	createZtcComparisonBars,
	type ZtcChartProject,
} from "./ztc-comparison-chart";

const chartProjects: ZtcChartProject[] = [
	{
		selectionKey: "a",
		name: "Projekts A",
		siteName: "ZTC",
		summary: {
			elementM2: 400,
			costPerM2: 40,
			technicalHours: 120,
			hours: 135,
			money: 16000,
			laborNormTotal: {
				hours: 120,
				amount: 400,
				plannedHours: 100,
				planned: 0.25,
				actual: 0.3,
				difference: 0.05,
				hoursDifference: 20,
			},
		},
	},
	{
		selectionKey: "b",
		name: "Projekts B",
		siteName: "ZTC",
		summary: {
			elementM2: 100,
			costPerM2: 25,
			technicalHours: 100,
			hours: 115,
			money: 2500,
			laborNormTotal: {
				hours: 100,
				amount: 100,
				plannedHours: 150,
				planned: 1.5,
				actual: 1,
				difference: -0.5,
				hoursDifference: -50,
			},
		},
	},
];

it.each([
	["costPerM2", 40, null],
	["elementM2", 400, null],
	["technicalHours", 120, 100],
	["labor", 0.3, 0.25],
	["hours", 135, null],
	["money", 16000, null],
] as const)(
	"plots the same summary values as the table for %s",
	(metric, actual, planned) => {
		const chart = createZtcComparisonBars(chartProjects, metric);
		expect(chart.rows[0]).toMatchObject({ actual, planned });
		expect(chart.rows.map((row) => row.project.selectionKey)).toEqual([
			"a",
			"b",
		]);
	},
);

it("preserves negative adjustments and scales from the zero baseline", () => {
	const chart = createZtcComparisonBars(
		[
			chartProjects[0],
			{
				...chartProjects[1],
				summary: { ...chartProjects[1].summary, costPerM2: -10 },
			},
		],
		"costPerM2",
	);
	expect(chart.baseline).toBeGreaterThan(0);
	expect(chart.baseline).toBeLessThan(100);
	expect(chart.rows[1].actual).toBe(-10);
	expect(chart.bar(-10).top).toBe(chart.baseline);
	expect(chart.bar(40).top).toBeLessThan(chart.baseline);
	expect(chart.bar(40).scale / chart.bar(-10).scale).toBe(4);
});

it("keeps unknown values distinct from genuine zeroes", () => {
	const chart = createZtcComparisonBars(
		[
			{
				...chartProjects[0],
				summary: { ...chartProjects[0].summary, costPerM2: 0 },
			},
			{
				...chartProjects[1],
				summary: { ...chartProjects[1].summary, costPerM2: null },
			},
		],
		"costPerM2",
	);
	expect(chart.rows.map((row) => row.actual)).toEqual([0, null]);
	expect(Number.isFinite(chart.bar(0).scale)).toBe(true);
});
