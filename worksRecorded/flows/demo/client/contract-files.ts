import { DEMO_PROJECT_NAME, DEMO_SITE_ID } from "../constants";
import { money, offerNumber, proposal, total } from "./offer";

export type ContractFile = {
	id: string;
	name: string;
	date: number;
	blob: Blob;
};

const storeName = "contracts";
const database = `worksrecorded:${DEMO_SITE_ID}:contracts`;

function examples(): ContractFile[] {
	return [
		{
			id: "contract",
			name: `Būvdarbu līgums ${offerNumber}.txt`,
			date: Date.parse("2026-11-02T09:00:00Z"),
			blob: new Blob(
				[
					[
						`Būvdarbu līgums ${offerNumber} · Paraugs`,
						DEMO_PROJECT_NAME,
						"02.11.2026.",
						`Pasūtītājs — ${proposal.customer}`,
						proposal.scope,
						`Līguma summa — ${money(total)}`,
						proposal.terms,
					].join("\n\n"),
				],
				{ type: "text/plain;charset=utf-8" },
			),
		},
		{
			id: "handover",
			name: "Būvlaukuma nodošanas akts.txt",
			date: Date.parse("2026-11-03T11:00:00Z"),
			blob: new Blob(
				[
					[
						"Būvlaukuma nodošanas akts · Paraugs",
						DEMO_PROJECT_NAME,
						"03.11.2026.",
						`Līgums ${offerNumber}`,
						"Darbu veicējam nodotas 1. un 2. stāva darba zonas un saskaņotas materiālu novietnes.",
					].join("\n\n"),
				],
				{ type: "text/plain;charset=utf-8" },
			),
		},
	];
}

function openDatabase() {
	return new Promise<IDBDatabase>((resolve, reject) => {
		const request = indexedDB.open(database, 1);
		request.onupgradeneeded = () => {
			const store = request.result.createObjectStore(storeName, {
				keyPath: "id",
			});
			for (const item of examples()) store.add(item);
		};
		request.onerror = () => reject(request.error);
		request.onsuccess = () => resolve(request.result);
	});
}

export async function contractFiles(
	change?: { add: File[] } | { remove: string },
) {
	const db = await openDatabase();
	try {
		return await new Promise<ContractFile[]>((resolve, reject) => {
			const transaction = db.transaction(
				storeName,
				change ? "readwrite" : "readonly",
			);
			const store = transaction.objectStore(storeName);
			transaction.onabort = () => reject(transaction.error);
			if (change && "add" in change) {
				for (const file of change.add) {
					store.add({
						id: crypto.randomUUID(),
						name: file.name,
						date: Date.now(),
						blob: file,
					});
				}
			} else if (change) {
				store.delete(change.remove);
			}
			const result = store.getAll();
			transaction.oncomplete = () =>
				resolve(
					(result.result as ContractFile[]).sort((a, b) => b.date - a.date),
				);
		});
	} finally {
		db.close();
	}
}
