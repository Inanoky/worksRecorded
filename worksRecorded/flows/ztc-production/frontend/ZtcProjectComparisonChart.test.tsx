import { fireEvent, render, screen, within } from "@testing-library/react";
import type { ZtcChartProject } from "@/flows/ztc-production/lib/ztc-comparison-chart";
import { ZtcProjectComparisonChart } from "./ZtcProjectComparisonChart";

const projects: ZtcChartProject[] = [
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
];

it("shows cost per square metre by default and selects the corresponding project", () => {
	const onSelect = jest.fn();
	render(
		<ZtcProjectComparisonChart
			projects={projects}
			selectedKey="a"
			onSelect={onSelect}
		/>,
	);
	expect(screen.getByLabelText("Grafika rādītājs")).toHaveValue("costPerM2");
	const bar = screen.getByRole("button", {
		name: "Projekts A: Izmaksas uz m² 40 €/m²",
	});
	fireEvent.click(bar);
	expect(onSelect).toHaveBeenCalledWith("a");
	expect(bar).toHaveAttribute("aria-pressed", "true");
});

it("compares actual and planned values for hours and labour rates", () => {
	render(
		<ZtcProjectComparisonChart
			projects={projects}
			selectedKey="a"
			onSelect={jest.fn()}
		/>,
	);
	fireEvent.change(screen.getByLabelText("Grafika rādītājs"), {
		target: { value: "technicalHours" },
	});
	expect(
		screen.getByRole("button", {
			name: "Projekts A: Tehniskās stundas 120 st.; Plāns 100 st.",
		}),
	).toBeVisible();
	fireEvent.change(screen.getByLabelText("Grafika rādītājs"), {
		target: { value: "labor" },
	});
	const bar = screen.getByRole("button", {
		name: "Projekts A: Izstrāde 0,3 st./m²; Plāns 0,25 st./m²",
	});
	fireEvent.focus(bar);
	expect(
		within(screen.getByRole("tooltip")).getByText("Plāns: 0,25 st./m²"),
	).toBeVisible();
});

it("shows missing area costs as unknown while keeping the project selectable", () => {
	render(
		<ZtcProjectComparisonChart
			projects={[
				{
					...projects[0],
					summary: { ...projects[0].summary, costPerM2: null },
				},
			]}
			selectedKey="a"
			onSelect={jest.fn()}
		/>,
	);
	expect(
		screen.getByRole("button", { name: "Projekts A: Izmaksas uz m² —" }),
	).toBeVisible();
	expect(screen.getByText("—")).toBeVisible();
});
