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
export const toolsDarbinieksId = "2048836212452033";
export const unifiedDarbinieksId = "1592324089594462";
export const webMoveDarbinieksId = "1988703425183993";
export const publishedDarbinieksId = "2270486337218897";
export const managerTokenPrefix = `${DARBINIEKS_TOKEN_PREFIX}manager.`;
export function darbinieksConfig() {
	const override = process.env.SBSTOMME_WHATSAPP_DARBINIEKS_FLOW_ID?.trim();
	const flowId =
		override === undefined ||
		override === legacyDarbinieksId ||
		override === previousDarbinieksId ||
		override === toolsDarbinieksId ||
		override === unifiedDarbinieksId ||
		override === webMoveDarbinieksId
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

export function isSbStommeSession(scope: {
	organizationId: string;
	workerId: string;
}) {
	return (
		scope.organizationId === SB_STOMME_ORGANIZATION_ID &&
		Boolean(scope.workerId)
	);
}

export function darbinieksInvitation(
	scope: { organizationId: string; language: WorkerLanguage } & (
		| { workerId: string }
		| { userId: string; siteId: string }
	),
	confirmation?: string,
) {
	if (scope.organizationId !== SB_STOMME_ORGANIZATION_ID) return null;
	const config = darbinieksConfig();
	if (!config) return null;
	const { organizationId, language } = scope;
	const manager = "userId" in scope;
	if (manager ? !scope.userId || !scope.siteId : !scope.workerId) return null;
	const token = manager
		? issueWorkFormToken(
				{
					organizationId,
					language,
					workerId: scope.userId,
					siteId: scope.siteId,
					principalKind: "user",
				},
				{ ...config, tokenPrefix: managerTokenPrefix },
			)
		: issueWorkFormToken(
				{ organizationId, language, workerId: scope.workerId, siteId: null },
				config,
			);
	return {
		type: "flow",
		...(confirmation
			? {}
			: {
					header: {
						type: "image",
						image: { link: "https://www.worksrecorded.com/sb-stomme-logo.png" },
					},
				}),
		body: { text: confirmation ?? workerText(language, "workTracking") },
		action: {
			name: "flow",
			parameters: {
				flow_message_version: "3",
				flow_id: config.flowId,
				flow_token: token,
				flow_cta: workerText(language, confirmation ? "openMenu" : "start"),
				flow_action: "data_exchange",
				mode: config.mode,
			},
		},
	};
}
