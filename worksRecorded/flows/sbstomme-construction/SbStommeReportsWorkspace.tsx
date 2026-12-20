"use client";

import { useCallback } from "react";
import { getSbStommeReportPeople } from "@/server/actions/sbstomme-reports";
import type { ManagerRole } from "./permissions";
import {
	useSbStommeProjectCache,
	useSbStommeProjectData,
} from "./SbStommeProjectCache";
import { SbStommeReports } from "./SbStommeReports";

type Props = { siteId: string; projectName: string; role?: ManagerRole };

export function SbStommeReportsWorkspace(props: Props) {
	return (
		<ReportsPage key={`${props.siteId}:${props.role ?? "read"}`} {...props} />
	);
}

function ReportsPage({ siteId, projectName, role }: Props) {
	const { reportPeople } = useSbStommeProjectCache();
	const load = useCallback(() => getSbStommeReportPeople(siteId), [siteId]);
	const { data, failed, reload } = useSbStommeProjectData(reportPeople, {
		siteId,
		role,
		load,
	});
	return (
		<SbStommeReports
			siteId={siteId}
			projectName={projectName}
			people={data}
			peopleFailed={failed}
			onRetryPeople={reload}
		/>
	);
}
