import "server-only";
import { Prisma } from "@prisma/client";
import { toolsDarbinieksId, unifiedDarbinieksId } from "../darbinieks-session";
import type { FlowPayload, FlowResult } from "../flow-envelope";
import { InventoryError } from "./data";
import { exchangeInstruments } from "./instrument-endpoint";
import { confirmManagerMove, managerScope } from "./manager-tools";
import { instrumentMenuItems } from "./transfer-flow";

function nativeMove(flowId: string) {
	return flowId === toolsDarbinieksId || flowId === unifiedDarbinieksId;
}

export function toolMenu(flowId: string) {
	return {
		screen: "TOOL_MENU",
		data: {
			title: "Instrumenti",
			...(nativeMove(flowId) ? { choices: instrumentMenuItems } : {}),
		},
	};
}

export async function exchangeManagerTools(
	payload: FlowPayload,
	root: Parameters<typeof managerScope>[0],
	config: Parameters<typeof managerScope>[1],
): Promise<FlowResult | null> {
	const scope = await managerScope(root, config);
	if (!scope) return null;
	const { screen, data, action } = payload;
	if (action === "INIT" || action === "BACK") return toolMenu(config.flowId);
	if (action !== "data_exchange" || !screen || !data) return null;
	if (!nativeMove(config.flowId)) {
		return exchangeInstruments(scope, screen, data, { registrationOnly: true });
	}
	if (screen === "TOOL_REVIEW" && data.choice === "submit") {
		try {
			return await confirmManagerMove(scope, data.draft_id);
		} catch (error) {
			if (
				!(error instanceof InventoryError) &&
				!(
					error instanceof Prisma.PrismaClientKnownRequestError &&
					error.code === "P2034"
				)
			)
				throw error;
			return {
				status: 427,
				body: JSON.stringify({
					error_msg:
						error instanceof InventoryError
							? error.message
							: "Instrumentu saraksts ir mainījies. Atveriet to vēlreiz.",
				}),
			};
		}
	}
	if (
		![
			"TOOL_MENU",
			"TOOL_MOVE",
			"TOOL_CHECK",
			"TOOL_ADD",
			"TOOL_REGISTER",
		].includes(screen)
	)
		return null;
	if (
		screen === "TOOL_MENU" &&
		!["register-tool", "move-tools"].includes(String(data.choice))
	)
		return null;
	return exchangeInstruments(scope, screen, data);
}
