import { syncCalendars } from "@/flows/default-construction/backend/limeni-calendar/sync";

export const maxDuration = 300;
export async function GET(request: Request) {
	const secret = process.env.CRON_SECRET;
	if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`)
		return new Response(null, { status: 401 });
	try {
		const results = await syncCalendars();
		return Response.json(results, {
			status: results.failed ? 503 : 200,
			headers: { "Cache-Control": "no-store" },
		});
	} catch {
		return new Response(null, { status: 503 });
	}
}
