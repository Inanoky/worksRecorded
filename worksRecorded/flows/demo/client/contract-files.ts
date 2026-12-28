import { DEMO_PROJECT_NAME, DEMO_SITE_ID } from "../constants";
import { baseScope, money, offerNumber, proposal, total } from "./offer";

export type ContractAsset = { name: string; date: number; blob: Blob };
export type ContractVersion = ContractAsset & {
	signed?: ContractAsset[];
	restoredFrom?: number;
};
export type ContractFile = ContractVersion & {
	id: string;
	history?: ContractVersion[];
	folderId?: string;
};
export type VersionChange = { id: string; version: number } & (
	| { next: File }
	| { restore: number }
	| { signed: File }
);
export function revisions({ id, history, folderId, ...current }: ContractFile) {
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
		return {
			id: doc.id,
			folderId: doc.folderId,
			...all[all.length - 1],
			history: all.slice(0, -1),
		};
	}
	if (change.version !== all.length)
		throw Error("Dokuments ir mainījies. Atveriet to vēlreiz.");
	const restored = "restore" in change ? all[change.restore - 1] : null;
	const file = "next" in change ? change.next : restored?.blob;
	if (!file?.size) throw Error("Failu nevar nolasīt.");
	return {
		id: doc.id,
		folderId: doc.folderId,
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
						baseScope,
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
		const request = indexedDB.open(database, 3);
		request.onupgradeneeded = (event) => {
			if (event.oldVersion > 0) {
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
							documents.put({ ...original, folderId: doc.folderId });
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

export type Folder = {
	id: string;
	name: string;
	folderId?: string;
	date: number;
	kind: "folder";
};
export type LibraryEntry = ContractFile | Folder;
export type LibraryChange =
	| VersionChange
	| { remove: string }
	| { add: File[]; folderId?: string }
	| { attach: File; fileId: string; folderId?: string }
	| { createFolder: string; folderId?: string }
	| { move: string; folderId?: string };

function applyChange(
	store: IDBObjectStore,
	entries: LibraryEntry[],
	change: LibraryChange,
) {
	const file = (id: string) => {
		const doc = entries.find((item) => item.id === id);
		if (!doc || !("blob" in doc)) throw Error("Dokuments nav atrasts.");
		return doc;
	};
	if ("id" in change) return store.put(updateDocument(file(change.id), change));
	if ("remove" in change) {
		if (entries.some((entry) => entry.folderId === change.remove))
			throw Error("Vispirms iztukšojiet mapi.");
		return store.delete(change.remove);
	}
	const folderId = change.folderId;
	if (
		folderId &&
		!entries.some((item) => item.id === folderId && "kind" in item)
	)
		throw Error("Mape nav atrasta.");
	if ("move" in change) return store.put({ ...file(change.move), folderId });
	if ("createFolder" in change) {
		const name = change.createFolder.trim().normalize();
		if (
			!name ||
			name.length > 100 ||
			/[\\/]/.test(name) ||
			[".", ".."].includes(name)
		)
			throw Error("Norādiet derīgu mapes nosaukumu.");
		if (
			entries.some(
				(item) =>
					"kind" in item &&
					item.folderId === folderId &&
					item.name.localeCompare(name, "lv", { sensitivity: "accent" }) === 0,
			)
		)
			throw Error("Šāda mape jau pastāv.");
		return store.add({
			id: crypto.randomUUID(),
			date: Date.now(),
			kind: "folder",
			name,
			folderId,
		} satisfies Folder);
	}
	for (const file of "attach" in change ? [change.attach] : change.add)
		store.add({
			id: "attach" in change ? change.fileId : crypto.randomUUID(),
			name: file.name,
			date: Date.now(),
			blob: file,
			folderId,
		} satisfies ContractFile);
}

export async function documentLibrary(change?: LibraryChange) {
	const db = await openDatabase();
	try {
		return await new Promise<LibraryEntry[]>((resolve, reject) => {
			const tx = db.transaction(storeName, change ? "readwrite" : "readonly");
			const store = tx.objectStore(storeName);
			let reason: unknown;
			tx.onabort = () => reject(reason ?? tx.error);
			const before = store.getAll();
			let result = before;
			if (change)
				before.onsuccess = () => {
					try {
						applyChange(store, before.result, change);
						result = store.getAll();
					} catch (e) {
						reason = e;
						tx.abort();
					}
				};
			tx.oncomplete = () =>
				resolve(
					(result.result as LibraryEntry[]).sort((a, b) => {
						if ("kind" in a)
							return "kind" in b ? a.name.localeCompare(b.name, "lv") : -1;
						if ("kind" in b) return 1;
						return b.date - a.date;
					}),
				);
		});
	} finally {
		db.close();
	}
}

export async function contractFiles(change?: LibraryChange) {
	return (await documentLibrary(change)).filter(
		(entry): entry is ContractFile => "blob" in entry,
	);
}
