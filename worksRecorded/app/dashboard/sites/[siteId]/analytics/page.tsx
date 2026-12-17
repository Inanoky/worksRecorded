import { withRetainedProjectPage } from "@/components/projects/withRetainedProjectPage";
import { getWorkspaceAccess } from "@/components/projects/workspace-access";
import { getDefaultConstructionForma2Results } from "@/flows/default-construction/backend/forma2-analytics-actions";
import { DefaultConstructionForma2View } from "@/flows/default-construction/frontend/DefaultConstructionForma2View";
import { getLocalSbStommePreviewHost } from "@/flows/sbstomme-construction/local-preview";
import { SbStommeForma2 } from "@/flows/sbstomme-construction/SbStommeForma2";
import { SbStommeWorkspaceFallback } from "@/flows/sbstomme-construction/SbStommeLoading";
import { FLOW_MODULE_KEYS } from "@/lib/flows/types";
import { getOrganizationLanguageByUserId } from "@/server/actions/shared-actions";

async function AnalyticsPage({
	params,
}: {
	params: Promise<{ siteId: string }>;
}) {
	const { siteId } = await params;
	const workspace = await getWorkspaceAccess(siteId);
	const preview = await getLocalSbStommePreviewHost(workspace);
	if (!preview && workspace.flowModuleKey === FLOW_MODULE_KEYS.SBSTOMME_CONSTRUCTION)
		return (
			<SbStommeWorkspaceFallback view="forma2" projectName={workspace.name}>
				<SbStommeForma2 siteId={siteId} role={workspace.sbStommeRole} projectName={workspace.name} />
			</SbStommeWorkspaceFallback>
		);
	if (
		(workspace.fimaForma2 ||
			workspace.visualPreload ||
			workspace.constructionWorkspace) &&
		!preview
	)
		return null;
	const [organizationLanguage, data] = await Promise.all([
		getOrganizationLanguageByUserId(workspace.userId),
		getDefaultConstructionForma2Results(siteId),
	]);
	return (
		<DefaultConstructionForma2View
			siteId={siteId}
			data={data}
			organizationLanguage={organizationLanguage}
			readOnly={Boolean(preview)}
		/>
	);
}

export default withRetainedProjectPage(AnalyticsPage, "analytics");
