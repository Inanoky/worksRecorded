import type { Forma2Position } from "@/flows/default-construction/lib/forma2-analytics";
import { normalizeForma2QuantityUnit } from "@/flows/default-construction/lib/forma2-quantities";
import { normalizeForma2WorkOptionKey } from "@/flows/default-construction/lib/forma2-work-options-manifest";
import type { DefaultConstructionWorkProductivitySetting } from "@/flows/default-construction/lib/site-diary-productivity-settings";
import { readSbStommeForma2WorkPlan } from "./work-plan";

export function createSbStommeDiaryCostSettingLookup(
	works: DefaultConstructionWorkProductivitySetting[],
	positionByWorkKey: ReadonlyMap<string, string>,
	documentId: string | undefined,
) {
	const byWork = new Map(
		works.map((setting) => [
			normalizeForma2WorkOptionKey(setting.work),
			setting,
		]),
	);
	const byPosition = new Map<
		string,
		DefaultConstructionWorkProductivitySetting
	>();
	for (const [workKey, positionId] of positionByWorkKey) {
		const setting = byWork.get(workKey);
		if (!setting) continue;
		const source = setting.source;
		if (source?.type === "forma2") {
			if (source.documentId === documentId && source.positionId === positionId)
				byPosition.set(positionId, setting);
		} else if (!byPosition.has(positionId)) {
			byPosition.set(positionId, setting);
		}
	}

	return (
		work: string | null,
		position?: Forma2Position,
	): DefaultConstructionWorkProductivitySetting => {
		const key = normalizeForma2WorkOptionKey(work);
		const named = byWork.get(key);
		const saved = position ? byPosition.get(position.id) : named;
		const legacy =
			position &&
			!named?.source &&
			!positionByWorkKey.has(key) &&
			normalizeForma2WorkOptionKey(position.name) === key
				? named
				: undefined;
		const plan = readSbStommeForma2WorkPlan(position);
		return {
			work: saved?.work ?? work ?? "",
			unit: normalizeForma2QuantityUnit(
				saved?.unit || position?.unit || legacy?.unit || "",
			),
			laborNormHoursPerUnit:
				saved?.laborNormHoursPerUnit ??
				plan?.laborNormHoursPerUnit ??
				legacy?.laborNormHoursPerUnit ??
				null,
			hourlyCost:
				saved?.hourlyCost ?? plan?.hourlyCost ?? legacy?.hourlyCost ?? null,
			costCalculationMode:
				saved?.costCalculationMode ?? legacy?.costCalculationMode,
		};
	};
}
