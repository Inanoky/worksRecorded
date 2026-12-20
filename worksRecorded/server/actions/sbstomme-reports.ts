"use server";

import { notFound } from "next/navigation";
import { getWorkspaceAccess } from "@/components/projects/workspace-access";
import { readReportPeople } from "@/flows/sbstomme-construction/internal-report-data";
import { FLOW_MODULE_KEYS } from "@/lib/flows/types";
import { prisma } from "@/lib/utils/db";

export async function getSbStommeReportPeople(siteId: string) {
	if (typeof siteId !== "string" || !siteId) notFound();
	const workspace = await getWorkspaceAccess(siteId);
	if (
		workspace.flowModuleKey !== FLOW_MODULE_KEYS.SBSTOMME_CONSTRUCTION ||
		!workspace.organizationId
	)
		notFound();
	return readReportPeople(prisma, siteId, workspace.organizationId);
}
