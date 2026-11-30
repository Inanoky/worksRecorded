import type {
	BisDiaryLink,
	GalleryAttachmentOption,
} from "@/lib/bis/diary-send-options";
import { getData, saveLocal } from "./store";

const route = "/api/demo/bis";
const isFixturePhoto = (path: string) =>
	/^\/demo\/[\w-]+\.(webp|jpg)$/.test(path);
type DiaryLink = { id: string; BISId: string };

export async function demoBisAvailable(signal: AbortSignal) {
	const response = await globalThis.fetch(route, { signal, cache: "no-store" });
	return response.ok && (await response.json()).enabled === true;
}

export function demoBisPhotos(): GalleryAttachmentOption[] {
	return getData()
		.photos.filter((photo) => isFixturePhoto(photo.fileUrl ?? ""))
		.map((photo) => ({
			id: photo.id,
			url: photo.fileUrl,
			date: photo.Date,
			comment: photo.Comment,
		}));
}

export function loadDemoBisOptions(query: string, signal?: AbortSignal | null) {
	return globalThis.fetch(`${route}${query}`, { signal, cache: "no-store" });
}

export async function demoBisRequest(body: object) {
	const response = await globalThis.fetch(route, {
		method: "POST",
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify(body),
	});
	const result = await response.json();
	if (!response.ok)
		throw new Error(result.error ?? "Testa BIS pieprasījums neizdevās.");
	return result;
}

function linkedRecords(): DiaryLink[] {
	return getData().snapshot.diary.rows.flatMap(
		(row: Record<string, unknown>) =>
			typeof row.id === "string" &&
			typeof row.BISId === "string" &&
			row.demoBisLinked === true
				? [{ id: row.id, BISId: row.BISId }]
				: [],
	);
}

export function demoBisRecordLink(id: string) {
	const link = linkedRecords().find((row) => row.id === id);
	if (!link) throw new Error("Ieraksts nav piesaistīts Test House žurnālam.");
	return link;
}

export async function syncDemoBisRecords(links = linkedRecords()) {
	const records: BisDiaryLink[] = [];
	for (let start = 0; start < links.length; start += 20) {
		const batch = await demoBisRequest({
			operation: "sync",
			links: links.slice(start, start + 20),
		});
		records.push(...batch.records);
	}
	if (records.length) {
		const updates = new Map(records.map((row) => [row.id, row]));
		const previous = new Map(links.map((row) => [row.id, row.BISId]));
		saveLocal((draft) => {
			for (const row of draft.snapshot.diary.rows) {
				const updated = updates.get(row.id);
				if (
					updated &&
					row.BISId === previous.get(row.id) &&
					row.demoBisLinked === true
				) {
					Object.assign(row, updated, {
						demoBisLinked: Boolean(updated.BISId),
					});
				}
			}
		});
	}
	return records;
}
