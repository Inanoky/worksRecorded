import defaultConfig from "@/components/sitediary/configs/defaultConfig.json";
import { normalizeDiaryQuantityUnit } from "@/flows/default-construction/lib/diary-quantity-units";
import { SB_STOMME_NONCONFORMITY_UNITS } from "./forma2-nonconformities";

const standardUnits = [
	...SB_STOMME_NONCONFORMITY_UNITS.map((unit) =>
		unit === "m2" ? "m²" : unit === "m3" ? "m³" : unit,
	),
	...Object.values(defaultConfig.Units.DropDownOptions),
];

export function getSbStommeAdditionalWorkUnits(
	projectUnits: readonly string[],
	currentUnit = "",
) {
	const options = new Map<string, string>();
	for (const value of [currentUnit, ...standardUnits, ...projectUnits]) {
		const unit = typeof value === "string" ? value.trim() : "";
		const key = normalizeDiaryQuantityUnit(unit);
		if (key && unit.length <= 40 && !options.has(key)) options.set(key, unit);
	}
	return [...options.values()];
}

export function isSbStommeAdditionalWorkUnit(
	unit: string,
	projectUnits: readonly string[],
) {
	const key = normalizeDiaryQuantityUnit(unit);
	return getSbStommeAdditionalWorkUnits(projectUnits).some(
		(option) => normalizeDiaryQuantityUnit(option) === key,
	);
}
