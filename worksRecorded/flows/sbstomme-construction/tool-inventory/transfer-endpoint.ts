import "server-only";
import { z } from "zod";
import { prisma } from "@/lib/utils/db";
import type { ApprovedWorkerProject } from "../access";
import { pageItem } from "../darbinieks-navigation";
import type { FlowPayload, FlowResult } from "../flow-envelope";
import { InventoryError } from "./data";
import { locationLabel, locationLabels } from "./model";
import {
	listWorkerTransferRequests,
	previewTransferRequest,
	searchTransferTools,
	submitTransferRequest,
} from "./transfer-data";
import {
	transferDestinations,
	transferItemSchema,
	transferStatusLabels,
} from "./transfer-model";

type Scope = {
	organizationId: string;
	workerId: string;
	project: ApprovedWorkerProject;
	nonce: string;
};

const querySchema = z.string().trim().max(80).catch("");
const selectionSchema = z.object({
	tools: z
		.array(z.string().regex(/^[\da-f-]{36}:[1-9]\d{0,8}$/i))
		.min(1)
		.max(10),
	destination: z.enum(transferDestinations),
});

export function toolTransferMenu() {
	return {
		screen: "TOOL_MENU",
		data: {
			title: "Instrumenti",
			choices: [
				pageItem("new-transfer", "Pārvietot instrumentus"),
				pageItem("transfer-history", "Mani pieprasījumi"),
			],
		},
	};
}

function clip(value: string, length: number) {
	return value.length <= length ? value : `${value.slice(0, length - 1)}…`;
}

async function selectTools(scope: Scope, query: string, error?: string) {
	const results = await searchTransferTools(prisma, scope, query);
	return {
		screen: "TOOL_SELECT",
		data: {
			query,
			tools: results.slice(0, 10).map((tool) => ({
				id: `${tool.id}:${tool.revision}`,
				title: clip(tool.name, 30),
				description: clip(
					[tool.model, tool.serialNumber, locationLabel(tool, [scope.project])]
						.filter(Boolean)
						.join(" · "),
					120,
				),
			})),
			destinations: transferDestinations.map((kind) => ({
				id: kind,
				title: clip(
					kind === "project" ? scope.project.name : locationLabels[kind],
					30,
				),
				description: "",
			})),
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
	scope: Scope,
	{ screen, data }: FlowPayload,
): Promise<FlowResult | null> {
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
							return `${when} · ${clip(request.destinationName, 65)}\n${clip(parsed.map(({ name }) => name).join(", "), 110)}\n${transferStatusLabels[request.status]}`;
						})
						.join("\n\n") || "Pārvietošanas pieprasījumu vēl nav.",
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
			const draft = await previewTransferRequest(
				prisma,
				scope,
				selected,
				input.data.destination,
			);
			return {
				screen: "TOOL_REVIEW",
				data: {
					draft_id: draft.id,
					destination: clip(`Galamērķis: ${draft.destinationName}`, 80),
					items: draft.items
						.map(({ name, serialNumber, fromLocation }) =>
							clip(
								[name, serialNumber, fromLocation].filter(Boolean).join(" · "),
								150,
							),
						)
						.join("\n"),
					message: "Pieprasījumu izskatīs vadītājs.",
					can_submit: true,
				},
			};
		} catch (error) {
			if (!(error instanceof InventoryError)) throw error;
			return selectTools(scope, query, error.message);
		}
	}
	if (screen === "TOOL_REVIEW" && data?.choice === "submit") {
		const id = z.string().uuid().safeParse(data.draft_id);
		if (!id.success) return null;
		try {
			const status = await prisma.$transaction((db) =>
				submitTransferRequest(db, scope, id.data),
			);
			return {
				screen: "TOOL_SUBMITTED",
				data: { message: transferStatusLabels[status] },
			};
		} catch (error) {
			if (!(error instanceof InventoryError)) throw error;
			return {
				screen: "TOOL_REVIEW",
				data: {
					draft_id: id.data,
					destination: "Pārbaudiet atlasi",
					items: "Atgriezieties pie instrumentu atlases.",
					message: error.message,
					can_submit: false,
				},
			};
		}
	}
	return null;
}
