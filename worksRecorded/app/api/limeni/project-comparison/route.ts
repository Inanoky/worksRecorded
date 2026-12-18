import { getKindeServerSession } from "@kinde-oss/kinde-auth-nextjs/server";
import {
	getLimeniComparisonScope,
	loadLimeniProjectComparison,
	readLimeniComparisonRevision,
} from "@/flows/default-construction/backend/limeni-project-comparison";

const privateHeaders = { "Cache-Control": "private, no-store" };

export async function GET(request: Request) {
	const user = await getKindeServerSession().getUser();
	if (!user)
		return new Response(null, { status: 401, headers: privateHeaders });
	const scope = await getLimeniComparisonScope(user.id);
	if (!scope)
		return new Response(null, { status: 403, headers: privateHeaders });
	const { etag, revisions } = await readLimeniComparisonRevision(scope);
	const headers = { ...privateHeaders, ETag: etag };
	if (request.headers.get("If-None-Match") === etag)
		return new Response(null, { status: 304, headers });

	return Response.json(
		{ scope, data: await loadLimeniProjectComparison(revisions) },
		{ headers },
	);
}
