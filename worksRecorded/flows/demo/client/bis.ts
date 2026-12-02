import type {
	BisDiaryLink,
	GalleryAttachmentOption,
} from "@/lib/bis/diary-send-options";
import {
	DEMO_BIS_PRODUCTION_ORIGIN,
	DEMO_BIS_TEST_ORIGIN,
	type DemoCopiedWork,
	isProductionDemoBisScope,
} from "../bis-settings";
import { readDemoBisLink } from "./bis-links";
import { getData, saveLocal } from "./store";

const route = "/api/demo/bis";
const isFixturePhoto = (path: string) =>
	/^\/demo\/[\w-]+\.(webp|jpg)$/.test(path);
type DiaryLink = { id: string; BISId: string };
let activeScope: string | null = null;

export type DemoBisStatus = {
	scope: string;
	destination?: string;
	copiedWorks?: DemoCopiedWork[];
};

export async function demoBisAvailable(signal: AbortSignal) {
	const response = await globalThis.fetch(route, { signal, cache: "no-store" });
	const status = response.ok ? await response.json() : null;
	const scope =
		status?.enabled === true && typeof status.scope === "string"
			? status.scope
			: null;
	if (!signal.aborted) activeScope = scope;
	return scope
		? {
				scope,
				destination:
					typeof status.destination === "string"
						? status.destination
						: undefined,
				copiedWorks: Array.isArray(status.copiedWorks)
					? status.copiedWorks
					: undefined,
			}
		: null;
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
	return globalThis.fetch(`${route}${query}`, {
		signal,
		cache: "no-store",
		headers: activeScope ? { "x-ozolu-bis-scope": activeScope } : undefined,
	});
}

export async function demoBisRequest(
	body: object,
	scope = activeScope,
	path: "" | "/warehouse" = "",
) {
	if (!scope) throw new Error("BIS žurnāls nav pieslēgts.");
	const response = await globalThis.fetch(`${route}${path}`, {
		method: "POST",
		headers: { "Content-Type": "application/json", "x-ozolu-bis-scope": scope },
		body: JSON.stringify(body),
	});
	const result = await response.json();
	if (!response.ok)
		throw new Error(result.error ?? "BIS pieprasījums neizdevās.");
	return "operation" in body &&
		(body.operation === "send" || body.operation === "approve")
		? { ...result, scope }
		: result;
}

function linkedRecords(scope: string | null): DiaryLink[] {
	return getData().snapshot.diary.rows.flatMap(
		(row: Parameters<typeof readDemoBisLink>[0] & { id: string }) => {
			const link = readDemoBisLink(row, scope);
			return link?.BISId ? [{ id: row.id, BISId: link.BISId }] : [];
		},
	);
}

export function hasDemoBisLink(row: Parameters<typeof readDemoBisLink>[0]) {
	return Boolean(readDemoBisLink(row, activeScope)?.BISId);
}

export function demoBisRecordLink(id: string) {
	const link = linkedRecords(activeScope).find((row) => row.id === id);
	if (!link)
		throw new Error("Ieraksts nav piesaistīts izvēlētajam BIS žurnālam.");
	return link;
}

export function demoBisRecordUrl(id: string) {
	const { BISId } = demoBisRecordLink(id);
	const origin = isProductionDemoBisScope(activeScope)
		? DEMO_BIS_PRODUCTION_ORIGIN
		: DEMO_BIS_TEST_ORIGIN;
	return `${origin}/bisp/lv/portal/logbooks/performed_works/${encodeURIComponent(BISId)}/edit`;
}

export async function syncDemoBisRecords(links = linkedRecords(activeScope)) {
	const scope = activeScope;
	if (!scope || !links.length) return [];
	const records: BisDiaryLink[] = [];
	for (let start = 0; start < links.length; start += 20) {
		const batch = await demoBisRequest(
			{
				operation: "sync",
				links: links.slice(start, start + 20),
			},
			scope,
		);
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
					readDemoBisLink(row, scope)?.BISId === previous.get(row.id)
				) {
					row.demoBisLinks = {
						...row.demoBisLinks,
						[scope]: { BISId: updated.BISId, bisStatus: updated.bisStatus },
					};
				}
			}
		});
	}
	return records;
}
