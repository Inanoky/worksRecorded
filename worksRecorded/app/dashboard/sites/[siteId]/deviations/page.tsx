import { redirect } from "next/navigation";
import { requireSbStommeDeviationWorkspace } from "@/flows/sbstomme-construction/deviation-register";
import { deviationQuery } from "@/flows/sbstomme-construction/register-query";

export default async function SbStommeDeviationsPage({
	params,
	searchParams,
}: {
	params: Promise<{ siteId: string }>;
	searchParams: Promise<{ status?: string; page?: string }>;
}) {
	const { siteId } = await params;
	await requireSbStommeDeviationWorkspace(siteId);
	const { status } = deviationQuery(await searchParams);
	redirect(`/dashboard/sites/${siteId}/dashboard?neatbilstibas=${status}`);
}
