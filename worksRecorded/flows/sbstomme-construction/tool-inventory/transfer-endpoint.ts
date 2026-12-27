import "server-only";
import { Prisma } from "@prisma/client";
import { z } from "zod";
import { prisma } from "@/lib/utils/db";
import { pageItem } from "../darbinieks-navigation";
import type { FlowPayload, FlowResult } from "../flow-envelope";
import { InventoryError } from "./data";
import { exchangeInstruments } from "./instrument-endpoint";
import { locationLabel } from "./model";
import { exchangeToolPhotos } from "./photo-endpoint";
import {
	listWorkerTransferRequests,
	searchTransferTools,
	submitTransferRequest,
	type WorkerTransferScope,
} from "./transfer-data";
import { instrumentMenuItems } from "./transfer-flow";
import {
	transferApprovalSummary,
	transferItemSchema,
	transferStatusLabels,
} from "./transfer-model";

import {
	clip,
	legacyTransferDestinationOptions,
	renderTransferPreview,
	transferCountMessage,
} from "./transfer-selection";

const querySchema = z.string().trim().max(80).catch("");
const selectionSchema = z.object({
	tools: z
		.array(z.string().regex(/^[\da-f-]{36}:[1-9]\d{0,8}$/i))
		.min(1)
		.max(10),
	destination: z.string().min(1).max(200),
});

function isTransferWriteConflict(error: unknown) {
	return (
		error instanceof Prisma.PrismaClientKnownRequestError &&
		error.code === "P2034"
	);
}

export function toolTransferMenu(legacy = false) {
	return {
		screen: "TOOL_MENU",
		data: {
			title: "Instrumenti",
			choices: legacy
				? [
						pageItem("capture-photos", "Fotografēt instrumentus"),
						pageItem("new-transfer", "Meklēt instrumentus"),
						pageItem("transfer-history", "Mani pieprasījumi"),
					]
				: instrumentMenuItems,
		},
	};
}

async function selectTools(
	scope: WorkerTransferScope,
	query: string,
	error?: string,
) {
	const results = await searchTransferTools(prisma, scope, query);
	return {
		screen: "TOOL_SELECT",
		data: {
			query,
			tools: results.slice(0, 10).map((tool) => ({
				id: `${tool.id}:${tool.revision}`,
				title: clip(tool.name, 30),
				description: clip(
					[tool.model, tool.serialNumber, locationLabel(tool, scope.projects)]
						.filter(Boolean)
						.join(" · "),
					120,
				),
			})),
			destinations: legacyTransferDestinationOptions(scope),
			message:
				error ??
				(results.length > 10
					? "Parādīti pirmie 10 rezultāti. Precizējiet meklējumu, ja vajadzīgā instrumenta te nav."
					: results.length
						? "Atlasiet instrumentus un galamērķi."
						: "Instrumenti nav atrasti. Atgriezieties un precizējiet meklējumu."),
			has_tools: results.length > 0,
		},
	};
}

export async function exchangeToolTransfer(
	scope: WorkerTransferScope,
	{ screen, data }: FlowPayload,
): Promise<FlowResult | null> {
	if (
		screen &&
		data &&
		([
			"TOOL_ADD",
			"TOOL_MOVE",
			"TOOL_REGISTER",
			"TOOL_APPROVER",
			"TOOL_CHECK",
		].includes(screen) ||
			(screen === "TOOL_MENU" &&
				(data.choice === "move-tools" || data.choice === "register-tool")))
	)
		return exchangeInstruments(scope, screen, data);
	if (
		screen?.startsWith("TOOL_PHOTO_") ||
		(screen === "TOOL_MENU" &&
			(data?.choice === "capture-photos" || data?.choice === "photo-batches"))
	) {
		return exchangeToolPhotos(scope, { action: "data_exchange", screen, data });
	}
	if (screen === "TOOL_MENU" && data?.choice === "new-transfer")
		return { screen: "TOOL_SEARCH", data: {} };
	if (screen === "TOOL_MENU" && data?.choice === "transfer-history") {
		const requests = await listWorkerTransferRequests(prisma, scope);
		return {
			screen: "TOOL_REQUESTS",
			data: {
				message:
					requests
						.map((request) => {
							const parsed = z.array(transferItemSchema).parse(request.items);
							const when = request.submittedAt?.toLocaleDateString("lv-LV", {
								timeZone: "Europe/Riga",
							});
							return [
								`${when} · ${parsed[0]?.registration ? "Pievienot" : "Pārvietot"} · ${clip(request.destinationName, 65)}`,
								clip(parsed.map(({ name }) => name).join(", "), 110),
								transferStatusLabels[request.status],
								request.status === "approved"
									? transferApprovalSummary(parsed)
									: null,
							]
								.filter(Boolean)
								.join("\n");
						})
						.join("\n\n") || "Pieprasījumu vēl nav.",
			},
		};
	}
	if (screen === "TOOL_SEARCH" && data?.choice === "search")
		return selectTools(scope, querySchema.parse(data.query ?? ""));
	if (screen === "TOOL_SELECT" && data?.choice === "preview") {
		const query = querySchema.parse(data.query ?? "");
		const input = selectionSchema.safeParse(data);
		if (!input.success)
			return selectTools(scope, query, "Atlasiet instrumentus un galamērķi.");
		const selected = input.data.tools.map((value) => {
			const [id, revision] = value.split(":");
			return { id, revision: Number(revision) };
		});
		if (!selected.every(({ id }) => z.string().uuid().safeParse(id).success))
			return selectTools(scope, query, "Atlasiet instrumentus vēlreiz.");
		try {
			return await renderTransferPreview(
				scope,
				selected,
				input.data.destination,
			);
		} catch (error) {
			if (!(error instanceof InventoryError)) throw error;
			return selectTools(scope, query, error.message);
		}
	}
	if (screen === "TOOL_REVIEW" && data?.choice === "submit") {
		const id = z.string().uuid().safeParse(data.draft_id);
		if (!id.success) return null;
		const submit = () =>
			prisma.$transaction((db) => submitTransferRequest(db, scope, id.data), {
				isolationLevel: "Serializable",
			});
		try {
			const { status, counts, destinationName } = await submit().catch(
				(error: unknown) => {
					if (isTransferWriteConflict(error)) return submit();
					throw error;
				},
			);
			const message = transferCountMessage(counts);
			if (status === "draft")
				return {
					screen: "TOOL_REVIEW",
					data: {
						draft_id: id.data,
						destination: clip(`Pārvietot: ${destinationName}`, 80),
						items: "Pārvietošanai nav atlasāmu instrumentu.",
						message,
						can_submit: false,
					},
				};
			return {
				screen: "TOOL_SUBMITTED",
				data: {
					message: `${
						counts.requested === counts.selected
							? `Instrumenti pieprasījumā: ${counts.requested}.`
							: message
					}\n${transferStatusLabels[status]}.`,
				},
			};
		} catch (error) {
			const retry = isTransferWriteConflict(error);
			if (!retry && !(error instanceof InventoryError)) throw error;
			return {
				screen: "TOOL_REVIEW",
				data: {
					draft_id: id.data,
					destination: "Pārbaudiet atlasi",
					items: retry ? "" : "Atgriezieties pie instrumentu atlases.",
					message:
						error instanceof InventoryError
							? error.message
							: "Pieprasījumu saraksts ir mainījies. Mēģiniet iesniegt vēlreiz.",
					can_submit: retry,
				},
			};
		}
	}
	return null;
}
