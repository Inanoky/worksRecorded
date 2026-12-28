"use client";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef } from "react";
import {
	projectIdFromHref,
	RECENT_PROJECT_LIMIT,
	sbScope,
	type WorkspaceDescriptor,
	type WorkspaceStore,
} from "@/components/projects/workspace-store";
import { FLOW_MODULE_KEYS } from "@/lib/flows/types";
import { identityKey, purgeSites, recentSites } from "./workspace-disk";

export function useSbPreparation(
	store: WorkspaceStore,
	userId: string,
	organizationId: string | null,
	ids?: readonly string[],
) {
	const identity = identityKey(userId, organizationId);
	const router = useRouter();
	const requests = useRef(new Map<string, Promise<void>>());
	const stopped = useRef(false);
	const deny = useCallback(
		(id: string) => {
			const d = store
				.getSnapshot()
				.find((entry) => entry.descriptor.siteId === id)?.descriptor;
			void purgeSites(
				identityKey(userId, d?.organizationId ?? organizationId),
				id,
			);
			requests.current.delete(id);
			store.remove(id);
			if (projectIdFromHref(window.location.pathname) === id)
				router.replace("/dashboard/sites");
		},
		[store, userId, organizationId, router],
	);
	const prepare = useCallback(
		(id: string, verify = false) => {
			const previous = store
				.getSnapshot()
				.find((entry) => entry.descriptor.siteId === id)?.descriptor;
			if (
				stopped.current ||
				(!ids?.includes(id) && !previous?.sbStomme) ||
				(!verify && previous)
			)
				return;
			if (requests.current.has(id)) return requests.current.get(id);
			const current = () =>
				!stopped.current && requests.current.get(id) === request;
			const request: Promise<void> = fetch(
				`/api/sites/${encodeURIComponent(id)}/workspace-access`,
				{ cache: "no-store" },
			)
				.then(async (response) => {
					if (!current()) return;
					if (response.redirected || [401, 403, 404].includes(response.status))
						return deny(id);
					if (!response.ok) throw new Error("Neizdevās pārbaudīt piekļuvi.");
					const d: WorkspaceDescriptor = await response.json();
					if (!current()) return;
					const live = store
						.getSnapshot()
						.find((entry) => entry.descriptor.siteId === id)?.descriptor;
					if (live !== previous) return;
					if (
						d.userId !== userId ||
						d.siteId !== id ||
						!d.sbStomme ||
						d.flowModuleKey !== FLOW_MODULE_KEYS.SBSTOMME_CONSTRUCTION ||
						(organizationId && organizationId !== d.organizationId)
					)
						return deny(id);
					if (previous && sbScope(previous) !== sbScope(d)) {
						void purgeSites(identityKey(userId, d.organizationId), id);
						if (
							!d.sbStomme.owner &&
							window.location.pathname === `/dashboard/sites/${id}/owner`
						)
							router.replace(`/dashboard/sites/${id}/dashboard`);
					}
					store.register(d);
				})
				.finally(() => {
					if (current()) requests.current.delete(id);
				});
			requests.current.set(id, request);
			return request;
		},
		[store, userId, organizationId, ids, router, deny],
	);
	useEffect(() => {
		stopped.current = false;
		const logout = (event: MouseEvent) => {
			const link =
				event.target instanceof Element ? event.target.closest("a") : null;
			if (link?.origin !== location.origin || !/\/logout\b/.test(link.pathname))
				return;
			stopped.current = true;
			requests.current.clear();
			void purgeSites(identity);
			for (const entry of store.getSnapshot())
				if (
					entry.descriptor.sbStomme &&
					entry.descriptor.organizationId !== organizationId
				)
					void purgeSites(identityKey(userId, entry.descriptor.organizationId));
		};
		document.addEventListener("click", logout, true);
		const pending = requests.current;
		return () => {
			document.removeEventListener("click", logout, true);
			stopped.current = true;
			pending.clear();
		};
	}, [store, identity, organizationId, userId]);
	useEffect(() => {
		if (!ids?.length || !organizationId) return;
		const timers: ReturnType<typeof setTimeout>[] = [];
		let disposed = false;
		void recentSites(identity).then((recent) => {
			if (disposed || !recent) return;
			recent.forEach((id, index) => {
				if (!ids.includes(id)) {
					void purgeSites(identity, id);
					return;
				}
				timers.push(
					setTimeout(
						() => {
							if (
								navigator.onLine &&
								document.visibilityState !== "hidden" &&
								projectIdFromHref(location.pathname) !== id &&
								store.getSnapshot().length < RECENT_PROJECT_LIMIT
							)
								void prepare(id)?.catch(() => {});
						},
						800 + index * 450,
					),
				);
			});
		});
		return () => {
			disposed = true;
			for (const timer of timers) clearTimeout(timer);
		};
	}, [ids, identity, organizationId, prepare, store]);
	return { prepare, deny };
}
