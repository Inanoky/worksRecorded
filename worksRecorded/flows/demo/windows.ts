import type { Forma2Position } from "@/flows/default-construction/lib/forma2-analytics";

const openingCount = 20;
const sillLength = 27.6;
const items = [
	[
		"5b162ad5-1d3c-4a32-8c07-4fd7f4680375",
		"Uzmērīšana",
		"Logu ailu uzmērīšana un ražošanas rasējumu izstrāde",
		"gab",
		openingCount,
		8,
		0,
		0,
	],
	[
		"ff363792-b46e-4d7e-bc5f-0ad1f9591933",
		"Logu ražošana",
		"L-01 · Divvērtņu PVC logi, 1500 × 1500 mm, trīskāršs stiklojums",
		"gab",
		12,
		72,
		298,
		0,
	],
	[
		"15d1b893-47e6-4e87-89a6-e1f9acf43afb",
		"Logu ražošana",
		"L-02 · Vienvērtnes PVC logi, 1200 × 1500 mm, trīskāršs stiklojums",
		"gab",
		8,
		56,
		234,
		0,
	],
	[
		"ea6aa6a5-8603-4046-a465-3c9534768952",
		"Piegāde un montāža",
		"Logu piegāde un izkraušana objektā",
		"gab",
		1,
		60,
		0,
		180,
	],
	[
		"02366bc4-9211-4405-a2b6-2bee834bd501",
		"Piegāde un montāža",
		"Logu rāmju līmeņošana, stiprināšana un vērtņu uzstādīšana",
		"gab",
		openingCount,
		68,
		12,
		0,
	],
	[
		"f077d857-8a5b-4752-b716-3f05d3cb0e4b",
		"Piegāde un montāža",
		"Montāžas šuvju siltināšana un blīvēšana ar lentēm",
		"m",
		115.2,
		3,
		5,
		0,
	],
	[
		"6522ba73-1a1e-42f9-9b47-96a208650c56",
		"Palodzes un nodošana",
		"Iekšējo PVC palodžu piegāde un montāža",
		"m",
		sillLength,
		7,
		15,
		0,
	],
	[
		"26e35bf7-7331-453b-8f20-6648824bd18e",
		"Palodzes un nodošana",
		"Ārējo skārda palodžu izgatavošana un montāža",
		"m",
		sillLength,
		8,
		16,
		0,
	],
	[
		"4c67320f-9f51-44a1-a9fe-17c2446fffe1",
		"Palodzes un nodošana",
		"Logu furnitūras regulēšana un darbības pārbaude",
		"gab",
		openingCount,
		10,
		0,
		0,
	],
] as const;

export const windowPositions = items.map(
	(
		[id, group, name, unit, plannedQuantity, work, material, mechanism],
		index,
	) => {
		const cost = (rate: number) =>
			Math.round(rate * plannedQuantity * 100) / 100;
		return {
			group,
			position: {
				id,
				name,
				unit,
				plannedQuantity,
				code: `5.${index + 1}`,
				kind: "work",
				categoryCode: "5",
				categoryName: "Logu montāža",
				parentId: null,
				sourceRow: 18 + index,
				hourlyRate: 12.5,
				laborNormHoursPerUnit: work / 12.5,
				plannedWorkCost: cost(work),
				plannedMaterialCost: cost(material),
				plannedMechanismCost: cost(mechanism),
				plannedTotalCost: cost(work + material + mechanism),
			} satisfies Forma2Position,
		};
	},
);
export const windowTotal = windowPositions.reduce(
	(sum, { position }) => sum + Math.round(position.plannedTotalCost * 100),
	0,
);
