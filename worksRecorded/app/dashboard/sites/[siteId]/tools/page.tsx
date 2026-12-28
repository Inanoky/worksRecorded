import { notFound } from "next/navigation";
import { getWorkspaceAccess } from "@/components/projects/workspace-access";
import { SbStommeToolInventory } from "@/flows/sbstomme-construction/tool-inventory/SbStommeToolInventory";
import { FLOW_MODULE_KEYS } from "@/lib/flows/types";

export default async function ProjectToolsPage({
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
	if (workspace.sbStomme) return null;
	return (
		<SbStommeToolInventory
			key={siteId}
			siteId={siteId}
			projectName={workspace.name}
		/>
	);
}
