import { requireSbStommeDeviationWorkspace } from "@/flows/sbstomme-construction/deviation-register";
import { SbStommeDeviations } from "@/flows/sbstomme-construction/SbStommeDeviations";
import { SbStommeRegisterWorkspaceFallback } from "@/flows/sbstomme-construction/SbStommeRegisterLayout";

export default async function SbStommeDeviationsPage({
  params,
}: {
  params: Promise<{ siteId: string }>;
  searchParams: Promise<{ status?: string; page?: string }>;
}) {
  const { siteId } = await params;
  const workspace = await requireSbStommeDeviationWorkspace(siteId);
  const props = {
    siteId,
    role: workspace.sbStommeRole,
    projectName: workspace.name,
  };
  return (
    <SbStommeRegisterWorkspaceFallback {...props} view="deviations">
      <SbStommeDeviations {...props} />
    </SbStommeRegisterWorkspaceFallback>
  );
}
