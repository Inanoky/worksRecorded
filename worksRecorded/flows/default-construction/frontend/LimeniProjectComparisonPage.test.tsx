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
