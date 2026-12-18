import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getLimeniComparisonScope } from "@/flows/default-construction/backend/limeni-project-comparison";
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
	// The dashboard owns the retained Līmeni comparison, including direct visits.
	if (scope) return null;
	if (!(await getZtcComparisonContext())) redirect("/dashboard");
	return <ZtcProjectComparisonPage />;
}
