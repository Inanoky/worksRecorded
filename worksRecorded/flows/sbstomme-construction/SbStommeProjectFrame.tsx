"use client";

import {
	ProjectSidebarFrame,
	type ProjectSidebarOptions,
	type ProjectSidebarProps,
} from "@/components/dashboard/ProjectSidebarFrame";
import { SbStommeNavigationScope } from "./SbStommeNavigationScope";

export type SbStommeFrameOptions = ProjectSidebarOptions;

export function SbStommeProjectFrame(props: ProjectSidebarProps) {
	return (
		<SbStommeNavigationScope.Provider value={props.options.projectIds}>
			<ProjectSidebarFrame {...props} suite="sb-stomme" />
		</SbStommeNavigationScope.Provider>
	);
}
