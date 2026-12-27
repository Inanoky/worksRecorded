import "server-only";
import type { Prisma } from "@prisma/client";
import { z } from "zod";
import { SB_STOMME_ORGANIZATION_ID } from "@/flows/default-construction/sb-stomme-inline-plan/model";
import { prisma } from "@/lib/utils/db";
import { approvedActor } from "../access";
import {
	darbinieksConfig,
	managerTokenPrefix,
	toolsDarbinieksId,
	unifiedDarbinieksId,
	webMoveDarbinieksId,
} from "../darbinieks-session";
import {
	downloadWorkFormPhoto,
	workFormPhotoSchema,
} from "../work-form-photos";
import { issueWorkFormToken, readWorkFormToken } from "../work-form-token";
import {
	bulkEditInventory,
	type InventoryActor,
	InventoryError,
	saveInventoryTool,
} from "./data";
import { prepareInventoryPhoto, type ToolPhotoData } from "./inventory-photo";
import {
	locationLabel,
	locationLabels,
	toolBulkEditSchema,
	toolEditSchema,
} from "./model";
import { checkSerial, type registrationFields } from "./registration";
import type {
	TransferTarget,
	TransferTool,
	WorkerTransferScope,
} from "./transfer-data";
import { transferToolLimit } from "./transfer-model";
import {
	clip,
	resolveTarget,
	transferDestinationOptions,
} from "./transfer-selection";

export function managerToolsConfig() {
	const config = darbinieksConfig();
	return config && { ...config, tokenPrefix: managerTokenPrefix };
}

export type ManagerContext = {
	separateInstrumentPhoto: boolean;
	actor: InventoryActor;
	siteId: string;
	confirmation: NonNullable<ReturnType<typeof managerToolsConfig>>;
};

export async function readManagerActor(
	db: Prisma.TransactionClient,
	organizationId: string,
	siteId: string,
	userId: string,
) {
	if (organizationId !== SB_STOMME_ORGANIZATION_ID) return null;
	const access = await approvedActor(
		db,
		siteId,
		{ kind: "user", id: userId },
		organizationId,
	);
	if (
		!access ||
		access.organizationId !== organizationId ||
		(access.actor.role !== "project_manager" && access.actor.role !== "foreman")
	)
		return null;
	const user = await db.user.findFirst({
		where: { id: userId, organizationId, status: "active" },
		select: { firstName: true, lastName: true, email: true },
	});
	if (!user) return null;
	return {
		organizationId,
		userId,
		name:
			[user.firstName, user.lastName].filter(Boolean).join(" ") ||
			user.email ||
			"Vadītājs",
	};
}

export async function managerScope(
	root: NonNullable<ReturnType<typeof readWorkFormToken>>,
	config: NonNullable<ReturnType<typeof darbinieksConfig>>,
) {
	if (config.tokenPrefix !== managerTokenPrefix || !root.siteId || root.edit)
		return null;
	const { organizationId, siteId, workerId: userId, nonce } = root;
	const actor = await readManagerActor(prisma, organizationId, siteId, userId);
	if (!actor) return null;
	const sites = await prisma.site.findMany({
		where: { organizationId },
		select: { id: true, name: true },
		orderBy: [{ name: "asc" }, { id: "asc" }],
	});
	if (!sites.some((s) => s.id === siteId)) return null;
	const projects = sites.map((site) => ({ ...site, language: "lv" as const }));
	return {
		organizationId,
		workerId: `user:${userId}`,
		projects,
		nonce,
		manager: {
			separateInstrumentPhoto: ![
				toolsDarbinieksId,
				unifiedDarbinieksId,
				webMoveDarbinieksId,
			].includes(config.flowId),
			siteId,
			actor,
			confirmation: {
				...config,
				flowId: `${config.flowId}.${nonce}.move`,
			},
		},
	};
}

async function currentActor(
	db: Prisma.TransactionClient,
	manager: ManagerContext,
) {
	const actor = await readManagerActor(
		db,
		manager.actor.organizationId,
		manager.siteId,
		manager.actor.userId,
	);
	if (!actor) throw new InventoryError(403, "Nav piekļuves instrumentiem.");
	return actor;
}

const instrumentPhotos = z.array(workFormPhotoSchema).max(1);

export async function readRegistrationPhoto(input: unknown) {
	const photos = instrumentPhotos.safeParse(input ?? []);
	if (!photos.success)
		throw new InventoryError(400, "Izvēlieties vienu instrumenta foto.");
	if (!photos.data.length) return undefined;
	try {
		const { bytes } = await downloadWorkFormPhoto(
			photos.data[0],
			AbortSignal.timeout(3500),
		);
		return await prepareInventoryPhoto(bytes);
	} catch {
		throw new InventoryError(
			400,
			"Neizdevās nolasīt instrumenta foto. Mēģiniet vēlreiz vai atgriezieties un izvēlieties citu foto.",
		);
	}
}

export async function registerManagerTool(
	db: Prisma.TransactionClient,
	manager: ManagerContext,
	target: TransferTarget,
	values: z.infer<typeof registrationFields>,
	photo?: ToolPhotoData,
) {
	const actor = await currentActor(db, manager);
	await checkSerial(db, actor.organizationId, values.serial);
	const input = toolEditSchema.parse({
		name: values.name,
		manufacturer: values.manufacturer,
		model: values.model,
		serialNumber: values.serial,
		locationKind: target.kind,
		locationSiteId: target.kind === "project" ? target.project.id : null,
		locationName: null,
		owner: null,
		purchaseDate: null,
		warrantyUntil: null,
		responsiblePerson: null,
	});
	await saveInventoryTool(db, actor, input, undefined, photo);
}

export function previewManagerMove(
	scope: WorkerTransferScope,
	manager: ManagerContext,
	tools: TransferTool[],
	destination: string,
) {
	const target =
		transferDestinationOptions(scope).some((d) => d.id === destination) &&
		resolveTarget(
			scope,
			destination === "warehouse" || destination === "repair"
				? `${destination}:${manager.siteId}`
				: destination,
		);
	if (!target)
		throw new InventoryError(
			400,
			"Izvēlieties objektu, noliktavu vai remontu.",
		);
	const moving = tools.filter(
		(t) =>
			t.locationKind !== target.kind ||
			(target.kind === "project" && t.locationSiteId !== target.project.id),
	);
	const to =
		target.kind === "project"
			? target.project.name
			: locationLabels[target.kind];
	const draft_id = moving.length
		? issueWorkFormToken(
				{
					organizationId: scope.organizationId,
					workerId: manager.actor.userId,
					siteId: manager.siteId,
					edit: {
						id: destination,
						revision: JSON.stringify(moving.map((t) => [t.id, t.revision])),
					},
				},
				manager.confirmation,
			)
		: "";
	return {
		screen: "TOOL_REVIEW",
		data: {
			draft_id,
			destination: clip(`Pārvietot uz ${to}`, 80),
			items: (moving.length ? moving : tools)
				.map((t) =>
					clip(
						[t.name, t.serialNumber, locationLabel(t, scope.projects)]
							.filter(Boolean)
							.join(" · "),
						105,
					),
				)
				.join("\n"),
			message: moving.length
				? "Pēc apstiprināšanas instrumenti tiks pārvietoti uzreiz." +
					(moving.length < tools.length
						? ` Jau galamērķī: ${tools.length - moving.length}.`
						: "")
				: "Visi atlasītie instrumenti jau ir galamērķī.",
			can_submit: !!moving.length,
		},
	};
}

const selection = z
	.array(z.tuple([z.string().uuid(), z.number().int().positive()]))
	.min(1)
	.max(transferToolLimit);
export async function confirmManagerMove(
	scope: NonNullable<Awaited<ReturnType<typeof managerScope>>>,
	token: unknown,
) {
	const { manager } = scope;
	const signed =
		typeof token === "string" && readWorkFormToken(token, manager.confirmation);
	if (
		!signed ||
		!signed.edit ||
		signed.siteId !== manager.siteId ||
		signed.workerId !== manager.actor.userId ||
		signed.organizationId !== scope.organizationId
	)
		return null;
	const destination = signed.edit.id;
	if (!transferDestinationOptions(scope).some((d) => d.id === destination))
		return null;
	const project = destination.startsWith("project:");
	const tools = selection
		.parse(JSON.parse(signed.edit.revision))
		.map(([id, revision]) => ({ id, revision }));
	const edit = toolBulkEditSchema.parse({
		action: "bulk",
		tools,
		changes: {
			location: {
				locationKind: project ? "project" : destination,
				locationSiteId: project ? destination.slice("project:".length) : null,
				locationName: null,
			},
		},
	});
	const result = await prisma.$transaction(
		async (db) => {
			const actor = await currentActor(db, manager);
			return bulkEditInventory(db, actor, edit);
		},
		{ isolationLevel: "Serializable" },
	);
	return {
		screen: "TOOL_SUBMITTED",
		data: { message: `Pārvietoti instrumenti: ${result.moved}.` },
	};
}
