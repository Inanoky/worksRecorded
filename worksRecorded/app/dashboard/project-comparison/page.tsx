import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { loadLimeniProjectComparison } from "@/flows/default-construction/backend/limeni-project-comparison";
import { LimeniProjectComparisonPage } from "@/flows/default-construction/frontend/LimeniProjectComparisonPage";
import { LIMENI_ORGANIZATION_ID } from "@/flows/default-construction/lib/diary-photos";
import { getZtcComparisonContext } from "@/flows/ztc-production/backend/project-comparison";
import { ZtcProjectComparisonPage } from "@/flows/ztc-production/frontend/ZtcProjectComparisonPage";
import {
	loadDashboardAccount,
	loadDashboardFlowModuleKey,
	loadDashboardSites,
} from "@/lib/dashboard/dashboard-request-data";
import { FLOW_MODULE_KEYS } from "@/lib/flows/types";
import { requireUser } from "@/lib/utils/requireUser";
import { isSuperUserId } from "@/lib/utils/super-user";

export const metadata: Metadata = {
	title: "Projektu salīdzinājums | WorksRecorded",
	robots: { index: false, follow: false },
};

export default async function ProjectComparisonRoute() {
	const user = await requireUser();
	const account = await loadDashboardAccount(user.id);
	if (
		account?.organizationId === LIMENI_ORGANIZATION_ID &&
		!isSuperUserId(user.id) &&
		(await loadDashboardFlowModuleKey(account.organizationId, false)) ===
			FLOW_MODULE_KEYS.DEFAULT_CONSTRUCTION
	) {
		const sites = await loadDashboardSites(
			LIMENI_ORGANIZATION_ID,
			false,
			user.id,
		);
		return (
			<LimeniProjectComparisonPage
				data={await loadLimeniProjectComparison(sites)}
			/>
		);
	}
	if (!(await getZtcComparisonContext())) redirect("/dashboard");
	return <ZtcProjectComparisonPage />;
}
