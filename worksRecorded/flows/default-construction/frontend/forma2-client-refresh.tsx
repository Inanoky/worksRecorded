"use client";

import { useRouter } from "next/navigation";
import { createContext, useCallback, useContext } from "react";

export const Forma2RefreshContext = createContext<(() => void) | null>(null);
export const FORMA2_CHANGED = "works-recorded:forma2-changed";

export type Forma2ChangeDetail = {
	siteId: string;
	workCatalogChanged?: boolean;
};

export function useForma2Refresh(
	siteId: string,
	{
		refreshRoute = true,
		workCatalogChanged = false,
	}: { refreshRoute?: boolean; workCatalogChanged?: boolean } = {},
) {
	const refresh = useContext(Forma2RefreshContext);
	const router = useRouter();
	return useCallback(() => {
		window.dispatchEvent(
			new CustomEvent<Forma2ChangeDetail>(FORMA2_CHANGED, {
				detail: {
					siteId,
					workCatalogChanged,
				},
			}),
		);
		if (refreshRoute && !refresh) router.refresh();
	}, [refresh, refreshRoute, router, siteId, workCatalogChanged]);
}
