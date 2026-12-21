import "server-only";
import type { Prisma } from "@prisma/client";
import { mapCommonDiaryListRecord } from "@/lib/site-diary/list-record";
import { inspectionDiaryLabel } from "./inspection-copy";
import { inspectionProblemNames } from "./inspection-fields";

export const inspectionDiarySelect = {
	id: true,
	number: true,
	inspectionDate: true,
	createdAt: true,
	updatedAt: true,
	supplier: true,
	submittedById: true,
	submittedByKind: true,
	submittedBy: true,
	problems: true,
	description: true,
	photos: true,
	approvedAt: true,
} as const satisfies Prisma.SbStommeInspectionSelect;

type Inspection = Prisma.SbStommeInspectionGetPayload<{
	select: typeof inspectionDiarySelect;
}>;

export type SbStommeDiaryInspection = Omit<
	Inspection,
	"submittedById" | "submittedByKind"
> & { canReview: boolean };

export function mapInspectionDiaryRow(record: Inspection, canReview: boolean) {
	const { submittedById, submittedByKind, ...report } = record;
	const summary = [
		[record.supplier, inspectionProblemNames(record.problems)]
			.filter(Boolean)
			.join(" · "),
		record.description,
	]
		.filter(Boolean)
		.join("\n");
	return {
		...mapCommonDiaryListRecord({
			id: `inspection:${record.id}`,
			Date: record.inspectionDate,
			createdAt: record.createdAt,
			Works: inspectionDiaryLabel,
			Comments: summary,
			Photos: record.photos,
		}),
		Date: record.inspectionDate,
		createdAt: record.createdAt,
		createdBy: record.submittedBy,
		...(submittedById &&
		(submittedByKind === "worker" || submittedByKind === "user")
			? {
					sbStommePerson: {
						key: `${submittedByKind}:${submittedById}`,
						label: record.submittedBy,
					},
				}
			: {}),
		sbStommeInspection: {
			...report,
			canReview,
		} satisfies SbStommeDiaryInspection,
	};
}

export type SbStommeInspectionDiaryRow = ReturnType<
	typeof mapInspectionDiaryRow
>;
