import { DEMO_SITE_ID } from "../constants";

export type DrawingVersion = {
	name: string;
	date: string;
	description?: string;
} & ({ url: string } | { blob: Blob });

export const windowRevisions = [
	{
		name: "AR-05 · Logu specifikācija V1.pdf",
		url: "/demo/ozolu-ar-05-v1.pdf",
		date: "2026-10-09",
		description: "Sākotnējā specifikācija cenu pieprasījumam.",
	},
	{
		name: "AR-05 · Logu specifikācija V2.pdf",
		url: "/demo/ozolu-ar-05-v2.pdf",
		date: "2026-10-23",
		description:
			"L-02 eņģes pārceltas pa labi. Ārējo palodžu dziļums palielināts no 150 līdz 200 mm.",
	},
];

type Change = { expected: number; revision: DrawingVersion };

export async function drawingVersions(id: string, change?: Change) {
	if (change && "blob" in change.revision) {
		const { name, blob } = change.revision;
		if (!/\.pdf$/i.test(name) || (await blob.slice(0, 5).text()) !== "%PDF-")
			throw Error("Izvēlieties derīgu PDF rasējumu.");
	}
	return new Promise<DrawingVersion[]>((resolve, reject) => {
		const request = indexedDB.open(
			`worksrecorded:${DEMO_SITE_ID}:drawing-versions`,
			1,
		);
		request.onupgradeneeded = () => request.result.createObjectStore("sheets");
		request.onerror = () => reject(request.error);
		request.onsuccess = () => {
			const db = request.result;
			const tx = db.transaction("sheets", change ? "readwrite" : "readonly");
			db.close();
			const store = tx.objectStore("sheets");
			const read = store.get(id);
			let saved: DrawingVersion[] = [];
			read.onsuccess = () => {
				saved = read.result ?? [];
				if (!change) return;
				if (saved.length !== change.expected) {
					reject(
						Error("Rasējums mainīts citā cilnē. Atveriet rasējumu vēlreiz."),
					);
					tx.abort();
					return;
				}
				saved.push(change.revision);
				store.put(saved, id);
			};
			tx.oncomplete = () => resolve(saved);
			tx.onabort = () => reject(tx.error);
		};
	});
}
