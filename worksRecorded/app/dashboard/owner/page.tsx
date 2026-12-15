import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getSbStommeOwnerProjects } from "@/flows/sbstomme-construction/owner-data";
import { SbStommeOwnerOverview } from "@/flows/sbstomme-construction/SbStommeOwnerOverview";
import { loadDashboardAccount } from "@/lib/dashboard/dashboard-request-data";
import { requireUser } from "@/lib/utils/requireUser";

export const metadata: Metadata = {
	title: "SB Stomme projektu progress | WorksRecorded",
};

export default async function SbStommeOwnerPage() {
	const { id } = await requireUser();
	const account = await loadDashboardAccount(id);
	const projects = await getSbStommeOwnerProjects(
		id,
		account?.organizationId ?? null,
	);
	if (!projects) notFound();

	return <SbStommeOwnerOverview projects={projects} />;
}
