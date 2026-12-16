import { notFound, redirect } from "next/navigation";
import { getWorkspaceAccess } from "@/components/projects/workspace-access";
import { getSbStommeOwnerAccess } from "@/flows/sbstomme-construction/owner-access";
import { FLOW_MODULE_KEYS } from "@/lib/flows/types";

export default async function ProjectOwnerPage({
  params,
}: {
  params: Promise<{ siteId: string }>;
}) {
  const { siteId } = await params;
  const { flowModuleKey, userId, organizationId } =
    await getWorkspaceAccess(siteId);
  if (flowModuleKey !== FLOW_MODULE_KEYS.SBSTOMME_CONSTRUCTION) notFound();

  if (!(await getSbStommeOwnerAccess(userId, organizationId))) notFound();

  redirect("/dashboard/owner");
}
