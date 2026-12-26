import { DEMO_PROJECT_NAME, DEMO_SITE_ID } from "../constants";
import { money, offerNumber, proposal, total } from "./offer";

export type ContractAsset = { name: string; date: number; blob: Blob };
export type ContractVersion = ContractAsset & {
	signed?: ContractAsset[];
	restoredFrom?: number;
};
export type ContractFile = ContractVersion & {
	id: string;
	history?: ContractVersion[];
};
export type VersionChange = { id: string; version: number } & (
	| { next: File }
	| { restore: number }
	| { signed: File }
);
export function revisions({ id, history, ...current }: ContractFile) {
	return [...(history ?? []), current];
}

function updateDocument(
	doc: ContractFile,
	change: VersionChange,
): ContractFile {
	const all = revisions(doc);
	const source = all[change.version - 1];
	if (!source) throw Error("Versija nav atrasta.");
	if ("signed" in change) {
		if (
			!/\.(edoc|asice|sce|pdf)$/i.test(change.signed.name) ||
			!change.signed.size
		)
			throw Error("Pievienojiet EDOC, ASiC-E vai PDF failu.");
		source.signed = [
			...(source.signed ?? []),
			{ name: change.signed.name, blob: change.signed, date: Date.now() },
		];
		return { id: doc.id, ...all[all.length - 1], history: all.slice(0, -1) };
	}
	if (change.version !== all.length)
		throw Error("Dokuments ir mainījies. Atveriet to vēlreiz.");
	const restored = "restore" in change ? all[change.restore - 1] : null;
	const file = "next" in change ? change.next : restored?.blob;
	if (!file?.size) throw Error("Failu nevar nolasīt.");
	return {
		id: doc.id,
		history: all,
		date: Date.now(),
		blob: file,
		name: "next" in change ? change.next.name : (restored?.name ?? doc.name),
		restoredFrom: "restore" in change ? change.restore : undefined,
	};
}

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
						`Būvdarbu līgums ${offerNumber}`,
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
						"Būvlaukuma nodošanas akts",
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
		const request = indexedDB.open(database, 2);
		request.onupgradeneeded = (event) => {
			if (event.oldVersion === 1) {
				const documents = request.transaction?.objectStore(storeName);
				if (!documents) return;
				for (const original of examples()) {
					const lookup = documents.get(original.id);
					lookup.onsuccess = () => {
						const doc: ContractFile | undefined = lookup.result;
						if (
							doc?.date === original.date &&
							doc.name === original.name &&
							!doc.history?.length &&
							!doc.signed?.length
						)
							documents.put(original);
					};
				}
				return;
			}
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
	change?: { add: File[] } | { remove: string } | VersionChange,
) {
	const db = await openDatabase();
	try {
		return await new Promise<ContractFile[]>((resolve, reject) => {
			const tx = db.transaction(storeName, change ? "readwrite" : "readonly");
			const store = tx.objectStore(storeName);
			let reason: unknown;
			tx.onabort = () => reject(reason ?? tx.error);
			const list = () => {
				const result = store.getAll();
				tx.oncomplete = () =>
					resolve(
						(result.result as ContractFile[]).sort((a, b) => b.date - a.date),
					);
			};
			if (change && "id" in change) {
				const lookup = store.get(change.id);
				lookup.onsuccess = () => {
					try {
						if (!lookup.result) throw Error("Dokuments nav atrasts.");
						store.put(updateDocument(lookup.result, change));
						list();
					} catch (e) {
						reason = e;
						tx.abort();
					}
				};
				return;
			}
			if (change && "add" in change) {
				for (const file of change.add)
					store.add({
						id: crypto.randomUUID(),
						name: file.name,
						date: Date.now(),
						blob: file,
					});
			} else if (change) store.delete(change.remove);
			list();
		});
	} finally {
		db.close();
	}
}
