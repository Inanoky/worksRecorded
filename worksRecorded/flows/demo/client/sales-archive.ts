import { DEMO_SITE_ID } from "../constants";
import { offerNumber, proposal } from "./offer";

export type SalesAttachment =
	| { name: string; blob: Blob }
	| { name: string; url: string };
export type SalesItem = {
	id: string;
	date: string;
	files: SalesAttachment[];
	message?: { subject: string; from: string; to: string; body: string };
};
const office = "Jānis Ozols";
export const correspondence: SalesItem[] = [
	{
		id: "acceptance",
		date: "2026-10-28",
		message: {
			subject: `Apstiprināts piedāvājums ${offerNumber}`,
			from: proposal.email,
			to: office,
			body: "Labdien! Apstiprinām precizēto piedāvājumu. Lūdzu, sagatavojiet līgumu par darbiem abos stāvos.",
		},
		files: [],
	},
	{
		id: "inquiry",
		date: "2026-10-09",
		message: {
			subject: "Cenu pieprasījums · Ozolu dzīvojamais nams",
			from: proposal.email,
			to: office,
			body: "Labdien! Lūdzu, līdz 16. oktobrim atsūtiet piedāvājumu grīdu izbūvei, iekšdarbiem un inženiertīklu izbūvei 1. un 2. stāvā. Pielikumā nosūtu abu stāvu plānus.",
		},
		files: [
			{ name: "AR-01 · 1. stāva plāns.pdf", url: "/demo/ozolu-ar-01.pdf" },
			{ name: "AR-02 · 2. stāva plāns.pdf", url: "/demo/ozolu-ar-02.pdf" },
		],
	},
];

type Change = { add: SalesItem[] } | { remove: string };
export function salesArchive(change?: Change) {
	return new Promise<SalesItem[]>((resolve, reject) => {
		const request = indexedDB.open(
			`worksrecorded:${DEMO_SITE_ID}:sales-archive`,
			1,
		);
		request.onupgradeneeded = () =>
			request.result.createObjectStore("items", { keyPath: "id" });
		request.onerror = () => reject(request.error);
		request.onsuccess = () => {
			const db = request.result;
			try {
				const tx = db.transaction("items", change ? "readwrite" : "readonly");
				const store = tx.objectStore("items");
				tx.onabort = () => reject(tx.error);
				if (change && "add" in change) {
					for (const item of change.add) store.add(item);
				} else if (change) store.delete(change.remove);
				const all = store.getAll();
				tx.oncomplete = () =>
					resolve(
						(all.result as SalesItem[])
							.reverse()
							.sort((a, b) => b.date.localeCompare(a.date)),
					);
			} catch (error) {
				reject(error);
			} finally {
				db.close();
			}
		};
	});
}

export function projectDay() {
	return new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Riga" }).format(
		new Date(),
	);
}

export function salesUploads(files: File[], mail: boolean) {
	if (!files.length || files.some((file) => !file.size))
		throw Error("Izvēlieties failus ar saturu.");
	return files.map((file): SalesItem => {
		if (mail && !/\.(msg|eml)$/i.test(file.name))
			throw Error("Izvēlieties EML vai MSG failus.");
		return {
			id: crypto.randomUUID(),
			date: projectDay(),
			files: [{ name: file.name, blob: file }],
			message: mail
				? { subject: file.name, from: "", to: "", body: "" }
				: undefined,
		};
	});
}
