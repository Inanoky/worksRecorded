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

export function darbinieksConfig() {
	const flowId =
		process.env.SBSTOMME_WHATSAPP_DARBINIEKS_FLOW_ID?.trim() ??
		"1597839968819044";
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
		mode: "draft" as const,
	};
}

export function isDarbinieksTester(scope: {
	organizationId: string;
	workerId: string;
}) {
	return (
		scope.organizationId === SB_STOMME_ORGANIZATION_ID &&
		Boolean(
			scope.workerId &&
				process.env.SBSTOMME_WHATSAPP_DARBINIEKS_TEST_WORKER_IDS?.split(
					",",
				).some((id) => id.trim() === scope.workerId),
		)
	);
}

export function darbinieksInvitation(scope: {
	organizationId: string;
	workerId: string;
	language: WorkerLanguage;
}) {
	const config = darbinieksConfig();
	if (!config || !isDarbinieksTester(scope)) return null;
	const { organizationId, workerId, language } = scope;
	return {
		type: "flow",
		body: { text: workerText(language, "chooseAction") },
		action: {
			name: "flow",
			parameters: {
				flow_message_version: "3",
				flow_id: config.flowId,
				flow_token: issueWorkFormToken(
					{ organizationId, workerId, language, siteId: null },
					config,
				),
				flow_cta: workerText(language, "openMenu"),
				flow_action: "data_exchange",
				mode: config.mode,
			},
		},
	};
}
