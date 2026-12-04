import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getZtcComparisonContext } from "@/flows/ztc-production/backend/project-comparison";
import { ZtcProjectComparisonPage } from "@/flows/ztc-production/frontend/ZtcProjectComparisonPage";

export const metadata: Metadata = {
	title: "Projektu salīdzinājums | ZTC",
	robots: { index: false, follow: false },
};

export default async function ProjectComparisonRoute() {
	if (!(await getZtcComparisonContext())) redirect("/dashboard");
	return <ZtcProjectComparisonPage />;
}
