import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { RegisterWorkspaceRoot } from "@/components/projects/ProjectRegistration";
import { getLimeniComparisonScope } from "@/flows/default-construction/backend/limeni-project-comparison";
import { CachedLimeniProjectComparison } from "@/flows/default-construction/frontend/CachedLimeniProjectComparison";
import { getZtcComparisonContext } from "@/flows/ztc-production/backend/project-comparison";
import { ZtcProjectComparisonPage } from "@/flows/ztc-production/frontend/ZtcProjectComparisonPage";
import { requireUser } from "@/lib/utils/requireUser";

export const metadata: Metadata = {
	title: "Projektu salīdzinājums | WorksRecorded",
	robots: { index: false, follow: false },
};

export default async function ProjectComparisonRoute() {
	const user = await requireUser();
	const scope = await getLimeniComparisonScope(user.id);
	if (scope) {
		return (
			<RegisterWorkspaceRoot href="/dashboard/project-comparison">
				<CachedLimeniProjectComparison key={scope} scope={scope} />
			</RegisterWorkspaceRoot>
		);
	}
	if (!(await getZtcComparisonContext())) redirect("/dashboard");
	return <ZtcProjectComparisonPage />;
}
