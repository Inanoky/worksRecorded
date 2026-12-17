"use client";

import { ProjectOpeningOverlay } from "@/components/providers/ProjectOpeningOverlay";
import { useRetainedDiaryReady } from "@/flows/default-construction/frontend/RetainedLimeniDiary";
import { SbStommeRouteLoading } from "@/flows/sbstomme-construction/SbStommeLoading";

export default function ProjectLoading() {
	const ready = useRetainedDiaryReady();
	if (ready) return null;
	return (
		<SbStommeRouteLoading>
			<ProjectOpeningOverlay label="Ielādē projektu…" />
		</SbStommeRouteLoading>
	);
}
