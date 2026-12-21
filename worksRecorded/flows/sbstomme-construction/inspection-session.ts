import "server-only";
import { createHmac, randomUUID, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import { workerLanguageSchema } from "./whatsapp-language";

export const INSPECTION_TOKEN_PREFIX = "sbstomme-inspection.";

export function getInspectionFormConfig() {
	const flowId = process.env.SBSTOMME_WHATSAPP_INSPECTION_FLOW_ID?.trim();
	const appSecret = process.env.META_APP_SECRET?.trim();
	if (!flowId || !appSecret || !process.env.PRIVATE_KEY?.trim()) return null;
	return {
		flowId,
		appSecret,
		mode:
			process.env.SBSTOMME_WHATSAPP_INSPECTION_FLOW_MODE === "published"
				? "published"
				: "draft",
	};
}

type InspectionConfig = NonNullable<ReturnType<typeof getInspectionFormConfig>>;
const session = z.object({
	organizationId: z.string().min(1),
	principal: z.object({
		kind: z.enum(["user", "worker"]),
		id: z.string().min(1),
	}),
	siteId: z.string().min(1).nullable(),
	language: workerLanguageSchema,
	nonce: z.string().uuid(),
	expiresAt: z.number().int(),
});
export type InspectionSession = z.infer<typeof session>;

function sign(value: string, config: InspectionConfig) {
	return createHmac("sha256", config.appSecret)
		.update(`${INSPECTION_TOKEN_PREFIX}${config.flowId}.${value}`)
		.digest();
}

export function signInspectionSession(
	value: InspectionSession,
	config: InspectionConfig,
) {
	const encoded = Buffer.from(JSON.stringify(value)).toString("base64url");
	return `${INSPECTION_TOKEN_PREFIX}${encoded}.${sign(encoded, config).toString("base64url")}`;
}

export function issueInspectionSession(
	scope: Omit<InspectionSession, "nonce" | "expiresAt">,
	config: InspectionConfig,
) {
	return signInspectionSession(
		{ ...scope, nonce: randomUUID(), expiresAt: Date.now() + 30 * 60 * 1000 },
		config,
	);
}

export function verifyInspectionSession(
	token: unknown,
	config: InspectionConfig,
) {
	if (typeof token !== "string" || !token.startsWith(INSPECTION_TOKEN_PREFIX))
		return null;
	const parts = /^([\w-]{1,2048})\.([\w-]{43})$/.exec(
		token.slice(INSPECTION_TOKEN_PREFIX.length),
	);
	if (!parts) return null;
	const [, message, signature] = parts;
	if (
		!timingSafeEqual(
			Buffer.from(signature),
			Buffer.from(sign(message, config).toString("base64url")),
		)
	)
		return null;
	try {
		return session.parse(
			JSON.parse(Buffer.from(message, "base64url").toString("utf8")),
		);
	} catch {
		return null;
	}
}

export function readInspectionSession(
	token: unknown,
	config: InspectionConfig,
) {
	const parsed = verifyInspectionSession(token, config);
	return parsed && parsed.expiresAt > Date.now() ? parsed : null;
}

export function getSelectedInspectionSession(
	root: InspectionSession,
	token: unknown,
	config: InspectionConfig,
) {
	const selected = verifyInspectionSession(token, config);
	if (
		!selected?.siteId ||
		selected.nonce !== root.nonce ||
		selected.expiresAt !== root.expiresAt ||
		selected.organizationId !== root.organizationId ||
		selected.principal.id !== root.principal.id ||
		selected.principal.kind !== root.principal.kind ||
		(root.siteId && selected.siteId !== root.siteId)
	) {
		return null;
	}
	return { ...selected, siteId: selected.siteId };
}
