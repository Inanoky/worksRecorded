export type BisDiaryReference = { id: string; label: string };
export type BisDiaryReferences = {
	scope: string;
	drawings: BisDiaryReference[];
	estimates: (BisDiaryReference & {
		measurementId?: string;
		measurementUnit?: string;
	})[];
};

export function bisNumericId(value: string): number {
	if (!/^[1-9]\d*$/.test(value) || !Number.isSafeInteger(Number(value)))
		throw new Error("Nederīgs BIS identifikators.");
	return Number(value);
}

export function performedWorkReferences(
	references: BisDiaryReferences,
	selection: {
		projectDocumentIds?: string[];
		estimatePositionId?: string | null;
	},
) {
	const ids = [...new Set(selection.projectDocumentIds ?? [])];
	for (const id of ids) {
		bisNumericId(id);
		if (!references.drawings.some((drawing) => drawing.id === id))
			throw new Error(
				"Rasējums nav pieejams šajā BIS lietā. Atjaunojiet BIS sarakstus.",
			);
	}
	const estimateId = selection.estimatePositionId;
	const estimate = references.estimates.find((item) => item.id === estimateId);
	if (estimateId && !estimate)
		throw new Error(
			"Tāmes pozīcija nav pieejama šajā BIS kārtā. Atjaunojiet BIS sarakstus.",
		);
	return {
		measurementId: estimate?.measurementId,
		measurementUnit: estimate?.measurementUnit,
		attributes: ids.length
			? { project_document_ids: ids.map(bisNumericId) }
			: {},
		relationships: estimateId
			? {
					estimate_positions: {
						data: [{ type: "estimate_position", id: bisNumericId(estimateId) }],
					},
				}
			: {},
	};
}

export function mapBisDiaryReferences(
	scope: string,
	round: string | number | null,
	drawings: { id: unknown; attributes?: Record<string, any> }[],
	estimates: { id: unknown; attributes?: Record<string, any> }[],
	measurements: { id: unknown; attributes?: Record<string, any> }[],
): BisDiaryReferences {
	return {
		scope,
		drawings: drawings.map((row) => ({
			id: String(row.id),
			label: [
				row.attributes?.drawing_design,
				row.attributes?.original_number,
				row.attributes?.name || `Lapa ${row.id}`,
				row.attributes?.revision != null
					? `rev. ${row.attributes.revision}`
					: null,
			]
				.filter(Boolean)
				.join(" · "),
		})),
		estimates: estimates
			.filter((row) => {
				const a = row.attributes ?? {};
				if (a.type !== "element") return false;
				const rounds = a.related_case_construction_round_ids ?? [];
				return (
					round == null ||
					(a.case_construction_round_id == null && rounds.length === 0) ||
					String(a.case_construction_round_id) === String(round) ||
					rounds.some((id: unknown) => String(id) === String(round))
				);
			})
			.map((row) => {
				const measurementId = String(row.attributes?.measure ?? "").trim();
				return {
					id: String(row.id),
					label:
						[row.attributes?.position_number, row.attributes?.description]
							.filter(Boolean)
							.join(" · ") || `Pozīcija ${row.id}`,
					measurementId: /^[1-9]\d*$/.test(measurementId)
						? measurementId
						: undefined,
					measurementUnit: measurements.find(
						(item) => String(item.attributes?.code) === measurementId,
					)?.attributes?.name,
				};
			}),
	};
}
