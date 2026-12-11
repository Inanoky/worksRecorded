export function formatDiaryRecordId(value: number | null | undefined) {
	return value == null ? "" : `WR-${String(value).padStart(6, "0")}`;
}

export function parseDiaryRecordId(value: string) {
	const match = /^WR-(\d+)$/i.exec(value.trim());
	if (!match) return null;
	const number = Number(match[1]);
	return Number.isInteger(number) && number > 0 && number <= 2_147_483_647
		? number
		: null;
}
