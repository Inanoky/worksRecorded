import type { Forma2ClientCosts } from "@/flows/default-construction/lib/forma2-client-costs";
import { projectSpendingInput } from "@/flows/default-construction/lib/spending-project";
import {
	isAreaUnit,
	measuredPlanningArea,
} from "@/flows/default-construction/visual/drawing-scale";
import type { VisualState } from "@/flows/default-construction/visual/model";
import type { VisualPlanArea } from "@/flows/default-construction/visual/planning-model";
import type { LocalData } from "./store";

const a3Landscape = {
	width: (420 * 72) / 25.4,
	height: (297 * 72) / 25.4,
	scales: [50],
};

export function ozoluSpendingInput(data: LocalData) {
	const snapshot = data.snapshot;
	const costs: Forma2ClientCosts = snapshot.forma2.data.clientCosts;
	const areaSources = new Set(
		costs.sources
			.filter((source) => source.type === "work" && isAreaUnit(source.unit))
			.map((source) => source.id),
	);
	const quantities = new Map<string, number>();
	for (const { drawing } of snapshot.drawings as {
		drawing: { state: VisualState };
	}[]) {
		const ids = new Map(
			drawing.state.evidence.map((evidence) => [
				evidence.id,
				evidence.recordId,
			]),
		);
		const areas = new Map<string, VisualPlanArea[]>();
		for (const { id, evidenceId, page, polygon } of drawing.state.marks) {
			const recordId = ids.get(evidenceId);
			if (!recordId || !areaSources.has(recordId) || page !== 1) continue;
			const group = areas.get(recordId) ?? [];
			group.push({ id, page, polygon });
			areas.set(recordId, group);
		}
		for (const [recordId, group] of areas) {
			const squareMetres = measuredPlanningArea(
				group,
				{ 1: a3Landscape },
				drawing.state.pageScales ?? {},
			);
			if (squareMetres !== null && squareMetres > 0)
				quantities.set(
					recordId,
					(quantities.get(recordId) ?? 0) + squareMetres,
				);
		}
	}

	return projectSpendingInput({
		data: {
			siteName: snapshot.forma2.data.siteName,
			clientCosts: {
				...costs,
				sources: costs.sources.map((source) => {
					const quantity = quantities.get(source.id);
					return source.type === "work" && quantity !== undefined
						? { ...source, quantity, quantitySource: "drawing" }
						: source;
				}),
			},
		},
		config: snapshot.config,
		rows: snapshot.diary.rows,
	});
}
