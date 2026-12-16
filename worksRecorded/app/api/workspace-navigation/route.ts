import { getKindeServerSession } from "@kinde-oss/kinde-auth-nextjs/server";
import { loadWorkspaceCatalogRevision } from "@/components/projects/workspace-catalog";
import { createPerfTrace } from "@/lib/observability/perf";

const headers = { "Cache-Control": "private, no-store" };

export async function GET(request: Request) {
	const trace = createPerfTrace({
		route: "/api/workspace-navigation",
		category: "api",
	});
	try {
		const user = await trace.measure("session", () =>
			getKindeServerSession().getUser(),
		);
		if (!user) {
			trace.end({ status: 401 });
			return Response.json({ error: "Unauthorized" }, { status: 401, headers });
		}
		const data = await trace.measure("catalog", () =>
			loadWorkspaceCatalogRevision(user.id),
		);
		const etag = `"${data.scope}:${data.revision}"`;
		const responseHeaders = { ...headers, ETag: etag };
		if (request.headers.get("if-none-match") === etag) {
			trace.end({ status: 304 });
			return new Response(null, { status: 304, headers: responseHeaders });
		}
		trace.end({ status: 200 });
		return Response.json(data, { headers: responseHeaders });
	} catch (error) {
		trace.fail(error, { status: 503 });
		return Response.json(
			{ error: "Workspace navigation temporarily unavailable" },
			{ status: 503, headers },
		);
	}
}
