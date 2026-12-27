import "server-only";
import type { Prisma } from "@prisma/client";
import { loadDefaultConstructionForma2Data } from "@/flows/default-construction/backend/forma2-data-read";
import { buildForma2AnalyticsView } from "@/flows/default-construction/lib/forma2-analytics";
import {
	getForma2QuantityExclusion,
	getForma2ReportedQuantity,
	normalizeForma2QuantityUnit,
} from "@/flows/default-construction/lib/forma2-quantities";
import { diaryPerson } from "./diary-person";
import {
	diaryEntryRevision,
	isDiaryApprovalCurrent,
	isSubmittedDiaryWork,
} from "./diary-record";
import {
	type WorkDiaryAnalysisSnapshot,
	type WorkDiaryRecord,
	workDiaryLocationKey,
} from "./work-diary-analysis";

type Site = {
	id: string;
	organizationId: string;
	name: string;
	siteDiaryRecordsMap: unknown;
	organization?: { orgLanguage: string | null } | null;
};

const normalize = (value: string) =>
	value.trim().replace(/\s+/gu, " ").toLocaleLowerCase("lv");

export async function readSbStommeWorkDiaryAnalysis(
	db: Prisma.TransactionClient,
	site: Site,
	canManageTeam: boolean,
	trace: { measure<T>(phase: string, task: () => T | Promise<T>): Promise<T> },
): Promise<WorkDiaryAnalysisSnapshot> {
	const lv =
		!site.organization?.orgLanguage || site.organization.orgLanguage === "lv";
	const data = await loadDefaultConstructionForma2Data(site.id, {
		db,
		authorized: {
			siteName: site.name,
			siteDiaryRecordsMap: site.siteDiaryRecordsMap,
			sbStommeOrganizationId: site.organizationId,
		},
		sourceScope: "sb-stomme-diary-work",
		trace,
	});
	const positions = data.state.document?.positions ?? [];
	const positionsById = new Map(
		positions.map((position) => [position.id, position]),
	);
	const positionOrder = new Map(
		positions.map((position, index) => [position.id, index]),
	);
	const recordsById = new Map(
		data.sbStommeDiaryRecords.map((record) => [record.id, record]),
	);
	const view = buildForma2AnalyticsView({
		positions,
		sources: data.sources.filter(
			(source) => source.type === "work" && recordsById.has(source.id),
		),
		allocations: data.state.allocations,
		includeSuggestions: false,
	});
	const records = view.mappingRows.flatMap((source): WorkDiaryRecord[] => {
		const row = recordsById.get(source.id);
		if (!row) return [];
		const position = source.assignedPositionId
			? positionsById.get(source.assignedPositionId)
			: undefined;
		const costRoot = position?.parentId
			? positionsById.get(position.parentId)
			: position;
		const costPositionId = costRoot && !costRoot.parentId ? costRoot.id : null;
		const costOrder: WorkDiaryRecord["costOrder"] =
			costPositionId && position
				? [
						positionOrder.get(costPositionId) ?? 0,
						position.parentId ? (positionOrder.get(position.id) ?? 0) : -1,
					]
				: null;
		const quantity = getForma2ReportedQuantity(source);
		const submitted = isSubmittedDiaryWork(row);
		const status = !submitted
			? "historical"
			: isDiaryApprovalCurrent(row)
				? "approved"
				: "pending";
		const worker = diaryPerson(row, lv) ?? {
			key: "unknown",
			label: lv ? "Nav norādīts" : "Unspecified",
		};
		return [
			{
				id: source.id,
				number: row.diaryNumber,
				date: source.date?.slice(0, 10) ?? null,
				floor: {
					key: workDiaryLocationKey(source.secondaryLabel),
					label:
						source.secondaryLabel ||
						(lv ? "Nav norādīta vieta" : "Unspecified location"),
				},
				work: position
					? {
							key: `position:${position.id}`,
							label: [position.code, position.name].filter(Boolean).join(" · "),
						}
					: { key: `work:${normalize(source.label)}`, label: source.label },
				worker,
				recordedWork: source.label,
				status,
				revision: submitted && canManageTeam ? diaryEntryRevision(row) : null,
				hours: source.hours,
				quantity,
				...(data.sbStommeQuantityShares?.has(row.id) && row.Amounts !== null
					? { sharedReportedQuantity: row.Amounts }
					: {}),
				unit: normalizeForma2QuantityUnit(source.unit),
				forma2Quantity:
					position &&
					!getForma2QuantityExclusion(quantity, source.unit, position.unit)
						? quantity
						: null,
				forma2PositionId: source.assignedPositionId,
				costPositionId,
				costOrder,
				actualCost: source.actualCost,
			},
		];
	});
	return { records, hasForma2: Boolean(data.state.document), canManageTeam };
}
