"use client";

import { useRouter } from "next/navigation";
import { createContext, type MouseEvent, useCallback, useContext } from "react";

export const SettingsRefreshContext = createContext<(() => void) | null>(null);

export function useRefreshSettings() {
	const refresh = useContext(SettingsRefreshContext);
	const { refresh: refreshRoute } = useRouter();
	return useCallback(
		(refreshLayout?: boolean | MouseEvent) => {
			if (refresh) refresh();
			if (!refresh || refreshLayout === true) refreshRoute();
		},
		[refresh, refreshRoute],
	);
}
