"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ProjectOpeningOverlay } from "@/components/providers/ProjectOpeningOverlay";
import { useRetainedViewActive } from "@/components/providers/RetainedView";
import { Button } from "@/components/ui/button";
import { DIARY_RECORD_UPDATED } from "../lib/diary-record-updated-event";
import type { LimeniProjectComparisonData } from "../lib/limeni-project-comparison";
import { PersistentProjectCache } from "../visual/project-persistent-cache";
import { PROJECT_CHANGED } from "../visual/project-sync";
import { FORMA2_CHANGED } from "./forma2-client-refresh";
import { LimeniProjectComparisonPage } from "./LimeniProjectComparisonPage";

const cacheKey = "comparison:v1";
const refreshInterval = 60_000;
const changedEvents = [PROJECT_CHANGED, DIARY_RECORD_UPDATED, FORMA2_CHANGED];

type Snapshot = {
	scope: string;
	etag: string;
	data: LimeniProjectComparisonData;
	checkedAt?: number;
};

export function CachedLimeniProjectComparison({ scope }: { scope: string }) {
	const active = useRetainedViewActive();
	const storage = useMemo(
		() => new PersistentProjectCache(scope, "limeni-project-comparison"),
		[scope],
	);
	const current = useRef<Snapshot | null>(null);
	const hydration = useRef<Promise<void> | null>(null);
	const pending = useRef<AbortController | null>(null);
	const lastCheck = useRef<number | null>(null);
	const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
	const [refreshing, setRefreshing] = useState(false);
	const [failure, setFailure] = useState<"denied" | "network" | null>(null);

	useEffect(() => {
		let disposed = false;
		hydration.current = storage
			.read<Snapshot>(cacheKey)
			.then((cached) => {
				if (
					!disposed &&
					cached?.scope === scope &&
					cached.etag &&
					Array.isArray(cached.data?.projects)
				) {
					current.current = cached;
					setSnapshot(cached);
				}
			})
			.catch(() => {});
		return () => {
			disposed = true;
			pending.current?.abort();
			pending.current = null;
			hydration.current = null;
			lastCheck.current = null;
		};
	}, [storage, scope]);

	const refresh = useCallback(
		async (force = false, background = false) => {
			if (
				pending.current ||
				(!force &&
					lastCheck.current !== null &&
					Date.now() - lastCheck.current < refreshInterval)
			)
				return;
			const controller = new AbortController();
			pending.current = controller;
			lastCheck.current = Date.now();
			setRefreshing(true);
			const publish = (next: Snapshot | null) => {
				current.current = next;
				setSnapshot(next);
				return storage.write(cacheKey, next, 7).catch(() => {});
			};
			try {
				await hydration.current;
				if (controller.signal.aborted) return;
				const response = await fetch("/api/limeni/project-comparison", {
					cache: "no-store",
					priority: background ? "low" : "auto",
					signal: controller.signal,
					headers: current.current
						? { "If-None-Match": current.current.etag }
						: undefined,
				});
				if (controller.signal.aborted) return;
				if (response.status === 401 || response.status === 403) {
					setFailure("denied");
					await publish(null);
					return;
				}
				if (response.status === 304 && current.current) {
					setFailure(null);
					setSnapshot({ ...current.current, checkedAt: Date.now() });
					return;
				}
				if (!response.ok) throw new Error("Comparison refresh failed");
				const next = (await response.json()) as Omit<Snapshot, "etag">;
				if (controller.signal.aborted) return;
				if (next.scope !== scope) {
					setFailure("denied");
					await publish(null);
					return;
				}
				const etag = response.headers.get("ETag");
				if (!etag || !Array.isArray(next.data?.projects))
					throw new Error("Invalid comparison response");
				setFailure(null);
				await publish({ ...next, etag, checkedAt: Date.now() });
			} catch {
				if (!controller.signal.aborted) setFailure("network");
			} finally {
				if (pending.current === controller) {
					pending.current = null;
					setRefreshing(false);
				}
			}
		},
		[scope, storage],
	);

	// Give the journal and its project preloads a head start. Opening the graph
	// skips the delay and joins any in-flight request.
	useEffect(() => {
		if (active) {
			void refresh();
			return;
		}
		if (lastCheck.current !== null) return;
		const timer = setTimeout(() => {
			if (document.visibilityState !== "hidden") void refresh(false, true);
		}, 1500);
		return () => clearTimeout(timer);
	}, [active, refresh]);

	useEffect(() => {
		const check = () => {
			if (document.visibilityState !== "hidden") void refresh(true, true);
		};
		let changeTimer: ReturnType<typeof setTimeout> | undefined;
		const changed = () => {
			clearTimeout(changeTimer);
			changeTimer = setTimeout(() => {
				if (pending.current) changed();
				else check();
			}, 1500);
		};
		window.addEventListener("focus", check);
		window.addEventListener("online", check);
		document.addEventListener("visibilitychange", check);
		for (const event of changedEvents) window.addEventListener(event, changed);
		const timer = window.setInterval(check, refreshInterval);
		return () => {
			window.clearInterval(timer);
			clearTimeout(changeTimer);
			for (const event of changedEvents)
				window.removeEventListener(event, changed);
			window.removeEventListener("focus", check);
			window.removeEventListener("online", check);
			document.removeEventListener("visibilitychange", check);
		};
	}, [refresh]);

	if (snapshot)
		return (
			<>
				{failure === "network" && (
					<output className="text-sm text-muted-foreground">
						Fona atjaunošana neizdevās. Redzami pēdējie saglabātie dati.
					</output>
				)}
				<LimeniProjectComparisonPage
					data={snapshot.data}
					checkedAt={snapshot.checkedAt}
					refreshing={refreshing}
					onRefresh={() => void refresh(true)}
				/>
			</>
		);
	if (!active) return null;
	if (failure)
		return (
			<div className="space-y-3">
				<p role="alert">
					{failure === "denied"
						? "Projektu salīdzinājums šim lietotājam nav pieejams."
						: "Neizdevās ielādēt projektu salīdzinājumu."}
				</p>
				<Button variant="outline" onClick={() => void refresh(true)}>
					Mēģināt vēlreiz
				</Button>
			</div>
		);
	return (
		<ProjectOpeningOverlay label="Ielādē projektu salīdzinājumu…" primary />
	);
}
