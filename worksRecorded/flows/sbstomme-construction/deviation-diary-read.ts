import "server-only";

import type { Prisma } from "@prisma/client";
import { formatInTimeZone, fromZonedTime } from "date-fns-tz";
import { mapCommonDiaryListRecord } from "@/lib/site-diary/list-record";
import { deviationDiaryLabel, deviationTimeZone } from "./deviation-copy";
import { deviationReporterLabel } from "./diary-person";
import { diaryDateOnlyRange } from "./diary-register-read";

export const deviationDiarySelect = {
	id: true,
	number: true,
	createdAt: true,
	description: true,
	forma2NonconformityId: true,
	forma2NonconformityDescription: true,
	workerId: true,
	reportedBy: true,
	projectAddress: true,
	estimatedCost: true,
	currency: true,
	resolvedAt: true,
	proposedFix: true,
	photos: true,
} as const satisfies Prisma.SbStommeDeviationSelect;

type Deviation = Prisma.SbStommeDeviationGetPayload<{
	select: typeof deviationDiarySelect;
}>;

export type SbStommeDiaryDeviation = Omit<
	Deviation,
	| "estimatedCost"
	| "forma2NonconformityId"
	| "forma2NonconformityDescription"
	| "workerId"
> & {
	estimatedCost: number | null;
	forma2NonconformityId?: string | null;
	forma2NonconformityDescription?: string | null;
	canResolve: boolean;
};

export function deviationDiaryDate(createdAt: Date) {
	const day = formatInTimeZone(createdAt, deviationTimeZone, "yyyy-MM-dd");
	return new Date(`${day}T00:00:00.000Z`);
}

export function deviationDiaryDateRange(
	dateFrom?: string | Date | null,
	dateTo?: string | Date | null,
) {
	const { gte: from, lt: through } = diaryDateOnlyRange(dateFrom, dateTo);
	const startOfDay = (date: Date) =>
		fromZonedTime(
			`${date.toISOString().slice(0, 10)}T00:00:00`,
			deviationTimeZone,
		);
	return {
		...(from ? { gte: startOfDay(from) } : {}),
		...(through ? { lt: startOfDay(through) } : {}),
	};
}

export function mapDeviationDiaryRow(record: Deviation, canResolve: boolean) {
	const { estimatedCost, workerId, ...report } = record;
	return {
		...mapCommonDiaryListRecord({
			id: `deviation:${record.id}`,
			Date: deviationDiaryDate(record.createdAt),
			createdAt: record.createdAt,
			Works: deviationDiaryLabel,
			Comments: record.description,
			Photos: record.photos,
		}),
		createdBy: record.reportedBy,
		...(workerId
			? {
					sbStommePerson: deviationReporterLabel(workerId, record.reportedBy),
				}
			: {}),
		sbStommeDeviation: {
			...report,
			estimatedCost: estimatedCost === null ? null : estimatedCost.toNumber(),
			canResolve,
		} satisfies SbStommeDiaryDeviation,
	};
}
