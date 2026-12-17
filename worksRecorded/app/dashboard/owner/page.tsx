import { notFound, redirect } from "next/navigation";
import { getSbStommeOwnerAccess } from "@/flows/sbstomme-construction/owner-access";
import { loadDashboardRequestData } from "@/lib/dashboard/dashboard-request-data";
import { requireUser } from "@/lib/utils/requireUser";

export default async function DashboardOwnerRedirect() {
	const { id } = await requireUser();
	const { account, sites } = await loadDashboardRequestData(id);
	const access = await getSbStommeOwnerAccess(id, account?.organizationId);
	if (!access) notFound();

	const project = sites.find(
		(site) => site.organizationId === access.organizationId,
	);
	redirect(project ? `/dashboard/sites/${project.id}/owner` : "/dashboard");
}
