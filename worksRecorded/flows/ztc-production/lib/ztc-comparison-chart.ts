import type { ZtcComparisonSummary } from "./ztc-project-comparison";

export type ZtcChartProject = {
	selectionKey: string;
	name: string;
	siteName: string;
	summary: ZtcComparisonSummary;
};

export const ZTC_CHART_METRICS = {
	costPerM2: { label: "Izmaksas uz m²", unit: "€/m²", paired: false },
	elementM2: { label: "Elementu laukums", unit: "m²", paired: false },
	technicalHours: { label: "Tehniskās stundas", unit: "st.", paired: true },
	labor: { label: "Izstrāde", unit: "st./m²", paired: true },
	hours: { label: "Kopējās stundas", unit: "st.", paired: false },
	money: { label: "Kopējās izmaksas", unit: "€", paired: false },
} as const;

export type ZtcChartMetric = keyof typeof ZTC_CHART_METRICS;

const finite = (value: number | null) =>
	value != null && Number.isFinite(value) ? value : null;

function padded(value: number) {
	if (value <= 0) return 1;
	const step = 10 ** Math.floor(Math.log10(value)) / 5;
	return Math.ceil((value * 1.15) / step) * step;
}

export function createZtcComparisonBars(
	projects: ZtcChartProject[],
	metric: ZtcChartMetric,
) {
	const definition = ZTC_CHART_METRICS[metric];
	const rows = projects.map((project) => {
		const summary = project.summary;
		const actual = finite(
			metric === "labor" ? summary.laborNormTotal.actual : summary[metric],
		);
		const planned = finite(
			metric === "labor"
				? summary.laborNormTotal.planned
				: metric === "technicalHours"
					? summary.laborNormTotal.plannedHours
					: null,
		);
		return { project, actual, planned };
	});
	const values = rows.flatMap((row) => [row.actual ?? 0, row.planned ?? 0]);
	const min = Math.min(0, ...values);
	const max = Math.max(0, ...values);
	const lower = min < 0 ? -padded(-min) : 0;
	const upper = max > 0 ? padded(max) : min < 0 ? 0 : 1;
	const position = (value: number) => ((upper - value) / (upper - lower)) * 100;
	const baseline = position(0);
	return {
		definition,
		rows,
		ticks: [upper, (upper + lower) / 2, lower],
		position,
		baseline,
		bar: (value: number) => ({
			top: Math.min(position(value), baseline),
			scale: Math.abs(value) / (upper - lower),
		}),
	};
}
