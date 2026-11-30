/** @jest-environment node */

import { spendingForecast } from "@/flows/default-construction/lib/spending-forecast";
import { buildSpendingEntries } from "@/flows/default-construction/lib/spending-timeline";
import { ozoluSpendingInput } from "./spending";
import { getData } from "./store";

it("uses the saved Ozolu costs and derives the Līmeni projection from demo polygons", () => {
	const local = getData();
	const costs = local.snapshot.forma2.data.clientCosts;
	const { current, proposed } = ozoluSpendingInput(local);
	expect(proposed).toBe(current);
	const entries = buildSpendingEntries(current);
	expect(entries.reduce((total, entry) => total + (entry.cents ?? 0), 0)).toBe(
		buildSpendingEntries(costs).reduce(
			(total, entry) => total + (entry.cents ?? 0),
			0,
		),
	);
	expect(
		current.sources.some(
			(source) =>
				source.quantitySource === "drawing" && Number(source.quantity) > 0,
		),
	).toBe(true);
	expect(
		costs.sources.every(
			(source: { quantitySource?: string }) => !source.quantitySource,
		),
	).toBe(true);
	const forecast = spendingForecast(current, "2026-11-20");
	expect(forecast.finalCost).not.toBeNull();
	expect(forecast.finalCost).toBeGreaterThan(forecast.actual);
	expect(forecast.earned).toBeGreaterThan(0);
});
