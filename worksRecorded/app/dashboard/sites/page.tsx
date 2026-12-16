import { redirect } from "next/navigation";
import { getSbStommeOwnerAccess } from "@/flows/sbstomme-construction/owner-access";
import { loadDashboardAccount } from "@/lib/dashboard/dashboard-request-data";
import { requireUser } from "@/lib/utils/requireUser";

export default async function SitesRoute() {
  const { id } = await requireUser();
  const account = await loadDashboardAccount(id);
  const owner = await getSbStommeOwnerAccess(id, account?.organizationId);
  redirect(owner ? "/dashboard?view=projects" : "/dashboard");
}
