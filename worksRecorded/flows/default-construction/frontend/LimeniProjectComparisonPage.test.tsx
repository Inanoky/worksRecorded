import { fireEvent, render, screen, within } from "@testing-library/react";
import { LimeniProjectComparisonPage } from "./LimeniProjectComparisonPage";

jest.mock("next/navigation", () => ({
	useRouter: () => ({ refresh: jest.fn() }),
}));

it("charts the selected work group and shows its project cost breakdown", () => {
	const sand = {
		area: 10,
		laborCents: 5000,
		materialCents: 1000,
		machineCents: 0,
		pricedRecords: 2,
		missingArea: 1,
		missingCost: 0,
	};
	const xps = {
		...sand,
		area: 50,
		laborCents: 10000,
		materialCents: 4000,
		missingArea: 0,
	};
	render(
		<LimeniProjectComparisonPage
			data={{
				projects: [
					{
						id: "a",
						name: "Projekts A",
						works: { sand, xps },
						unassignedCostCents: 0,
					},
					{
						id: "b",
						name: "Projekts B",
						works: { xps: { ...xps, pricedRecords: 0 } },
						unassignedCostCents: 0,
					},
				],
				projectsWithoutEstimate: 1,
			}}
		/>,
	);
	const chart = within(
		screen.getByRole("region", { name: "Projektu salīdzinājuma grafiks" }),
	);
	expect(
		chart.getByRole("button", {
			name: /Projekts A, 6 eiro par kvadrātmetru, nepilnīgi dati/,
		}),
	).toBeVisible();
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
	fireEvent.change(chart.getByRole("combobox", { name: "Darbu veids" }), {
		target: { value: "xps" },
	});
	expect(
		chart.getByRole("button", {
			name: /Projekts A, 2,8 eiro par kvadrātmetru/,
		}),
	).toBeVisible();
	expect(
		chart.queryByRole("button", { name: /Projekts B/ }),
	).not.toBeInTheDocument();
	const details = within(
		screen.getByRole("region", { name: "Atlasītā projekta izmaksas" }),
	);
	expect(details.getByText("50 m²")).toBeVisible();
	expect(details.getByRole("link", { name: "Atvērt Forma 2" })).toHaveAttribute(
		"href",
		"/dashboard/sites/a/analytics",
	);
});
