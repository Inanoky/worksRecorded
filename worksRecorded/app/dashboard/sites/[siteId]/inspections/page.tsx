import { notFound, redirect } from "next/navigation";
import { getWorkspaceAccess } from "@/components/projects/workspace-access";
import { inspectionQuery } from "@/flows/sbstomme-construction/register-query";
import { FLOW_MODULE_KEYS } from "@/lib/flows/types";

export default async function SbStommeInspectionsPage({
	params,
	searchParams,
}: {
	params: Promise<{ siteId: string }>;
	searchParams: Promise<{
		week?: string;
		status?: string;
		page?: string;
		notice?: string;
	}>;
}) {
	const { siteId } = await params;
	const workspace = await getWorkspaceAccess(siteId);
	if (
		workspace.flowModuleKey !== FLOW_MODULE_KEYS.SBSTOMME_CONSTRUCTION ||
		!workspace.organizationId
	)
		notFound();
	const search = await searchParams;
	const { status, week } = inspectionQuery(search);
	const query = new URLSearchParams({ pienemsanas: status });
	if (search.week) query.set("week", week);
	redirect(`/dashboard/sites/${siteId}/dashboard?${query}`);
}
