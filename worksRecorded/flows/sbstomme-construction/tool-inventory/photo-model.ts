import { serialKey } from "./model";

export const photoBatchLimit = 10;
export const photoChunkSize = 3;
export const photoSerialLength = 80;
export const photoReviewSlots = Array.from({ length: 10 }, (_, i) => i + 1);

export function normalizePhotoSerial(serial: string) {
	return serial.replace(/[\s\u0085\u200B\u2060]/gu, "");
}

export function photoSerialKey(serial: string | null) {
	return serialKey(normalizePhotoSerial(serial ?? ""));
}

export function normalizePhotoSerials(serials: string[]) {
	const unique = new Map<string, string>();
	for (const raw of serials) {
		const serial = normalizePhotoSerial(raw);
		if (!serial || serial.length > photoSerialLength) continue;
		const key = serialKey(serial);
		if (key && !unique.has(key)) unique.set(key, serial);
	}
	return [...unique.values()];
}
