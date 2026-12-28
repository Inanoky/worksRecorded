import { notFound } from "next/navigation";
import AiWidgetRag from "@/components/ai/AiChatLazy";
import { ClientFlowSiteDiary } from "@/components/client-flows/ClientFlowSiteDiary";
import { getJoyRideSteps } from "@/components/joyride/JoyRideSteps";
import TourRunner from "@/components/joyride/TourRunner";
import { withRetainedProjectPage } from "@/components/projects/withRetainedProjectPage";
import { getWorkspaceAccess } from "@/components/projects/workspace-access";
import { SbStommeDiary } from "@/flows/sbstomme-construction/frontend";
import {
	getLocalSbStommePreviewHost,
	readLocalSbStommeDiary,
} from "@/flows/sbstomme-construction/local-preview";
import { shouldShowSiteDiaryAiWidgetForFlowModule } from "@/lib/flows/registry";
import { FLOW_MODULE_KEYS } from "@/lib/flows/types";

async function Home({ params }: { params: Promise<{ siteId: string }> }) {
	const { siteId } = await params;
	const workspace = await getWorkspaceAccess(siteId);
	if (workspace.sbStomme) return null;
	const { flowModuleKey } = workspace;
	if (flowModuleKey === FLOW_MODULE_KEYS.SBSTOMME_CONSTRUCTION) {
		return (
			<SbStommeDiary siteId={siteId} role={workspace.sbStommeRole} initialView="entries" />
		);
	}
	const previewHost = await getLocalSbStommePreviewHost(workspace);
	if (previewHost) {
		const previewSnapshot = await readLocalSbStommeDiary({
			host: previewHost,
			siteId,
			userId: workspace.userId,
		});
		if (!previewSnapshot) notFound();
		return (
			<SbStommeDiary
				siteId={siteId}
				initialView="entries"
				previewSnapshot={previewSnapshot}
			/>
		);
	}
	const showAiWidget = shouldShowSiteDiaryAiWidgetForFlowModule(flowModuleKey);

	return (
		<div>
			<TourRunner
				steps={getJoyRideSteps("en").steps_dashboard_siteid_site_diary}
				stepName="steps_dashboard_siteid_site_diary"
			/>

			<ClientFlowSiteDiary flowModuleKey={flowModuleKey} siteId={siteId} />

			{showAiWidget ? <AiWidgetRag siteId={siteId} /> : null}
		</div>
	);
}

export default withRetainedProjectPage(Home, "siteDiary");
