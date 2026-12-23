import "server-only";
import {
	getCurrentForma2WorkSelections,
	readStoredState,
} from "@/flows/default-construction/backend/forma2-data-read";
import {
	type DefaultConstructionForma2State,
	resolveForma2PositionId,
} from "@/flows/default-construction/lib/forma2-analytics";
import { normalizeForma2WorkOptionKey } from "@/flows/default-construction/lib/forma2-work-options-manifest";
import { type DiaryReviewMetadata, diaryMetadata } from "./diary-record";

export function createSbStommeDiaryPositionLookup(
	state: DefaultConstructionForma2State,
	config: unknown,
) {
	const positions = new Map(
		(state.document?.positions ?? [])
			.filter((position) => position.kind === "work")
			.map((position) => [position.id, position]),
	);
	const { positionByWorkKey } = getCurrentForma2WorkSelections(
		config && typeof config === "object" && !Array.isArray(config)
			? config
			: {},
		state,
	);
	const allocations = new Map(
		state.allocations
			.filter(
				(allocation) =>
					allocation.sourceType === "work" &&
					positions.has(allocation.positionId),
			)
			.map((allocation) => [allocation.sourceId, allocation]),
	);

	return (
		record: { id: string; Works: string | null } & DiaryReviewMetadata,
	) => {
		const { management, form } = diaryMetadata(record);
		const position =
			management?.position === undefined ? form : management.position;
		const selectedPositionId =
			position === undefined
				? (positionByWorkKey.get(normalizeForma2WorkOptionKey(record.Works)) ??
					null)
				: position?.documentId === state.document?.id
					? (position?.positionId ?? null)
					: null;
		const positionId = resolveForma2PositionId(
			{ type: "work", selectedPositionId },
			allocations.get(record.id),
			positions,
		);
		return positionId ? positions.get(positionId) : undefined;
	};
}

export async function readSbStommeDiaryPositionCodeLookup(
	siteId: string,
	config: unknown,
) {
	const resolve = createSbStommeDiaryPositionLookup(
		await readStoredState(siteId),
		config,
	);
	return (record: { id: string; Works: string | null } & DiaryReviewMetadata) =>
		resolve(record)?.code || undefined;
}
