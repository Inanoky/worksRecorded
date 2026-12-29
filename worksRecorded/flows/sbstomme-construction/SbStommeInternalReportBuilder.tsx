"use client";

import { formatInTimeZone } from "date-fns-tz";
import { type ReactNode, useCallback, useState } from "react";
import { getSbStommeReportPeople } from "@/server/actions/sbstomme-reports";
import type { ManagerRole } from "./permissions";
import { SbStommeInternalReports } from "./SbStommeInternalReports";
import {
	useSbStommeProjectCache,
	useSbStommeProjectData,
} from "./SbStommeProjectCache";
import { useSbSection } from "./SbWorkspaceData";

export function SbStommeInternalReportBuilder({
	siteId,
	managerRole,
	filteredExport,
}: {
	siteId: string;
	managerRole?: ManagerRole;
	filteredExport?: ReactNode;
}) {
	const [month] = useState(() =>
		formatInTimeZone(new Date(), "Europe/Riga", "yyyy-MM"),
	);
	const { reportPeople } = useSbStommeProjectCache();
	const load = useCallback(() => getSbStommeReportPeople(siteId), [siteId]);
	const section = useSbSection("people");
	const fallback = useSbStommeProjectData(reportPeople, {
		enabled: !section.managed,
		siteId,
		role: managerRole,
		load,
	});
	const { data, failed, reload } = section.managed ? section : fallback;
	return (
		<SbStommeInternalReports
			siteId={siteId}
			initialMonth={month}
			people={data}
			peopleFailed={failed}
			onRetryPeople={reload}
			filteredExport={filteredExport}
		/>
	);
}
