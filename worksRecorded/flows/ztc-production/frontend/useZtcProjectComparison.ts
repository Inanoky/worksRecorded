"use client";

import { useEffect, useMemo, useSyncExternalStore } from "react";
import { useProjectCacheScope } from "@/components/providers/ProjectLoadingProgressProvider";
import { useRetainedViewActive } from "@/components/providers/RetainedView";
import { PersistentProjectCache } from "@/flows/default-construction/visual/project-persistent-cache";
import { syncZtcProjectComparison } from "@/flows/ztc-production/backend/actions";
import { ZtcComparisonResource } from "@/flows/ztc-production/lib/ztc-comparison-resource";
import {
	ZTC_PROJECT_COMPARISON_VERSION,
	type ZtcComparisonData,
} from "@/flows/ztc-production/lib/ztc-project-comparison";

const empty = {
	data: null,
	loading: true,
	refreshing: false,
	denied: false,
	error: null,
};
const emptySubscribe = () => () => {};
const emptySnapshot = () => empty;

export function useZtcProjectComparison() {
	const scope = useProjectCacheScope();
	const active = useRetainedViewActive();
	const resource = useMemo(() => {
		if (!scope) return null;
		const cache = new PersistentProjectCache(scope, "ztc-project-comparison");
		const key = `summary:v${ZTC_PROJECT_COMPARISON_VERSION}`;
		return new ZtcComparisonResource(
			scope,
			{
				read: () => cache.read<ZtcComparisonData | null>(key),
				write: (data) => cache.write(key, data),
			},
			(known) => syncZtcProjectComparison({ known }),
		);
	}, [scope]);
	const state = useSyncExternalStore(
		resource?.subscribe ?? emptySubscribe,
		resource?.getSnapshot ?? emptySnapshot,
		emptySnapshot,
	);
	useEffect(() => () => resource?.release(), [resource]);
	useEffect(() => {
		if (!resource || !active) return;
		const refresh = () => {
			if (document.visibilityState !== "hidden") void resource.refresh();
		};
		void resource.hydrate();
		refresh();
		window.addEventListener("focus", refresh);
		window.addEventListener("online", refresh);
		document.addEventListener("visibilitychange", refresh);
		const timer = window.setInterval(refresh, 60000);
		return () => {
			window.clearInterval(timer);
			window.removeEventListener("focus", refresh);
			window.removeEventListener("online", refresh);
			document.removeEventListener("visibilitychange", refresh);
		};
	}, [resource, active]);
	return { ...state, refresh: resource?.refresh };
}
