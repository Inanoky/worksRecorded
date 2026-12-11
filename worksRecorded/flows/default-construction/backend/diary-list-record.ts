import type { Prisma } from "@prisma/client";
import type { FimaRecordActCoverage } from "@/lib/fima/acceptance-acts";
import { readFimaBisRecordLinks } from "@/lib/fima/bis-record-links";
import {
	type FimaCollaboration,
	readFimaCollaboration,
} from "@/lib/fima/diary-collaboration";
import type { FimaExampleSources } from "@/lib/fima/example-sources";
import {
	commonDiaryListSelect,
	mapCommonDiaryListRecord,
} from "@/lib/site-diary/list-record";
import {
	type ProdevBisReview,
	readProdevBisReview,
	readProdevBisReviewGroupId,
} from "@/lib/site-diary/prodev-bis-review";
import {
	type ProdevBisMaterialReceiptLink,
	type ProdevBisWorkLink,
	type ProdevMaterialDraftLink,
	readProdevBisMaterialReceiptLink,
	readProdevBisWorkLink,
	readProdevMaterialDeliveryDraft,
} from "@/lib/site-diary/prodev-bis-work-link";
import { readSectionMappingSource } from "../lib/section-mapping-source";
import type { DefaultConstructionCostRecord } from "../lib/site-diary-productivity-settings";

export const constructionDiaryListSelect = {
	...commonDiaryListSelect,
	diaryNumber: true,
	fimaNumber: true,
	evalMetadata: true,
} as const satisfies Prisma.sitediaryrecordsSelect;

export type ConstructionDiaryListRow = ReturnType<
	typeof mapCommonDiaryListRecord
> & {
	diaryNumber?: number;
	fimaNumber?: number | null;
	fimaExampleSources?: FimaExampleSources;
	fimaBisRecords?: ReturnType<typeof readFimaBisRecordLinks>;
	fimaActCoverage?: FimaRecordActCoverage;
	hasFimaBisReferences?: boolean;
	fimaCollaboration?: FimaCollaboration;
	prodevBisReview?: ProdevBisReview;
	prodevBisReviewGroupId?: string;
	prodevBisWorkLink?: ProdevBisWorkLink;
	prodevBisMaterialReceiptLink?: ProdevBisMaterialReceiptLink;
	prodevMaterialDeliveryDraft?: ProdevMaterialDraftLink;
	beginSalaryAllocation?: DefaultConstructionCostRecord["beginSalaryAllocation"];
	sectionMapping?: ReturnType<typeof readSectionMappingSource>;
};

export function mapConstructionDiaryListRecord(
	rec: Record<string, any>,
): ConstructionDiaryListRow {
	const cost = rec.evalMetadata?.beginSalaryAllocation;
	const fimaBisRecords = readFimaBisRecordLinks(rec.evalMetadata, rec.BISId);
	const prodevBisReview = readProdevBisReview(rec.evalMetadata);
	const prodevBisReviewGroupId = readProdevBisReviewGroupId(rec.evalMetadata);
	const prodevBisWorkLink = readProdevBisWorkLink(rec.evalMetadata);
	const prodevBisMaterialReceiptLink = readProdevBisMaterialReceiptLink(
		rec.evalMetadata,
	);
	const prodevMaterialDeliveryDraft = readProdevMaterialDeliveryDraft(
		rec.evalMetadata,
	);
	return {
		...mapCommonDiaryListRecord(rec),
		...(typeof rec.diaryNumber === "number"
			? { diaryNumber: rec.diaryNumber }
			: {}),
		...(prodevBisReview ? { prodevBisReview } : {}),
		...(prodevBisReviewGroupId ? { prodevBisReviewGroupId } : {}),
		...(prodevBisWorkLink ? { prodevBisWorkLink } : {}),
		...(prodevBisMaterialReceiptLink ? { prodevBisMaterialReceiptLink } : {}),
		...(prodevMaterialDeliveryDraft ? { prodevMaterialDeliveryDraft } : {}),
		sectionMapping: readSectionMappingSource(rec.evalMetadata),
		...(cost
			? {
					beginSalaryAllocation: {
						kind: cost.kind,
						currency: cost.currency,
						sourceReportId: cost.sourceReportId,
						planSha256: cost.planSha256,
						totalCents: cost.totalCents,
					},
				}
			: {}),
		fimaNumber: rec.fimaNumber ?? null,
		fimaBisRecords,
		hasFimaBisReferences: fimaBisRecords.length > 0,
		fimaCollaboration: rec.evalMetadata?.fimaCollaboration
			? readFimaCollaboration(rec.evalMetadata)
			: undefined,
	};
}
