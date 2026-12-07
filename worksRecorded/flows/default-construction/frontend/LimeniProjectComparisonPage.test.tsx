import { fireEvent, render, screen, within } from "@testing-library/react";
import ProjectComparisonLoading from "@/app/dashboard/project-comparison/loading";
import { LimeniProjectComparisonPage } from "./LimeniProjectComparisonPage";

jest.mock("next/navigation", () => ({
	useRouter: () => ({ refresh: jest.fn() }),
	usePathname: () => "/dashboard/project-comparison",
}));

it("charts the selected work group and shows the comparison without the detail section", () => {
	const sand = {
		area: 10,
		laborCents: 5000,
		materialCents: 1000,
		machineCents: 0,
		pricedRecords: 2,
		missingArea: 1,
		missingCost: 0,
		incompleteRecords: [
			{
				id: "unmeasured",
				date: "2026-12-04T10:00:00Z",
				work: "Smilts izlīdzināšana",
				position: "34.02",
				location: "1. stāvs",
				missingArea: true,
				missingCost: false,
			},
		],
	};
	const xps = {
		...sand,
		area: 50,
		laborCents: 10000,
		materialCents: 4000,
		missingArea: 0,
		incompleteRecords: [],
	};
	render(
		<LimeniProjectComparisonPage
			refreshing={false}
			onRefresh={jest.fn()}
			data={{
				projects: [
					{
						id: "a",
						name: "Projekts A",
						source: "forma2",
						works: { sand, xps },
					},
					{
						id: "b",
						name: "Projekts B",
						source: "journal",
						works: { xps: { ...xps, pricedRecords: 0 } },
					},
				],
			}}
		/>,
	);
	const chart = within(
		screen.getByRole("region", { name: "Projektu salīdzinājuma grafiks" }),
	);
	expect(chart.getByText("Projekts A").closest("li")).toHaveTextContent(
		/6 eiro par kvadrātmetru.*nepilnīgi dati/,
	);
	const table = within(screen.getByRole("table"));
	expect(
		table.getByRole("columnheader", { name: "PEPI Trafo (€/m²)" }),
	).toBeVisible();
	expect(
		table.getAllByRole("columnheader", { name: /\(€\/m²\)$/ }),
	).toHaveLength(6);
	expect(
		within(table.getByRole("row", { name: /Projekts B/ })).getAllByText("—"),
	).toHaveLength(6);
	expect(table.getByText("Begin · Darbs")).toBeVisible();
	const sourceCell = table.getByRole("button", {
		name: /Projekts A, Smilts, 6\*.*skatīt nepilnīgos ierakstus/i,
	});
	fireEvent.click(sourceCell);
	const details = within(
		screen.getByRole("dialog", { name: "Nepilnīgie ieraksti" }),
	);
	expect(details.getByText("34.02 · Smilts izlīdzināšana")).toBeVisible();
	expect(details.getByText("Platība")).toBeVisible();
	fireEvent.click(details.getByRole("button", { name: "Close" }));
	fireEvent.change(chart.getByRole("combobox", { name: "Darbu veids" }), {
		target: { value: "xps" },
	});
	expect(chart.getByText("Projekts A").closest("li")).toHaveTextContent(
		/2,8 eiro par kvadrātmetru/,
	);
	expect(chart.queryByText("Projekts B")).not.toBeInTheDocument();
	expect(
		screen.queryByRole("link", { name: "Atvērt Forma 2" }),
	).not.toBeInTheDocument();
});

it("shows the standard opening overlay while the route loads", () => {
	render(<ProjectComparisonLoading />);
	expect(
		screen.getByRole("status", { name: "Ielādē projektu salīdzinājumu…" }),
	).toBeVisible();
});

it("filters the graph by searchable project tags and rate coverage without refreshing the table", () => {
	const complete = {
		area: 10,
		laborCents: 5000,
		materialCents: 0,
		machineCents: 0,
		pricedRecords: 1,
		missingArea: 0,
		missingCost: 0,
		incompleteRecords: [],
	};
	const partial = {
		...complete,
		missingCost: 1,
		incompleteRecords: [
			{
				id: "missing-cost",
				date: null,
				work: "Estrich",
				position: null,
				location: "",
				missingArea: false,
				missingCost: true,
			},
		],
	};
	const onRefresh = jest.fn();
	render(
		<LimeniProjectComparisonPage
			refreshing={false}
			onRefresh={onRefresh}
			data={{
				projects: [
					{
						id: "smerla",
						name: "Šmerļa iela 3",
						source: "journal",
						works: { estrich: partial },
					},
					{
						id: "dzintaru",
						name: "Dzintaru prospekts 19",
						source: "journal",
						works: { estrich: complete },
					},
					{
						id: "raudas",
						name: "Raudas iela",
						source: "journal",
						works: { estrich: complete },
					},
					{ id: "kanala", name: "Kanāla iela 1", source: "journal", works: {} },
				],
			}}
		/>,
	);
	const chart = within(
		screen.getByRole("region", { name: "Projektu salīdzinājuma grafiks" }),
	);
	const rates = () =>
		within(chart.getByRole("list", { name: "Projektu likmes" }));
	const picker = chart.getByRole("button", {
		name: "Atlasīt projektus grafikā",
	});
	expect(rates().getAllByRole("listitem")).toHaveLength(3);

	fireEvent.click(picker);
	const choices = within(
		screen.getByRole("dialog", { name: "Projekti grafikā" }),
	);
	const search = choices.getByRole("textbox", { name: "Meklēt projektu" });
	fireEvent.change(search, { target: { value: "smerla" } });
	expect(choices.getAllByRole("checkbox")).toHaveLength(1);
	fireEvent.click(choices.getByRole("checkbox", { name: "Šmerļa iela 3" }));
	fireEvent.change(search, { target: { value: "dzintaru" } });
	fireEvent.click(
		choices.getByRole("checkbox", { name: "Dzintaru prospekts 19" }),
	);
	fireEvent.keyDown(search, { key: "Escape" });

	expect(
		chart.getByRole("button", { name: "Noņemt Šmerļa iela 3" }),
	).toBeVisible();
	expect(rates().getAllByRole("listitem")).toHaveLength(2);
	expect(
		within(screen.getByRole("table")).getByRole("row", { name: /Raudas iela/ }),
	).toBeVisible();

	const coverage = chart.getByRole("combobox", { name: "Datu pilnīgums" });
	fireEvent.change(coverage, { target: { value: "complete" } });
	expect(rates().getByText("Dzintaru prospekts 19")).toBeVisible();
	expect(rates().queryByText("Šmerļa iela 3")).not.toBeInTheDocument();
	fireEvent.change(coverage, { target: { value: "partial" } });
	expect(rates().getByText("Šmerļa iela 3")).toBeVisible();

	fireEvent.click(chart.getByRole("button", { name: "Noņemt Šmerļa iela 3" }));
	expect(chart.getByRole("status")).toHaveTextContent(
		"Šiem filtriem atbilstošu likmju nav.",
	);
	fireEvent.click(chart.getByRole("button", { name: "Notīrīt projektus" }));
	expect(rates().getByText("Šmerļa iela 3")).toBeVisible();
	fireEvent.change(coverage, { target: { value: "all" } });
	expect(rates().getAllByRole("listitem")).toHaveLength(3);
	expect(onRefresh).not.toHaveBeenCalled();
});

it("updates the benchmark line and bar colours for each work type", () => {
	const work = {
		area: 100,
		laborCents: 20000,
		materialCents: 0,
		machineCents: 0,
		pricedRecords: 1,
		missingArea: 0,
		missingCost: 0,
		incompleteRecords: [],
	};
	const onRefresh = jest.fn();
	render(
		<LimeniProjectComparisonPage
			refreshing={false}
			onRefresh={onRefresh}
			data={{
				projects: [
					{
						id: "a",
						name: "Projekts A",
						source: "forma2",
						works: { estrich: work, xps: { ...work, laborCents: 90000 } },
					},
					{
						id: "b",
						name: "Projekts B",
						source: "forma2",
						works: { estrich: { ...work, laborCents: 24990 } },
					},
					{
						id: "c",
						name: "Projekts C",
						source: "forma2",
						works: { estrich: { ...work, laborCents: 40000 } },
					},
				],
			}}
		/>,
	);
	const chart = within(
		screen.getByRole("region", { name: "Projektu salīdzinājuma grafiks" }),
	);
	const slider = chart.getByRole("slider", { name: "Izmaksu norma" });
	const input = chart.getByRole("textbox", { name: "Izmaksu norma (€/m²)" });
	const line = chart.getByTestId("comparison-benchmark-line");
	const row = (name: string) => chart.getByText(name).closest("li");
	expect(slider).toHaveValue("2.5");
	expect(line).toHaveStyle({ left: "62.5%" });
	expect(row("Projekts A")?.querySelector(".bg-emerald-600")).toBeVisible();
	expect(
		row("Projekts B")?.querySelector(".bg-muted-foreground"),
	).toBeVisible();
	expect(row("Projekts C")?.querySelector(".bg-red-600")).toBeVisible();
	fireEvent.change(slider, { target: { value: "3.25" } });
	expect(input).toHaveValue("3,25");
	expect(line).toHaveStyle({ left: "81.25%" });
	expect(row("Projekts B")).toHaveTextContent("zem normas");
	fireEvent.change(input, { target: { value: "5,25" } });
	expect(slider).toHaveValue("5.25");
	expect(line).toHaveStyle({ left: "100%" });
	expect(row("Projekts C")?.querySelector(".bg-emerald-600")).toBeVisible();
	const group = chart.getByRole("combobox", { name: "Darbu veids" });
	fireEvent.change(group, { target: { value: "xps" } });
	expect(input).toHaveValue("9");
	fireEvent.change(group, { target: { value: "estrich" } });
	expect(input).toHaveValue("5,25");
	expect(onRefresh).not.toHaveBeenCalled();
});
