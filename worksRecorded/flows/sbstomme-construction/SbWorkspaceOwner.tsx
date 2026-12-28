"use client";
import { SbStommeOwnerOverview } from "./SbStommeOwnerOverview";
import { useSbSection } from "./SbWorkspaceData";

export function SbWorkspaceOwner() {
	const { data, reload, failed } = useSbSection("owner");
	if (!data)
		return failed ? (
			<button type="button" onClick={reload}>
				Mēģināt vēlreiz
			</button>
		) : (
			<output>Ielādē kopsavilkumu…</output>
		);
	return <SbStommeOwnerOverview projects={data} />;
}
