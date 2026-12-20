import { notFound } from "next/navigation";
import { getWorkspaceAccess } from "@/components/projects/workspace-access";
import { SbStommeReportsWorkspaceFallback } from "@/flows/sbstomme-construction/SbStommeReports";
import { SbStommeReportsWorkspace } from "@/flows/sbstomme-construction/SbStommeReportsWorkspace";
import { FLOW_MODULE_KEYS } from "@/lib/flows/types";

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
	const props = {
		siteId,
		projectName: workspace.name,
		role: workspace.sbStommeRole,
	};
	return (
		<SbStommeReportsWorkspaceFallback projectName={workspace.name}>
			<SbStommeReportsWorkspace {...props} />
		</SbStommeReportsWorkspaceFallback>
	);
}
