import { createPrivateKey, createPublicKey } from "node:crypto";
import { handleEnvelope } from "@/flows/deprom-qa/backend";
import {
	checkEncryptedPing,
	senderKeyId,
} from "@/flows/sbstomme-construction/whatsapp-flow-provision";

export const runtime = "nodejs";
export const maxDuration = 30;

export async function POST(request: Request) {
	const { body, status } = await handleEnvelope(
		Buffer.from(await request.arrayBuffer()),
		request.headers.get("x-hub-signature-256"),
	);
	return new Response(body, {
		status,
		headers: {
			"Cache-Control": "no-store",
			"Content-Type": status === 427 ? "application/json" : "text/plain",
		},
	});
}
export async function GET(request: Request) {
	const secret = process.env.META_APP_SECRET?.trim();
	const key = process.env.PRIVATE_KEY?.trim();
	if (
		!secret ||
		!key ||
		!process.env.META_PHONE_NUMBER_ID ||
		!process.env.UPLOADTHING_TOKEN ||
		!process.env.META_ACCESS_TOKEN
	)
		return new Response(null, { status: 503 });
	try {
		const pem = createPublicKey(
			createPrivateKey({
				key: Buffer.from(key, "base64"),
				format: "pem",
				passphrase: process.env.PASSPHRASE || "",
			}),
		)
			.export({ type: "spki", format: "pem" })
			.toString();
		await checkEncryptedPing(request.url, pem, secret, (url, init) =>
			POST(new Request(url, init)),
		);
		return Response.json(
			{ flow: "deprom-qa", status: "active", senderKey: senderKeyId(pem) },
			{ headers: { "Cache-Control": "no-store" } },
		);
	} catch {
		return new Response(null, { status: 503 });
	}
}
