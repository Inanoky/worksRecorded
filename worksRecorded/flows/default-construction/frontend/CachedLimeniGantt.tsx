"use client";

import dynamic from "next/dynamic";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { ProjectOpeningOverlay } from "@/components/providers/ProjectOpeningOverlay";
import { useRetainedViewActive } from "@/components/providers/RetainedView";
import { DIARY_RECORD_UPDATED } from "../lib/diary-record-updated-event";
import {
	type GanttChange,
	type GanttData,
	reschedule,
} from "../planner/master";
import { saveVisualPlanProgress } from "../visual/actions";
import { previewVisualPlanProgress } from "../visual/planning-model";
import { PersistentProjectCache } from "../visual/project-persistent-cache";
import { PROJECT_CHANGED, projectChanged } from "../visual/project-sync";
import { invalidateVisualPlanningClientCache } from "../visual/visual-client-cache";

const MasterGantt = dynamic(
	() => import("./MasterGantt").then((m) => m.MasterGantt),
	{ loading: () => <ProjectOpeningOverlay label="Ielādē grafiku…" primary /> },
);
type Snapshot = { data: GanttData; scope: string; etag: string };
const endpoint = "/api/limeni/grafiks";
const key = "grafiks:v1";
export function CachedLimeniGantt({ scope }: { scope: string }) {
	const active = useRetainedViewActive();
	const cache = useMemo(
		() => new PersistentProjectCache(scope, "limeni-grafiks"),
		[scope],
	);
	const [data, setData] = useState<GanttData | null>(null);
	const [failed, setFailed] = useState(false);
	const [pending, setPending] = useState(false);
	const [busy, setBusy] = useState(false);
	const dirty = useRef(false);
	const snapshot = useRef<Snapshot | null>(null);
	const loading = useRef<AbortController | null>(null);
	const saving = useRef(false);
	const hydrated = useRef<Promise<void> | null>(null);
	const stale = useRef(true);
	const last = useRef(0);
	useEffect(() => {
		let dead = false;
		hydrated.current = cache
			.read<Snapshot>(key)
			.then((value) => {
				if (!dead && value?.scope === scope && value.data?.tasks) {
					snapshot.current = value;
					setData(value.data);
				}
			})
			.catch(() => {});
		return () => {
			dead = true;
			loading.current?.abort();
			loading.current = null;
		};
	}, [cache, scope]);

	const refresh = useCallback(async () => {
		if (saving.current || loading.current || dirty.current) {
			stale.current = true;
			return;
		}
		const ctrl = new AbortController();
		loading.current = ctrl;
		setPending(true);
		stale.current = false;
		try {
			await hydrated.current;
			if (ctrl.signal.aborted) return;
			const prev = snapshot.current;
			const response = await fetch(endpoint, {
				cache: "no-store",
				signal: ctrl.signal,
				headers: prev?.etag ? { "If-None-Match": prev.etag } : {},
			});
			if (ctrl.signal.aborted) return;
			if (response.status === 401 || response.status === 403) {
				snapshot.current = null;
				setData(null);
				setFailed(true);
				await cache.write(key, null);
				return;
			}
			if (response.status !== 304) {
				if (!response.ok) throw Error();
				const next: Snapshot = await response.json();
				if (ctrl.signal.aborted) return;
				if (next.scope !== scope) {
					snapshot.current = null;
					setData(null);
					await cache.write(key, null);
					throw Error();
				}
				next.etag = response.headers.get("etag") ?? "";
				snapshot.current = next;
				setData(next.data);
				void cache.write(key, next, 7).catch(() => {});
			}
			last.current = Date.now();
			setFailed(false);
		} catch {
			if (!ctrl.signal.aborted) setFailed(true);
		} finally {
			if (loading.current === ctrl) {
				loading.current = null;
				setPending(false);
			}
		}
	}, [cache, scope]);

	useEffect(() => {
		const check = () => {
			if (document.visibilityState !== "hidden") void refresh();
		};
		const changed = () => {
			stale.current = true;
			if (active && !saving.current) check();
		};
		const onShow = () => {
			if (active) check();
		};
		const timer = window.setTimeout(
			() => {
				if (stale.current || Date.now() - last.current > 30000) check();
			},
			active ? 0 : 2500,
		);
		const poll = window.setInterval(() => {
			if (active || stale.current) check();
		}, 60000);
		window.addEventListener("focus", onShow);
		window.addEventListener("online", onShow);
		document.addEventListener("visibilitychange", onShow);
		window.addEventListener(PROJECT_CHANGED, changed);
		window.addEventListener(DIARY_RECORD_UPDATED, changed);
		return () => {
			clearTimeout(timer);
			clearInterval(poll);
			window.removeEventListener("focus", onShow);
			window.removeEventListener("online", onShow);
			document.removeEventListener("visibilitychange", onShow);
			window.removeEventListener(PROJECT_CHANGED, changed);
			window.removeEventListener(DIARY_RECORD_UPDATED, changed);
		};
	}, [active, refresh]);
	function editState(value: boolean) {
		if (value && loading.current) {
			loading.current.abort();
			loading.current = null;
			setPending(false);
			stale.current = true;
		}
		dirty.current = value;
		if (!value && stale.current && !saving.current)
			queueMicrotask(() => {
				if (!dirty.current && !saving.current) void refresh();
			});
	}
	async function save(change: GanttChange) {
		if (!data || saving.current) return;
		const optimistic =
			change.kind === "schedule"
				? reschedule(data, change)
				: {
						...data,
						tasks: data.tasks.map((t) =>
							t.id === change.planId
								? {
										...t,
										progress: previewVisualPlanProgress(t, data.today, change),
									}
								: t,
						),
					};
		saving.current = true;
		setBusy(true);
		setData(optimistic);
		loading.current?.abort();
		loading.current = null;
		setPending(false);
		try {
			if (change.kind === "progress") {
				const result = await saveVisualPlanProgress(change);
				if (!result.ok) throw Error(result.error);
			} else {
				const result = await fetch(endpoint, {
					method: "POST",
					headers: { "Content-Type": "application/json" },
					body: JSON.stringify(change),
				});
				if (!result.ok)
					throw Error("Grafiku neizdevās saglabāt. Dati tiks atjaunoti.");
			}
			snapshot.current = { data: optimistic, scope, etag: "" };
			void cache.write(key, snapshot.current, 7).catch(() => {});
			invalidateVisualPlanningClientCache(change.siteId);
			projectChanged(change.siteId);
			toast.success("Grafiks saglabāts");
		} catch (error) {
			setData(data);
			toast.error(
				error instanceof Error ? error.message : "Neizdevās saglabāt grafiku.",
			);
		} finally {
			saving.current = false;
			setBusy(false);
			stale.current = true;
			void refresh();
		}
	}
	if (!data)
		return !active ? null : failed ? (
			<button type="button" onClick={() => void refresh()}>
				Neizdevās ielādēt grafiku. Mēģināt vēlreiz
			</button>
		) : (
			<ProjectOpeningOverlay primary label="Ielādē grafiku…" />
		);
	return (
		<>
			{failed && (
				<p role="alert">
					Neizdevās atjaunot grafiku. Redzami pēdējie saglabātie dati.
				</p>
			)}
			<MasterGantt
				data={data}
				scope={scope}
				active={active}
				onSave={save}
				onEditing={editState}
				onRefresh={() => void refresh()}
				refreshing={pending}
				busy={busy}
			/>
		</>
	);
}
