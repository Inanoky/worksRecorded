import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getWorkspaceAccess } from "@/components/projects/workspace-access";
import { rigaDate } from "@/flows/default-construction/lib/diary-intake";
import { clientWeek } from "@/flows/sbstomme-construction/client-weekly-report";
import { readReportPeople } from "@/flows/sbstomme-construction/internal-report-data";
import { SbStommeReports } from "@/flows/sbstomme-construction/SbStommeReports";
import { FLOW_MODULE_KEYS } from "@/lib/flows/types";
import { prisma } from "@/lib/utils/db";

export const metadata: Metadata = { title: "Atskaites | WorksRecorded" };

export default async function ProjectReportsPage({
	params,
}: {
	params: Promise<{ siteId: string }>;
}) {
	const { siteId } = await params;
	const workspace = await getWorkspaceAccess(siteId);
	if (
		workspace.flowModuleKey !== FLOW_MODULE_KEYS.SBSTOMME_CONSTRUCTION ||
		!workspace.organizationId
	)
		notFound();
	const people = await readReportPeople(
		prisma,
		siteId,
		workspace.organizationId,
	);
	return (
		<SbStommeReports
			key={siteId}
			siteId={siteId}
			projectName={workspace.name}
			people={people}
			initialMonth={rigaDate(new Date()).slice(0, 7)}
			initialWeek={clientWeek().start}
		/>
	);
}
