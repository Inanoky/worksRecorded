import { notFound } from "next/navigation";
import { getWorkspaceAccess } from "@/components/projects/workspace-access";
import {
	SbStommeReports,
	SbStommeReportsWorkspaceFallback,
} from "@/flows/sbstomme-construction/SbStommeReports";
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
	return (
		<SbStommeReportsWorkspaceFallback projectName={workspace.name}>
			<SbStommeReports
				key={`${siteId}:${workspace.sbStommeRole ?? "read"}`}
				siteId={siteId}
				projectName={workspace.name}
			/>
		</SbStommeReportsWorkspaceFallback>
	);
}
