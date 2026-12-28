"use client";

import {
	createContext,
	useCallback,
	useContext,
	useEffect,
	useSyncExternalStore,
} from "react";
import { useWorkspaceVisible } from "@/components/projects/WorkspaceActivity";
import type { SbClient } from "./workspace-client";
import type { Section, Sections } from "./workspace-sync";

export const SbClientContext = createContext<SbClient | null>(null);
export function useSbClient() {
	return useContext(SbClientContext);
}
const noop = () => () => {};
const empty = () => undefined;
const idle = () => false;
export function useSbEditing() {
	const client = useSbClient();
	return useSyncExternalStore(
		client?.subscribe ?? noop,
		client?.editing ?? idle,
		idle,
	);
}
export function useSbSection<K extends Section>(section: K, paused = false) {
	const client = useSbClient();
	const editing = useSbEditing();
	const active = useWorkspaceVisible() && !paused && !editing;
	const read = useCallback(() => client?.read(section), [client, section]);
	const entry = useSyncExternalStore(client?.subscribe ?? noop, read, empty);
	const stale = entry?.freshUntil === 0 && !entry?.pending && !entry.failed;
	useEffect(() => {
		if (!client || !active) return;
		const load = (force = false) => {
			if (document.visibilityState !== "hidden" && navigator.onLine)
				void client.load(section, "", force).catch(() => {});
		};
		const check = () => load(true);
		const visible = () => load();
		load();
		const timer = setInterval(check, 30000);
		window.addEventListener("online", check);
		window.addEventListener("focus", visible);
		window.addEventListener("pageshow", visible);
		document.addEventListener("visibilitychange", visible);
		return () => {
			clearInterval(timer);
			window.removeEventListener("online", check);
			window.removeEventListener("focus", visible);
			window.removeEventListener("pageshow", visible);
			document.removeEventListener("visibilitychange", visible);
		};
	}, [client, section, active]);
	useEffect(() => {
		if (
			stale &&
			active &&
			client &&
			navigator.onLine &&
			document.visibilityState !== "hidden"
		)
			void client.load(section).catch(() => {});
	}, [stale, active, client, section]);
	const reload = useCallback(
		() => client?.invalidate(section),
		[client, section],
	);
	return {
		managed: !!client,
		data: entry?.data as Sections[K] | undefined,
		failed: !!entry?.failed && entry.data === undefined,
		refreshing: !!entry?.pending,
		reload,
		patch: (update: (value: Sections[K]) => Sections[K]) =>
			client?.patch(section, update),
	};
}

export function useSbJournalRefresh(
	query: string,
	active: boolean,
	refresh: () => Promise<unknown>,
	restore: () => void,
) {
	const client = useSbClient();
	useEffect(() => {
		if (!client || !active) return;
		const check = (force = false) => {
			if (
				client.editing() ||
				!navigator.onLine ||
				document.visibilityState === "hidden"
			)
				return;
			const page = client.read("journal", query);
			if (!page.pending && (force || page.freshUntil <= Date.now()))
				void refresh().catch(() => {});
		};
		const visible = () => check();
		const reconnect = () => check(true);
		let editing = client.editing();
		const unsubscribe = client.subscribe(() => {
			const page = client.read("journal", query);
			const resume = editing && !client.editing();
			editing = client.editing();
			if (resume || (page.freshUntil === 0 && !page.failed && !page.pending))
				check();
		});
		restore();
		check();
		const timer = setInterval(reconnect, 30000);
		window.addEventListener("online", reconnect);
		window.addEventListener("focus", visible);
		window.addEventListener("pageshow", visible);
		document.addEventListener("visibilitychange", visible);
		return () => {
			unsubscribe();
			clearInterval(timer);
			window.removeEventListener("online", reconnect);
			window.removeEventListener("focus", visible);
			window.removeEventListener("pageshow", visible);
			document.removeEventListener("visibilitychange", visible);
		};
	}, [active, query, client, refresh, restore]);
}
