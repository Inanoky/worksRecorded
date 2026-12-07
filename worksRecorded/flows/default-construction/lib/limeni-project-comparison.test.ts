import type { Forma2ActualSource, Forma2Position } from "./forma2-analytics";
import {
	limeniWorkCostPerSquareMetre,
	summarizeLimeniJournalComparison,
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
	expect(result.works.estrich?.incompleteRecords).toEqual([
		expect.objectContaining({
			work: "PA1.2 - Estrich",
			missingArea: true,
			missingCost: true,
		}),
	]);
	expect(limeniWorkCostPerSquareMetre(result.works.pepi)).toBe(3);
	expect(result.works.film?.materialCents).toBe(3_000);
	expect(limeniWorkCostPerSquareMetre(result.works.film)).toBeNull();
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

it("classifies generic journal work by the note and uses matched Begin cost and actual area", () => {
	const record = {
		id: "estrich",
		Date: new Date("2026-11-03T10:00:00Z"),
		Works: "Papildu darbi",
		Location: null,
		Units: "m2",
		Amounts: 121,
		Comments_Custom_1: "113.85",
		Comments: "Estrich 65 mm, 37 maisi. Aprēķins 113,85 m².",
		evalMetadata: {
			beginSalaryAllocation: {
				kind: "begin-salary-allocation:v1",
				currency: "EUR",
				sourceReportId: "report",
				planSha256: "import",
				totalCents: 34293,
			},
		},
	};
	const config = {
		otherSettings: {
			defaultConstructionQuantityPlanActual: { enabled: true },
			beginSalaryAllocation: {
				costSource: "begin-report",
				sourceReportId: "report",
				planSha256: "import",
			},
		},
	};
	const result = summarizeLimeniJournalComparison(
		[
			record,
			{ ...record, id: "estrich-without-cost", evalMetadata: null },
			{
				...record,
				id: "thermowhite",
				Comments: "ThermoWhite. Līme – 60. Platība un biezums nav norādīti.",
				Comments_Custom_1: null,
			},
			{
				...record,
				id: "ambiguous",
				Comments: "ThermoWhite un XPS. Kopējās izmaksas.",
			},
			{
				...record,
				id: "thresholds",
				Comments: "Sliekšņu betonēšana abās ēkās.",
				Comments_Custom_1: null,
			},
			{
				...record,
				id: "prep",
				Comments:
					"Pieslīpēšana pirms Estrich ar planekrītu. Apjoms nav norādīts.",
				Comments_Custom_1: null,
			},
		],
		new Map(),
		config,
	);
	expect(limeniWorkCostPerSquareMetre(result.works.estrich)).toBeCloseTo(3.01);
	expect(result.works.estrich).toMatchObject({
		area: 113.85,
		laborCents: 34293,
		missingCost: 1,
		missingArea: 0,
	});
	expect(limeniWorkCostPerSquareMetre(result.works.thermowhite)).toBeNull();
	expect(result.works.thermowhite?.incompleteRecords).toEqual([
		expect.objectContaining({ missingArea: true, missingCost: false }),
	]);
	expect(result.works.xps).toBeUndefined();
	const measured = summarizeLimeniJournalComparison(
		[
			record,
			{
				...record,
				id: "granules",
				Works: "Putoplisterola granulas ar minerlo saistveli 120mm",
				Comments: "129 līmes maisi pie 120 mm. Aprēķins 215 m².",
				Comments_Custom_1: "215",
			},
		],
		new Map([[record.id, { quantity: 115, drawingIds: ["drawing"] }]]),
		config,
	);
	expect(measured.works.estrich?.area).toBe(115);
	expect(measured.works.thermowhite?.area).toBe(215);
});
