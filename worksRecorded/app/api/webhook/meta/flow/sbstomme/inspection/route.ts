import { handleInspectionEnvelope } from "@/flows/sbstomme-construction/inspection-flow";

export const runtime = "nodejs";

export async function POST(request: Request) {
	const { status, body } = await handleInspectionEnvelope(
		Buffer.from(await request.arrayBuffer()),
		request.headers.get("x-hub-signature-256"),
	);
	return new Response(body, {
		status,
		headers: {
			"Content-Type": status === 427 ? "application/json" : "text/plain",
			"Cache-Control": "no-store",
		},
	});
}
