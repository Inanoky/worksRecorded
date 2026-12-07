import type { Forma2ActualSource, Forma2Position } from "./forma2-analytics";
import {
	limeniWorkCostPerSquareMetre,
	summarizeLimeniProjectComparison,
} from "./limeni-project-comparison";

const position = (
	id: string,
	name: string,
	parentId: string | null = null,
): Forma2Position => ({
	id,
	name,
	parentId,
	unit: "m²",
	kind: parentId ? "material" : "work",
	code: "",
	categoryCode: "",
	categoryName: "",
	sourceRow: 1,
	plannedQuantity: 500,
	laborNormHoursPerUnit: null,
	hourlyRate: null,
	plannedWorkCost: 0,
	plannedMaterialCost: 0,
	plannedMechanismCost: 0,
	plannedTotalCost: 0,
});

const work = (
	id: string,
	selectedPositionId: string,
	actualCost: number | null,
): Forma2ActualSource => ({
	id,
	selectedPositionId,
	actualCost,
	type: "work",
	label: id,
	secondaryLabel: "",
	date: null,
	unit: "m2",
	quantity: 900,
	hours: null,
});

it("calculates weighted cost per measured m² and keeps PEPI separate from film", () => {
	const result = summarizeLimeniProjectComparison(
		{
			positions: [
				position("a", "PA1.1 - Sausā betona grīda"),
				position("b", "PA1.2 - Estrich"),
				position("child", "Piegāde", "a"),
				position("pepi", "PA1.1 - PEPI Trafo plēve"),
				position("film", "Plēve, atbilstoši ThermoWhite system"),
			],
			sources: [
				work("a1", "a", 100),
				work("b1", "b", 140),
				work("p", "pepi", 15),
				work("missing", "b", null),
				{ ...work("invoice", "child", 90), type: "material" },
				{ ...work("machine", "a", 20), type: "material" },
			],
			allocations: [
				{
					sourceType: "material",
					sourceId: "invoice",
					positionId: "child",
					method: "manual",
					confidence: null,
					assignedAt: "",
					split: {
						mode: "cost",
						parts: [
							{ positionId: "child", value: 40 },
							{ positionId: "film", value: 30 },
						],
					},
				},
				{
					sourceType: "material",
					sourceId: "machine",
					positionId: "a",
					method: "manual",
					confidence: null,
					assignedAt: "",
					costKind: "mechanism",
				},
			],
		},
		new Map([
			["a1", { quantity: 10, drawingIds: [] }],
			["b1", { quantity: 30, drawingIds: [] }],
			["p", { quantity: 5, drawingIds: [] }],
		]),
		{},
	);
	expect(result.works.estrich).toMatchObject({
		area: 40,
		laborCents: 24_000,
		materialCents: 4_000,
		machineCents: 2_000,
		missingArea: 1,
		missingCost: 1,
	});
	expect(limeniWorkCostPerSquareMetre(result.works.estrich)).toBe(7.5);
	expect(limeniWorkCostPerSquareMetre(result.works.pepi)).toBe(3);
	expect(result.works.film?.materialCents).toBe(3_000);
	expect(limeniWorkCostPerSquareMetre(result.works.film)).toBeNull();
	expect(result.unassignedCostCents).toBe(2_000);
});

it("keeps unpriced measured work distinct from a recorded zero cost", () => {
	const result = summarizeLimeniProjectComparison(
		{
			positions: [position("sand", "Smilts"), position("xps", "XPS")],
			sources: [work("sand", "sand", null), work("xps", "xps", 0)],
			allocations: [],
		},
		new Map([
			["sand", { quantity: 10, drawingIds: [] }],
			["xps", { quantity: 10, drawingIds: [] }],
		]),
		{},
	);
	expect(limeniWorkCostPerSquareMetre(result.works.sand)).toBeNull();
	expect(limeniWorkCostPerSquareMetre(result.works.xps)).toBe(0);
});
