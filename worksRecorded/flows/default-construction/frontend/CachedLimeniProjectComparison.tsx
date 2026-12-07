"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ProjectOpeningOverlay } from "@/components/providers/ProjectOpeningOverlay";
import { useRetainedViewActive } from "@/components/providers/RetainedView";
import { Button } from "@/components/ui/button";
import type { LimeniProjectComparisonData } from "../lib/limeni-project-comparison";
import { PersistentProjectCache } from "../visual/project-persistent-cache";
import { LimeniProjectComparisonPage } from "./LimeniProjectComparisonPage";

const cacheKey = "comparison:v1";
const refreshInterval = 60_000;

type Snapshot = {
	scope: string;
	etag: string;
	data: LimeniProjectComparisonData;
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
	const [data, setData] = useState<LimeniProjectComparisonData | null>(null);
	const [refreshing, setRefreshing] = useState(false);
	const [failure, setFailure] = useState<"denied" | "network" | null>(null);

	const refresh = useCallback(
		async (force = false) => {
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
			setFailure(null);
			const publish = (next: Snapshot | null) => {
				current.current = next;
				setData(next?.data ?? null);
				return storage.write(cacheKey, next, 7).catch(() => {});
			};
			try {
				hydration.current ??= storage
					.read<Snapshot>(cacheKey)
					.then((cached) => {
						if (
							!controller.signal.aborted &&
							cached?.scope === scope &&
							cached.etag &&
							Array.isArray(cached.data?.projects)
						) {
							current.current = cached;
							setData(cached.data);
						}
					})
					.catch(() => {});
				await hydration.current;
				if (controller.signal.aborted) return;
				const response = await fetch("/api/limeni/project-comparison", {
					cache: "no-store",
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
				if (response.status === 304 && current.current) return;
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
				await publish({ ...next, etag });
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

	useEffect(
		() => () => {
			pending.current?.abort();
			pending.current = null;
			hydration.current = null;
			lastCheck.current = null;
		},
		[],
	);

	useEffect(() => {
		if (!active) return;
		const check = () => {
			if (document.visibilityState !== "hidden") void refresh();
		};
		check();
		window.addEventListener("focus", check);
		window.addEventListener("online", check);
		document.addEventListener("visibilitychange", check);
		const timer = window.setInterval(check, refreshInterval);
		return () => {
			window.clearInterval(timer);
			window.removeEventListener("focus", check);
			window.removeEventListener("online", check);
			document.removeEventListener("visibilitychange", check);
		};
	}, [active, refresh]);

	if (data)
		return (
			<>
				{failure === "network" && (
					<output className="text-sm text-muted-foreground">
						Fona atjaunošana neizdevās. Redzami pēdējie saglabātie dati.
					</output>
				)}
				<LimeniProjectComparisonPage
					data={data}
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
