import "server-only";
import { SB_STOMME_ORGANIZATION_ID } from "@/flows/default-construction/sb-stomme-inline-plan/model";
import { type WorkerLanguage, workerText } from "./whatsapp-language";
import { issueWorkFormToken } from "./work-form-token";

export const DARBINIEKS_TOKEN_PREFIX = "sbstomme-darbinieks.";

export function isDarbinieksReply(response: unknown) {
	if (typeof response !== "string" || response.length > 4096) return false;
	try {
		const token = JSON.parse(response)?.flow_token;
		return (
			typeof token === "string" && token.startsWith(DARBINIEKS_TOKEN_PREFIX)
		);
	} catch {
		return false;
	}
}

export const legacyDarbinieksId = "1597839968819044";
export const previousDarbinieksId = "1055287970952741";
export const publishedDarbinieksId = "2048836212452033";
export function darbinieksConfig() {
	const override = process.env.SBSTOMME_WHATSAPP_DARBINIEKS_FLOW_ID?.trim();
	const flowId =
		override === undefined ||
		override === legacyDarbinieksId ||
		override === previousDarbinieksId
			? publishedDarbinieksId
			: override;
	const appSecret = process.env.META_APP_SECRET?.trim();
	if (
		!flowId ||
		!/^\d+$/.test(flowId) ||
		!appSecret ||
		!process.env.PRIVATE_KEY?.trim()
	)
		return null;
	return {
		flowId,
		appSecret,
		tokenPrefix: DARBINIEKS_TOKEN_PREFIX,
		mode:
			flowId === publishedDarbinieksId
				? ("published" as const)
				: ("draft" as const),
	};
}

export function isDarbinieksWorker(scope: {
	organizationId: string;
	workerId: string;
}) {
	return (
		scope.organizationId === SB_STOMME_ORGANIZATION_ID &&
		Boolean(scope.workerId)
	);
}

export function darbinieksInvitation(
	scope: {
		organizationId: string;
		workerId: string;
		language: WorkerLanguage;
	},
	confirmation?: string,
) {
	if (!isDarbinieksWorker(scope)) return null;
	const config = darbinieksConfig();
	if (!config) return null;
	const { organizationId, workerId, language } = scope;
	return {
		type: "flow",
		body: {
			text:
				confirmation ??
				`*SB STOMME*\n\n${workerText(language, "workTracking")}`,
		},
		action: {
			name: "flow",
			parameters: {
				flow_message_version: "3",
				flow_id: config.flowId,
				flow_token: issueWorkFormToken(
					{ organizationId, workerId, language, siteId: null },
					config,
				),
				flow_cta: workerText(language, confirmation ? "openMenu" : "start"),
				flow_action: "data_exchange",
				mode: config.mode,
			},
		},
	};
}
