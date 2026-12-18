import { notFound } from "next/navigation";
import { getWorkspaceAccess } from "@/components/projects/workspace-access";
import { SbStommeInspections } from "@/flows/sbstomme-construction/SbStommeInspections";
import { SbStommeRegisterWorkspaceFallback } from "@/flows/sbstomme-construction/SbStommeRegisterLayout";
import { FLOW_MODULE_KEYS } from "@/lib/flows/types";

export default async function SbStommeInspectionsPage({
  params,
}: {
  params: Promise<{ siteId: string }>;
  searchParams: Promise<{
    week?: string;
    status?: string;
    page?: string;
    notice?: string;
  }>;
}) {
  const { siteId } = await params;
  const workspace = await getWorkspaceAccess(siteId);
  if (
    workspace.flowModuleKey !== FLOW_MODULE_KEYS.SBSTOMME_CONSTRUCTION ||
    !workspace.organizationId
  )
    notFound();
  const props = {
    siteId,
    role: workspace.sbStommeRole,
    projectName: workspace.name,
  };
  return (
    <SbStommeRegisterWorkspaceFallback {...props} view="inspections">
      <SbStommeInspections {...props} />
    </SbStommeRegisterWorkspaceFallback>
  );
}
