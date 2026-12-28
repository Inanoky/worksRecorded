import {
	RECENT_PROJECT_LIMIT,
	sbScope,
	type WorkspaceDescriptor,
} from "@/components/projects/workspace-store";
import type { Section } from "./workspace-sync";

export type SavedSection = {
	value: unknown;
	version: string;
	revisions?: Record<string, string>;
};
type SavedProject = {
	scope: string;
	sections: Partial<Record<Section, SavedSection>>;
};
const storeName = "projects";
export const identityKey = (userId: string, organizationId: string | null) =>
	JSON.stringify([userId, organizationId]);
const projectKey = (identity: string, siteId: string) => [identity, siteId];
const recentKey = (identity: string) => [identity, ""];

function transact<T>(
	operation: (store: IDBObjectStore, result: (value: T) => void) => void,
) {
	return new Promise<T | undefined>((resolve) => {
		if (typeof indexedDB === "undefined") return resolve(undefined);
		const open = indexedDB.open("wr-sbstomme-v1", 1);
		open.onupgradeneeded = () => open.result.createObjectStore(storeName);
		open.onerror = open.onblocked = () => resolve(undefined);
		open.onsuccess = () => {
			const db = open.result;
			const tx = db.transaction(storeName, "readwrite");
			let result: T | undefined;
			tx.oncomplete = () => resolve(result);
			tx.onabort = tx.onerror = () => resolve(undefined);
			db.close();
			operation(tx.objectStore(storeName), (value) => {
				result = value;
			});
		};
	}).catch(() => undefined);
}

export function recentSites(identity: string) {
	return transact<string[]>((store, done) => {
		const read = store.get(recentKey(identity));
		read.onsuccess = () => done(read.result ?? []);
	});
}
export function purgeSites(identity: string, siteId?: string) {
	return transact((store) => {
		const read = store.get(recentKey(identity));
		read.onsuccess = () => {
			const ids: string[] = read.result ?? [];
			if (siteId) {
				store.delete(projectKey(identity, siteId));
				store.put(
					ids.filter((id) => id !== siteId),
					recentKey(identity),
				);
			} else {
				for (const id of ids) store.delete(projectKey(identity, id));
				store.delete(recentKey(identity));
			}
		};
	});
}
export function projectDisk(d: WorkspaceDescriptor) {
	const identity = identityKey(d.userId, d.organizationId);
	const scope = sbScope(d);
	const key = projectKey(identity, d.siteId);
	return {
		restore: () =>
			transact<SavedProject["sections"]>((store, done) => {
				const read = store.get(key);
				read.onsuccess = () => {
					if (read.result?.scope === scope) done(read.result.sections);
					else if (read.result) store.delete(key);
				};
			}),
		visit: () =>
			transact((store) => {
				const read = store.get(recentKey(identity));
				read.onsuccess = () => {
					const ids: string[] = [
						d.siteId,
						...(read.result ?? []).filter((id: string) => id !== d.siteId),
					];
					for (const id of ids.slice(RECENT_PROJECT_LIMIT))
						store.delete(projectKey(identity, id));
					store.put(ids.slice(0, RECENT_PROJECT_LIMIT), recentKey(identity));
					const entry = store.get(key);
					entry.onsuccess = () => {
						if (entry.result?.scope !== scope)
							store.put({ scope, sections: {} }, key);
					};
				};
			}),
		save: (section: Section, snapshot?: SavedSection) =>
			transact((store) => {
				const read = store.get(key);
				read.onsuccess = () => {
					const project: SavedProject = read.result;
					if (project?.scope !== scope) return;
					if (snapshot) project.sections[section] = snapshot;
					else delete project.sections[section];
					store.put(project, key);
				};
			}),
	};
}
