import "server-only";
import { z } from "zod";
import { prisma } from "@/lib/utils/db";
import { InventoryError } from "./data";
import { locationLabels } from "./model";
import {
	previewTransferRequest,
	type TransferTarget,
	type WorkerTransferScope,
} from "./transfer-data";
import { type TransferCounts, transferDestinations } from "./transfer-model";

export function clip(value: string, length: number) {
	return value.length <= length ? value : `${value.slice(0, length - 1)}…`;
}

export function transferCountMessage(counts: TransferCounts) {
	return [
		`Instrumenti pieprasījumā: ${counts.requested} no ${counts.selected}.`,
		counts.alreadyThere ? `Jau galamērķī: ${counts.alreadyThere}.` : "",
		counts.pending
			? `Jau gaida apstiprinājumu citā pieprasījumā: ${counts.pending}.`
			: "",
	]
		.filter(Boolean)
		.join("\n");
}

export function legacyTransferDestinationOptions(scope: WorkerTransferScope) {
	const multiple = scope.projects.length > 1;
	return scope.projects.flatMap((project) =>
		transferDestinations.map((kind) => ({
			id: multiple ? `${kind}:${project.id}` : kind,
			title: clip(
				kind === "project"
					? project.name
					: multiple
						? `${locationLabels[kind]} · ${project.name}`
						: locationLabels[kind],
				30,
			),
			description: multiple
				? clip(`Apstiprina objekts: ${project.name}`, 120)
				: "",
		})),
	);
}

export function approvalOptions(scope: WorkerTransferScope) {
	return scope.projects.map(({ id, name }) => ({
		id,
		title: clip(name, 30),
		description: name.length > 30 ? clip(name, 120) : "",
	}));
}
export function transferDestinationOptions(scope: WorkerTransferScope) {
	return [
		...approvalOptions(scope).map((project) => ({
			...project,
			id: "project:" + project.id,
		})),
		...(["warehouse", "repair"] as const).map((kind) => ({
			id: kind,
			title: locationLabels[kind],
			description: "",
		})),
	];
}

export function resolveTarget(
	scope: WorkerTransferScope,
	value: string,
): TransferTarget | null {
	const separator = value.indexOf(":");
	const kind = z
		.enum(transferDestinations)
		.safeParse(separator < 0 ? value : value.slice(0, separator));
	const project =
		separator < 0
			? scope.projects.length === 1
				? scope.projects[0]
				: undefined
			: scope.projects.find(({ id }) => id === value.slice(separator + 1));
	return kind.success && project ? { kind: kind.data, project } : null;
}

export async function renderTransferPreview(
	scope: WorkerTransferScope,
	tools: { id: string; revision: number }[],
	destination: string,
) {
	const target = resolveTarget(scope, destination);
	if (!target)
		throw new InventoryError(
			400,
			"Izvēlieties galamērķi no saviem apstiprinātajiem objektiem.",
		);
	const draft = await previewTransferRequest(prisma, scope, tools, target);
	const message = transferCountMessage(draft.counts);
	return {
		screen: "TOOL_REVIEW",
		data: {
			draft_id: draft.id ?? "",
			destination: clip(`Pārvietot: ${draft.destinationName}`, 80),
			items:
				draft.items
					.map(({ name, serialNumber, fromLocation }) =>
						clip(
							[name, serialNumber, fromLocation].filter(Boolean).join(" · "),
							150,
						),
					)
					.join("\n") || "Pārvietošanai nav atlasāmu instrumentu.",
			message: draft.id
				? `${message}\nPieprasījumu izskatīs objekta “${target.project.name}” vadītājs.`
				: message,
			can_submit: Boolean(draft.id),
		},
	};
}
