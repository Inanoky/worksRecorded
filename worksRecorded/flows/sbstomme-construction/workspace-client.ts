import {
	sbScope,
	type WorkspaceDescriptor,
} from "@/components/projects/workspace-store";
import { projectDisk, type SavedSection } from "./workspace-disk";
import {
	applyJournalDelta,
	firstPage,
	type JournalPage,
	type Section,
	type Sections,
} from "./workspace-sync";

const freshFor = 30000;
type State = {
	data?: unknown;
	failed?: boolean;
	freshUntil: number;
	snapshot?: SavedSection;
	pending?: Promise<unknown>;
};
const empty: State = { freshUntil: 0 };
const keyOf = (section: Section, query = "") => section + query;
const persist = (section: Section, query: string) =>
	section !== "team" && (!query || query === firstPage);
export function createSbClient(
	descriptor: WorkspaceDescriptor,
	denied: () => void,
) {
	const { siteId } = descriptor;
	const scope = sbScope(descriptor);
	const disk = projectDisk(descriptor);
	const entries = new Map<string, State>();
	const listeners = new Set<() => void>();
	const notify = () => {
		for (const listener of listeners) listener();
	};
	const publish = (key: string, state: State) => {
		entries.set(key, state);
		notify();
	};
	let closed = false;
	let visited = false;
	let edits = 0;
	let attached = 0;
	let restoring: Promise<void> | undefined;
	const restore = () => {
		restoring ??= disk.restore().then((saved) => {
			if (!saved || closed) return;
			for (const [name, snapshot] of Object.entries(saved)) {
				const section = name as Section;
				const key = keyOf(
					section,
					section === "journal" || section === "media" ? firstPage : "",
				);
				if (
					snapshot &&
					!entries.has(key) &&
					(section !== "owner" || descriptor.sbStomme?.owner)
				)
					entries.set(key, { data: snapshot.value, snapshot, freshUntil: 0 });
			}
			notify();
		});
		return restoring;
	};
	const flush = (section: Section, query: string, snapshot?: SavedSection) => {
		if (!closed && visited && persist(section, query))
			void disk.save(section, snapshot);
	};
	const invalidate = (...sections: Section[]) => {
		for (const section of sections) {
			for (const [key, entry] of entries) {
				if (key === section || key.startsWith(`${section}{`)) {
					entries.set(key, {
						data: entry.data,
						snapshot: entry.snapshot,
						freshUntil: 0,
					});
				}
			}
			flush(section, "");
		}
		notify();
	};
	async function fetchSection(
		section: Section,
		query: string,
		previous?: SavedSection,
	) {
		const headers = new Headers();
		if (previous?.version) headers.set("If-None-Match", previous.version);
		const direct = section === "tools" || section === "forma2";
		if (direct) headers.set("X-SB-Scope", encodeURIComponent(scope));
		else headers.set("Content-Type", "application/json");
		const response = await fetch(
			`/api/sites/${encodeURIComponent(siteId)}/sbstomme/${direct ? section : "workspace"}`,
			{
				method: direct ? "GET" : "POST",
				cache: "no-store",
				headers,
				body: direct
					? undefined
					: JSON.stringify({
							scope,
							section,
							query: query ? JSON.parse(query) : undefined,
							known: previous?.revisions,
						}),
			},
		);
		if (response.status === 304 && previous) return previous;
		if (response.redirected || [401, 403, 404].includes(response.status)) {
			if (!closed) {
				closed = true;
				entries.clear();
				denied();
			}
			throw new Error("Nav piekļuves projektam.");
		}
		if (!response.ok) throw new Error("Neizdevās atjaunot projekta datus.");
		const result = await response.json();
		const version = response.headers.get("ETag") ?? "";
		if (section === "journal")
			return {
				version,
				revisions: result.revisions,
				value: applyJournalDelta(
					previous?.value as JournalPage | undefined,
					result.delta,
				),
			};
		return { version, value: result };
	}

	function load<K extends Section>(
		section: K,
		query = "",
		force = false,
	): Promise<Sections[K]> {
		const key = keyOf(section, query);
		const old = entries.get(key);
		if (closed || (section === "owner" && !descriptor.sbStomme?.owner))
			return Promise.reject(new Error("Nav piekļuves projektam."));
		if (old?.pending) return old.pending as Promise<Sections[K]>;
		if (!force && old && old.freshUntil > Date.now())
			return Promise.resolve(old.data as Sections[K]);
		const entry: State = { ...old, freshUntil: 0, failed: false };
		const request = fetchSection(section, query, old?.snapshot)
			.then((snapshot) => {
				if (closed || entries.get(key) !== entry)
					throw new DOMException("Superseded", "AbortError");
				publish(key, {
					snapshot,
					data: snapshot.value,
					freshUntil: Date.now() + freshFor,
				});
				if (snapshot !== old?.snapshot || !old?.freshUntil)
					flush(section, query, snapshot);
				return snapshot.value as Sections[K];
			})
			.catch((error) => {
				if (!closed && entries.get(key) === entry)
					publish(key, { ...old, failed: true, freshUntil: 0 });
				throw error;
			});
		entry.pending = request;
		if (query && query !== firstPage) {
			const older = [...entries.keys()].filter(
				(k) =>
					k !== key && k.startsWith(`${section}{`) && k !== section + firstPage,
			);
			if (older.length >= 5) entries.delete(older[0]);
		}
		publish(key, entry);
		return request;
	}
	return {
		descriptor,
		restore,
		load,
		invalidate,
		attach() {
			attached++;
			return () => {
				attached--;
				queueMicrotask(() => {
					if (attached === 0) {
						closed = true;
						entries.clear();
						listeners.clear();
					}
				});
			};
		},
		editing: () => edits > 0,
		beginEdit() {
			edits++;
			notify();
			return () => {
				edits--;
				notify();
			};
		},
		visit() {
			if (closed) return;
			const first = !visited;
			visited = true;
			void disk.visit();
			if (first)
				for (const [key, entry] of entries) {
					if (!entry.freshUntil) continue;
					if (entry.snapshot && !key.includes("{"))
						flush(key as Section, "", entry.snapshot);
					if (entry.snapshot && key === `journal${firstPage}`)
						flush("journal", firstPage, entry.snapshot);
				}
		},
		read<K extends Section>(section: K, query = "") {
			return (entries.get(keyOf(section, query)) ?? empty) as State & {
				data?: Sections[K];
			};
		},
		failed: () => [...entries.values()].some((entry) => entry.failed),
		subscribe(fn: () => void) {
			listeners.add(fn);
			return () => {
				listeners.delete(fn);
			};
		},
		patch<K extends Section>(
			section: K,
			update: (value: Sections[K]) => Sections[K],
		) {
			const current = entries.get(section);
			if (!current?.data || closed) return;
			const data = update(current.data as Sections[K]);
			publish(section, { data, freshUntil: Date.now() + freshFor });
			flush(section, "");
		},
	};
}
export type SbClient = ReturnType<typeof createSbClient>;
