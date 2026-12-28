import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getWorkspaceAccess } from "@/components/projects/workspace-access";
import { getSbStommeOwnerProjects } from "@/flows/sbstomme-construction/owner-data";
import { SbStommeOwnerOverview } from "@/flows/sbstomme-construction/SbStommeOwnerOverview";
import { FLOW_MODULE_KEYS } from "@/lib/flows/types";

export const metadata: Metadata = {
  title: "SB Stomme kopsavilkums | WorksRecorded",
};

export default async function ProjectOwnerPage({
  params,
}: {
  params: Promise<{ siteId: string }>;
}) {
  const { siteId } = await params;
  const { flowModuleKey, userId, organizationId, sbStomme } =
    await getWorkspaceAccess(siteId);
  if (flowModuleKey !== FLOW_MODULE_KEYS.SBSTOMME_CONSTRUCTION) notFound();
  if (sbStomme) {
    if (!sbStomme.owner) notFound();
    return null;
  }

  const projects = await getSbStommeOwnerProjects(userId, organizationId);
  if (!projects) notFound();

  return <SbStommeOwnerOverview projects={projects} />;
}
