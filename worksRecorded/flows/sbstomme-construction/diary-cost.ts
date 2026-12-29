import "server-only";
import type { Prisma } from "@prisma/client";
import { getCurrentForma2WorkSelections } from "@/flows/default-construction/backend/forma2-data-read";
import type {
	DefaultConstructionForma2State,
	Forma2Position,
} from "@/flows/default-construction/lib/forma2-analytics";
import {
	getForma2DiaryQuantity,
	normalizeForma2QuantityUnit,
} from "@/flows/default-construction/lib/forma2-quantities";
import {
	calculateDefaultConstructionWorkCost,
	getDefaultConstructionProductivitySettings,
	readDefaultConstructionRecordedCost,
} from "@/flows/default-construction/lib/site-diary-productivity-settings";
import { calculateDefaultConstructionManHours } from "@/flows/default-construction/lib/site-diary-summary";
import { createSbStommeDiaryCostSettingLookup } from "./diary-cost-settings";
import { diaryMetadata, diaryRecordScope } from "./diary-record";
import { diaryDateOnlyRange } from "./diary-register-read";
import {
	sharedWorkerQuantities,
	type WorkerQuantityRecord,
	workerWorkMeasurement,
} from "./shared-work";

type DiaryCostEntry = {
	record: WorkerQuantityRecord & {
		Works: string | null;
		Comments_Custom_1?: string | null;
		WorkersInvolved: number | null;
	};
	position?: Forma2Position;
};

export async function readSbStommeDiaryCosts(
	db: Pick<Prisma.TransactionClient, "sitediaryrecords">,
	site: { id: string; organizationId: string; siteDiaryRecordsMap: unknown },
	state: DefaultConstructionForma2State,
	entries: DiaryCostEntry[],
) {
	const rawConfig = site.siteDiaryRecordsMap;
	const config =
		rawConfig && typeof rawConfig === "object" && !Array.isArray(rawConfig)
			? (rawConfig as Record<string, unknown>)
			: {};
	const { positionByWorkKey } = getCurrentForma2WorkSelections(config, state);
	const costSettingFor = createSbStommeDiaryCostSettingLookup(
		getDefaultConstructionProductivitySettings(config).works,
		positionByWorkKey,
		state.document?.id,
	);

	const costs = entries.map(({ record, position }) => {
		const { form, management } = diaryMetadata(record);
		const recordedCost = readDefaultConstructionRecordedCost(config, record);
		const { actualCost, mode, unitRate } = calculateDefaultConstructionWorkCost(
			{
				setting: costSettingFor(record.Works, position),
				unit: normalizeForma2QuantityUnit(record.Units ?? ""),
				amount:
					form || management
						? record.Amounts
						: getForma2DiaryQuantity(record, config),
				hours: calculateDefaultConstructionManHours(record),
				recordedCost,
			},
		);
		const measurement =
			mode === "output" &&
			recordedCost === undefined &&
			actualCost != null &&
			actualCost > 0
				? workerWorkMeasurement(record)
				: null;
		return { id: record.id, actualCost, unitRate, measurement };
	});

	const shared = costs.flatMap(({ measurement }) =>
		measurement?.location.trim() ? [measurement] : [],
	);
	if (!shared.length) {
		return new Map(costs.map(({ id, actualCost }) => [id, actualCost]));
	}
	const dates = [...new Set(shared.map(({ date }) => date))];
	const peers = await db.sitediaryrecords.findMany({
		where: {
			...diaryRecordScope(site.id, site.organizationId),
			workerId: { not: null },
			Amounts: { in: [...new Set(shared.map(({ quantity }) => quantity))] },
			AND: [
				{ OR: dates.map((date) => ({ Date: diaryDateOnlyRange(date, date) })) },
			],
		},
		select: {
			id: true,
			Date: true,
			Location: true,
			Amounts: true,
			Units: true,
			TimeInvolved: true,
			workerId: true,
			evalMetadata: true,
		},
	});
	const candidates = new Map<string, WorkerQuantityRecord>(
		peers.map((record) => [record.id, record]),
	);
	for (const { record } of entries) candidates.set(record.id, record);
	const shares = sharedWorkerQuantities([...candidates.values()]);
	return new Map(
		costs.map(({ id, actualCost, unitRate, measurement }) => {
			const share = measurement ? shares.get(id) : undefined;
			return [
				id,
				share !== undefined && unitRate !== null
					? share * unitRate
					: actualCost,
			];
		}),
	);
}
