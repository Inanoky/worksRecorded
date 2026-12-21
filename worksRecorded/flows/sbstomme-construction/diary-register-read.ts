import "server-only";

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

export function diaryDateOnlyRange(
	dateFrom?: string | Date | null,
	dateTo?: string | Date | null,
) {
	const from = calendarDate(dateFrom);
	const through = calendarDate(dateTo);
	if (through) through.setUTCDate(through.getUTCDate() + 1);
	return {
		...(from ? { gte: from } : {}),
		...(through ? { lt: through } : {}),
	};
}

type DiaryPageItem = { id: string; Date: Date | null; createdAt: Date | null };
export type DiaryPageSource<Row> = {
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
	sources: DiaryPageSource<Row>[],
	skip: number,
	pageSize: number,
): Promise<[Row[], number]> {
	const [counts, firstRows] = await Promise.all([
		Promise.all(sources.map((source) => source.count())),
		skip === 0
			? Promise.all(sources.map((source) => source.read(0, pageSize)))
			: null,
	]);
	const totalCount = counts.reduce((total, count) => total + count, 0);
	const offsets = counts.map((count) =>
		Math.max(0, skip - (totalCount - count)),
	);
	const windows =
		firstRows ??
		(await Promise.all(
			sources.map((source, index) => {
				const offset = offsets[index];
				const take = Math.min(counts[index] - offset, skip + pageSize - offset);
				return take > 0 ? source.read(offset, take) : [];
			}),
		));
	const offset = Math.max(
		0,
		skip - offsets.reduce((total, count) => total + count, 0),
	);
	const populated = windows.filter((rows) => rows.length);
	const merged =
		populated.length > 1
			? populated.flat().sort(compareDiaryPageItems)
			: (populated[0] ?? []);
	return [merged.slice(offset, offset + pageSize), totalCount];
}
