import "server-only";

import type { Prisma } from "@prisma/client";
import { formatInTimeZone, fromZonedTime } from "date-fns-tz";
import { mapCommonDiaryListRecord } from "@/lib/site-diary/list-record";
import { deviationDiaryLabel, deviationTimeZone } from "./deviation-copy";

export const deviationDiarySelect = {
	id: true,
	number: true,
	createdAt: true,
	description: true,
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

export type SbStommeDiaryDeviation = Omit<Deviation, "estimatedCost"> & {
	estimatedCost: number | null;
	canResolve: boolean;
};

export function deviationDiaryDate(createdAt: Date) {
	const day = formatInTimeZone(createdAt, deviationTimeZone, "yyyy-MM-dd");
	return new Date(`${day}T00:00:00.000Z`);
}

function calendarDate(value?: string | Date | null) {
	const day =
		value instanceof Date
			? Number.isNaN(value.getTime())
				? null
				: value.toISOString().slice(0, 10)
			: value?.slice(0, 10);
	if (!day || !/^\d{4}-\d{2}-\d{2}$/.test(day)) return null;
	const date = new Date(`${day}T00:00:00.000Z`);
	return Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== day
		? null
		: date;
}

export function deviationDiaryDateRange(
	dateFrom?: string | Date | null,
	dateTo?: string | Date | null,
) {
	const from = calendarDate(dateFrom);
	const through = calendarDate(dateTo);
	if (through) through.setUTCDate(through.getUTCDate() + 1);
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
	const { estimatedCost, ...report } = record;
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
		sbStommeDeviation: {
			...report,
			estimatedCost: estimatedCost === null ? null : estimatedCost.toNumber(),
			canResolve,
		} satisfies SbStommeDiaryDeviation,
	};
}

type DiaryPageItem = { id: string; Date: Date | null; createdAt: Date | null };
type DiaryPageSource<Row> = {
	count: () => Promise<number>;
	read: (skip: number, take: number) => Promise<Row[]>;
};

export function compareDiaryPageItems(a: DiaryPageItem, b: DiaryPageItem) {
	const time = (date: Date | null) => date?.getTime() ?? Infinity;
	return (
		time(b.Date) - time(a.Date) ||
		time(b.createdAt) - time(a.createdAt) ||
		b.id.localeCompare(a.id)
	);
}

export async function readCombinedDiaryPage<Row extends DiaryPageItem>(
	work: DiaryPageSource<Row>,
	deviations: DiaryPageSource<Row>,
	skip: number,
	pageSize: number,
): Promise<[Row[], number]> {
	const [workCount, deviationCount, firstWork, firstDeviations] =
		await Promise.all([
			work.count(),
			deviations.count(),
			skip === 0 ? work.read(0, pageSize) : null,
			skip === 0 ? deviations.read(0, pageSize) : null,
		]);
	const workSkip = Math.max(0, skip - deviationCount);
	const deviationSkip = Math.max(0, skip - workCount);
	const readWindow = (
		source: DiaryPageSource<Row>,
		count: number,
		offset: number,
	) => {
		const take = Math.min(count - offset, skip + pageSize - offset);
		return take > 0 ? source.read(offset, take) : Promise.resolve([]);
	};
	const [workRows, deviationRows] = await Promise.all([
		firstWork ?? readWindow(work, workCount, workSkip),
		firstDeviations ?? readWindow(deviations, deviationCount, deviationSkip),
	]);
	const merged =
		workRows.length && deviationRows.length
			? [...workRows, ...deviationRows].sort(compareDiaryPageItems)
			: [...workRows, ...deviationRows];
	const offset = skip - workSkip - deviationSkip;
	return [
		merged.slice(Math.max(0, offset), Math.max(0, offset) + pageSize),
		workCount + deviationCount,
	];
}
