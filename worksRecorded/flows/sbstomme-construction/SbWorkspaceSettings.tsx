"use client";
import { ProjectSettingsView } from "@/app/dashboard/sites/[siteId]/settings/ProjectSettingsView";
import { SettingsRefreshContext } from "@/components/settings/SettingsRefreshContext";
import { useSbSection } from "./SbWorkspaceData";

export function SbWorkspaceSettings() {
	const { data, reload, failed } = useSbSection("settings");
	if (!data)
		return failed ? (
			<button type="button" onClick={reload}>
				Mēģināt vēlreiz
			</button>
		) : (
			<output>Ielādē projekta iestatījumus…</output>
		);
	return (
		<SettingsRefreshContext.Provider value={reload}>
			<ProjectSettingsView data={data} />
		</SettingsRefreshContext.Provider>
	);
}
