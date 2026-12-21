import { createPrivateKey, createPublicKey } from "node:crypto";
import { handleDarbinieksEnvelope } from "@/flows/sbstomme-construction/darbinieks-endpoint";
import { darbinieksConfig } from "@/flows/sbstomme-construction/darbinieks-session";
import {
	checkEncryptedPing,
	senderKeyId,
} from "@/flows/sbstomme-construction/whatsapp-flow-provision";
import { pageSize } from "@/flows/sbstomme-construction/worker-report-menu";

export const runtime = "nodejs";

export async function GET(request: Request) {
	const config = darbinieksConfig();
	const encoded = process.env.PRIVATE_KEY?.trim();
	if (!config || !encoded) return new Response(null, { status: 503 });
	try {
		const key = createPrivateKey({
			key: Buffer.from(encoded, "base64"),
			format: "pem",
			passphrase: process.env.PASSPHRASE || "",
		});
		const publicKey = createPublicKey(key)
			.export({ type: "spki", format: "pem" })
			.toString();
		await checkEncryptedPing(
			request.url,
			publicKey,
			config.appSecret,
			(url, init) => POST(new Request(url, init)),
		);
		return Response.json(
			{
				status: "active",
				flowId: config.flowId,
				mode: config.mode,
				preload: pageSize,
				senderKey: senderKeyId(publicKey),
			},
			{ headers: { "Cache-Control": "no-store" } },
		);
	} catch {
		return new Response(null, { status: 503 });
	}
}

export async function POST(request: Request) {
	const { status, body } = await handleDarbinieksEnvelope(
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
