"use client";

import { usePathname, useRouter } from "next/navigation";
import { useContext, useEffect, useRef } from "react";
import { WorkspaceNavigationContext } from "./WorkspaceNavigation";

export function WorkspaceCatalogRefresh({
	scope,
	revision,
}: {
	scope: string;
	revision: string;
}) {
	const store = useContext(WorkspaceNavigationContext)?.store;
	const pathname = usePathname();
	const router = useRouter();
	const current = useRef(revision);
	const checkCatalog = useRef<(() => void) | null>(null);
	useEffect(() => {
		current.current = revision;
	}, [revision]);
	useEffect(() => {
		if (!store) return;
		const controller = new AbortController();
		let pending = false;
		const refresh = async () => {
			if (
				pending ||
				document.visibilityState === "hidden" ||
				navigator.onLine === false
			)
				return;
			pending = true;
			const requestedRevision = current.current;
			const href = window.location.href;
			try {
				const response = await fetch("/api/workspace-navigation", {
					cache: "no-store",
					signal: controller.signal,
					headers: { "If-None-Match": `"${scope}:${requestedRevision}"` },
				});
				if (controller.signal.aborted || response.status === 304) return;
				if (response.status === 401 || response.status === 403) {
					store.clear();
					router.refresh();
					return;
				}
				if (!response.ok) return;
				const next = await response.json();
				if (
					controller.signal.aborted ||
					typeof next?.scope !== "string" ||
					typeof next.revision !== "string"
				)
					return;
				if (next.scope !== scope) {
					store.clear();
					router.refresh();
					return;
				}
				if (
					window.location.pathname === "/dashboard" &&
					window.location.href === href &&
					current.current === requestedRevision &&
					next.revision !== requestedRevision
				)
					router.refresh();
			} catch {
			} finally {
				pending = false;
			}
		};
		const check = () => {
			if (window.location.pathname === "/dashboard") void refresh();
		};
		checkCatalog.current = check;
		check();
		const interval = setInterval(check, 15000);
		const wake = () => void refresh();
		window.addEventListener("focus", wake);
		window.addEventListener("online", wake);
		document.addEventListener("visibilitychange", wake);
		return () => {
			checkCatalog.current = null;
			controller.abort();
			clearInterval(interval);
			window.removeEventListener("focus", wake);
			window.removeEventListener("online", wake);
			document.removeEventListener("visibilitychange", wake);
		};
	}, [scope, store, router]);
	useEffect(() => {
		if (pathname === "/dashboard") checkCatalog.current?.();
	}, [pathname]);
	return null;
}
