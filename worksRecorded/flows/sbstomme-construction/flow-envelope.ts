import "server-only";
import { z } from "zod";
import {
	decryptMetaFlowRequest,
	encryptMetaFlowResponse,
	hasValidMetaSignature,
} from "@/lib/utils/whatsapp-helpers/meta/flow-crypto";

const envelopeSchema = z.object({
	encrypted_aes_key: z.string().min(1),
	encrypted_flow_data: z.string().min(1),
	initial_vector: z.string().min(1),
});

const payloadSchema = z.object({
	action: z.string(),
	screen: z.string().optional(),
	flow_token: z.string().optional(),
	data: z.record(z.unknown()).optional(),
});

export type FlowPayload = z.infer<typeof payloadSchema>;

export type FlowResult =
	| { status: number; body: string }
	| { screen?: string; data: Record<string, unknown> };

export async function handleSbStommeFlowEnvelope(
	body: Buffer,
	signature: string | null,
	exchange: (payload: FlowPayload) => Promise<FlowResult>,
	onError: (payload: FlowPayload) => FlowResult,
): Promise<{ status: number; body: string }> {
	const appSecret = process.env.META_APP_SECRET?.trim();
	const privateKey = process.env.PRIVATE_KEY?.trim();
	if (!appSecret || !privateKey) return { status: 503, body: "" };
	if (body.length > 256 * 1024) return { status: 413, body: "" };
	if (!hasValidMetaSignature(body, signature, appSecret))
		return { status: 432, body: "" };

	let envelope: z.infer<typeof envelopeSchema>;
	try {
		envelope = envelopeSchema.parse(JSON.parse(body.toString("utf8")));
	} catch {
		return { status: 400, body: "" };
	}
	let decrypted: ReturnType<typeof decryptMetaFlowRequest>;
	try {
		decrypted = decryptMetaFlowRequest(
			envelope,
			Buffer.from(privateKey, "base64").toString("utf8"),
			process.env.PASSPHRASE || "",
		);
	} catch {
		return { status: 421, body: "" };
	}
	const payload = payloadSchema.safeParse(decrypted.decryptedBody);
	if (!payload.success) return { status: 400, body: "" };

	let result: FlowResult;
	try {
		result = await exchange(payload.data);
	} catch (error) {
		console.error("SB Stomme WhatsApp form request failed", {
			type: error instanceof Error ? error.name : "Unknown",
		});
		result = onError(payload.data);
	}
	if ("status" in result) return result;
	return {
		status: 200,
		body: encryptMetaFlowResponse(
			result,
			decrypted.aesKeyBuffer,
			decrypted.initialVectorBuffer,
		),
	};
}
