import "server-only";

export const SB_STOMME_DEVIATION_TOKEN_PREFIX = "sbstomme-deviation.";

export function getDeviationFormConfig() {
	const flowId = process.env.SBSTOMME_WHATSAPP_DEVIATION_FLOW_ID?.trim();
	const appSecret = process.env.META_APP_SECRET?.trim();
	if (!flowId || !appSecret || !process.env.PRIVATE_KEY?.trim()) return null;

	return {
		flowId,
		appSecret,
		tokenPrefix: SB_STOMME_DEVIATION_TOKEN_PREFIX,
		mode:
			process.env.SBSTOMME_WHATSAPP_DEVIATION_FLOW_MODE === "published"
				? ("published" as const)
				: ("draft" as const),
	};
}
