import {
	changeLabels,
	type InventoryTool,
	inventoryDatePickerValue,
	locationLabel,
	responsiblePersonLabel,
	type ToolPerson,
	type ToolProject,
} from "./model";

export const inventoryColumns = {
	name: changeLabels.name,
	model: changeLabels.model,
	manufacturer: changeLabels.manufacturer,
	serialNumber: changeLabels.serialNumber,
	owner: changeLabels.owner,
	purchaseDate: changeLabels.purchaseDate,
	warrantyUntil: changeLabels.warrantyUntil,
	location: "Atrašanās vieta",
	responsiblePerson: "Atbildīgā persona",
} as const;

export const columnLabels = {
	...inventoryColumns,
	photo: "Foto",
	history: "Vēsture",
	writtenOffAt: "Norakstīts",
};
export type InventoryColumn = keyof typeof columnLabels;
export type InventorySort = {
	key: InventoryColumn;
	direction: "ascending" | "descending";
};
const collator = new Intl.Collator("lv", {
	numeric: true,
	sensitivity: "base",
});

export function sortInventory(
	tools: InventoryTool[],
	sort: InventorySort | null,
	projects: ToolProject[],
	people: ToolPerson[],
	archived: boolean,
) {
	if (!sort || (!archived && sort.key === "writtenOffAt")) return tools;
	const { key, direction } = sort;
	const value = (tool: InventoryTool) => {
		switch (key) {
			case "location":
				return locationLabel(tool, projects);
			case "photo":
				return Number(Boolean(tool.photoUpdatedAt));
			case "history":
				return tool.historyCount ?? 0;
			case "responsiblePerson":
				return archived
					? tool.responsiblePerson
					: responsiblePersonLabel(tool, people);
			case "purchaseDate":
			case "warrantyUntil":
				return inventoryDatePickerValue(tool[key]) || tool[key];
			case "writtenOffAt":
				return tool.writtenOffAt ? Date.parse(tool.writtenOffAt) : null;
			default:
				return tool[key];
		}
	};
	return tools
		.map((tool) => ({ tool, value: value(tool) }))
		.sort((a, b) => {
			if (a.value == null || b.value == null)
				return Number(a.value == null) - Number(b.value == null);
			const order =
				typeof a.value === "number" && typeof b.value === "number"
					? a.value - b.value
					: collator.compare(String(a.value), String(b.value));
			return direction === "ascending" ? order : -order;
		})
		.map(({ tool }) => tool);
}
