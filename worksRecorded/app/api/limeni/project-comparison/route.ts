import { getKindeServerSession } from "@kinde-oss/kinde-auth-nextjs/server";
import {
	getLimeniComparisonScope,
	loadLimeniProjectComparison,
	readLimeniComparisonEtag,
} from "@/flows/default-construction/backend/limeni-project-comparison";
import { LIMENI_ORGANIZATION_ID } from "@/flows/default-construction/lib/diary-photos";
import { loadDashboardSites } from "@/lib/dashboard/dashboard-request-data";

const privateHeaders = { "Cache-Control": "private, no-store" };

export async function GET(request: Request) {
	const user = await getKindeServerSession().getUser();
	if (!user)
		return new Response(null, { status: 401, headers: privateHeaders });
	const scope = await getLimeniComparisonScope(user.id);
	if (!scope)
		return new Response(null, { status: 403, headers: privateHeaders });
	const etag = await readLimeniComparisonEtag(scope);
	const headers = { ...privateHeaders, ETag: etag };
	if (request.headers.get("If-None-Match") === etag)
		return new Response(null, { status: 304, headers });

	const sites = await loadDashboardSites(
		LIMENI_ORGANIZATION_ID,
		false,
		user.id,
	);
	return Response.json(
		{ scope, data: await loadLimeniProjectComparison(sites) },
		{ headers },
	);
}
