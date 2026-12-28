import { DEMO_SITE_ID } from "../constants";
import { windowRevisions } from "./drawing-versions";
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
			subject: `Apstiprināts logu piedāvājums ${offerNumber} un rasējums AR-05`,
			from: proposal.email,
			to: office,
			body: "Labdien! Apstiprinām piedāvājumu 20 logiem un pievienoto AR-05 otro versiju. L-02 logiem eņģes paredzētas labajā pusē, ārējo palodžu dziļums ir 200 mm. Lūdzu, ieplānojiet ražošanu un montāžu abos stāvos.",
		},
		files: [windowRevisions[1]],
	},
	{
		id: "inquiry",
		date: "2026-10-09",
		message: {
			subject: "Cenu pieprasījums · 20 PVC logi ar montāžu",
			from: proposal.email,
			to: office,
			body: "Labdien! Lūdzu, līdz 16. oktobrim sagatavojiet piedāvājumu 12 divvērtņu un 8 vienvērtnes PVC logiem ar trīskāršu stiklojumu. Iekļaujiet ailu uzmērīšanu, ražošanu, piegādi, montāžu, šuvju blīvēšanu un abu veidu palodzes. Pielikumā nosūtu sākotnējo logu specifikāciju.",
		},
		files: [windowRevisions[0]],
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
