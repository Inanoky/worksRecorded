import "server-only";
import type { Prisma } from "@prisma/client";
import { z } from "zod";
import { SB_STOMME_ORGANIZATION_ID } from "@/flows/default-construction/sb-stomme-inline-plan/model";
import { organizationWorkerWhere } from "@/lib/flows/worker-organization-scope";
import {
	listSbStommeWorkerProjects,
	readApprovedProjectActor,
	type SbStommeWorkerProject,
} from "../access";
import { readSbStommeOwnerAccess } from "../owner-access";
import { bulkEditInventory, type InventoryActor, InventoryError } from "./data";
import type { ManagerContext } from "./manager-tools";
import { locationLabel } from "./model";
import { photoSerialKey } from "./photo-model";
import { approveRegistration } from "./registration";
import {
	type TransferDecision,
	type TransferDestination,
	type TransferItem,
	toolDropdownLimit,
	transferDestinations,
	transferItemSchema,
	transferToolLimit,
} from "./transfer-model";

type Db = Prisma.TransactionClient;
type ToolVisibility = {
	organizationId: string;
	projects: SbStommeWorkerProject[];
};
export type WorkerTransferScope = ToolVisibility & {
	manager?: ManagerContext;
	workerId: string;
	nonce: string;
};

export type TransferTarget = {
	kind: TransferDestination;
	project: SbStommeWorkerProject;
};

const toolFields = {
	id: true,
	revision: true,
	name: true,
	model: true,
	manufacturer: true,
	serialNumber: true,
	locationKind: true,
	locationSiteId: true,
	locationName: true,
} satisfies Prisma.SbStommeToolSelect;

const requestFields = {
	id: true,
	status: true,
	items: true,
	workerName: true,
	destinationName: true,
	submittedAt: true,
	decidedAt: true,
	decidedByName: true,
} satisfies Prisma.SbStommeToolTransferRequestSelect;

function visibleTools(
	{ organizationId, projects }: ToolVisibility,
	includeWrittenOff = false,
) {
	const active = {
		writtenOffAt: null,
		OR: [
			{
				locationKind: "project",
				locationSiteId: { in: projects.map(({ id }) => id) },
			},
			{
				locationKind: {
					in:
						organizationId === SB_STOMME_ORGANIZATION_ID
							? ["warehouse", "repair", "unknown", "unmapped"]
							: ["warehouse", "repair"],
				},
				locationSiteId: null,
			},
		],
	} satisfies Prisma.SbStommeToolWhereInput;
	return includeWrittenOff
		? ({
				organizationId,
				OR: [active, { writtenOffAt: { not: null } }],
			} satisfies Prisma.SbStommeToolWhereInput)
		: { organizationId, ...active };
}

function workerRequests({
	organizationId,
	workerId,
	projects,
}: WorkerTransferScope) {
	return {
		organizationId,
		workerId,
		siteId: { in: projects.map(({ id }) => id) },
	};
}

function location({ project, kind }: TransferTarget) {
	return {
		locationKind: kind,
		locationSiteId: kind === "project" ? project.id : null,
		locationName: kind === "project" ? project.name : null,
	};
}

export function searchTransferTools(
	db: Db,
	scope: WorkerTransferScope,
	query: string,
	page?: number,
) {
	const term = query.replace(/[\\%_]/g, "\\$&");
	return db.sbStommeTool.findMany({
		where: {
			AND: [
				visibleTools(scope),
				{
					OR: [
						{ name: { contains: term, mode: "insensitive" } },
						{ serialNumber: { contains: term, mode: "insensitive" } },
						{ model: { contains: term, mode: "insensitive" } },
					],
				},
			],
		},
		select: toolFields,
		orderBy: [{ name: "asc" }, { id: "asc" }],
		take: page === undefined ? 11 : toolDropdownLimit + 1,
		skip: page === undefined ? undefined : page * toolDropdownLimit,
	});
}

export async function matchTransferSerials(
	db: Db,
	scope: WorkerTransferScope,
	serials: (string | null)[],
) {
	const keys = serials.map(photoSerialKey);
	const wanted = new Set(keys);
	if (!keys.some(Boolean)) return keys.map(() => []);
	const results = await db.sbStommeTool.findMany({
		where: { ...visibleTools(scope), serialNumber: { not: null } },
		select: toolFields,
		orderBy: [{ name: "asc" }, { id: "asc" }],
	});
	const matches = new Map<string, typeof results>();
	for (const result of results) {
		const key = photoSerialKey(result.serialNumber);
		if (!key || !wanted.has(key)) continue;
		const existing = matches.get(key) ?? [];
		existing.push(result);
		matches.set(key, existing);
	}
	return keys.map((key) => (key ? (matches.get(key) ?? []) : []));
}

const selectionSchema = z
	.array(
		z.object({ id: z.string().uuid(), revision: z.number().int().positive() }),
	)
	.min(1)
	.max(transferToolLimit);
const itemsSchema = z.array(transferItemSchema).min(1).max(transferToolLimit);
export type TransferTool = Awaited<
	ReturnType<typeof readTransferTools>
>[number];

function staleRequest() {
	return new InventoryError(
		409,
		"Instrumentu dati ir mainīti. Meklējiet instrumentus vēlreiz.",
	);
}

export async function readTransferTools(
	db: Db,
	scope: ToolVisibility,
	ids: string[],
	includeWrittenOff = false,
) {
	const tools = await db.sbStommeTool.findMany({
		where: {
			...visibleTools(scope, includeWrittenOff),
			id: { in: [...new Set(ids)] },
		},
		select: { ...toolFields, writtenOffAt: true },
		orderBy: [{ name: "asc" }, { id: "asc" }],
	});
	if (tools.length !== ids.length) throw staleRequest();
	return tools;
}

async function currentRequestSelection(
	db: Db,
	scope: ToolVisibility,
	items: TransferItem[],
	tools: TransferTool[],
	requestCreatedAt: Date,
) {
	const byId = new Map(items.map((item) => [item.id, item]));
	const newerRevisions = new Map<string, number>();
	const legacyChanges = new Map<string, number>();
	for (const tool of tools) {
		const item = byId.get(tool.id);
		if (!item) throw staleRequest();
		if (item.revision !== tool.revision)
			newerRevisions.set(tool.id, tool.revision - item.revision);
		const snapshot = item.snapshot;
		if (!snapshot) {
			if (item.revision !== tool.revision) {
				if (
					!item.serialNumber ||
					!/[a-z0-9]/i.test(item.serialNumber) ||
					item.name !== tool.name ||
					item.serialNumber !== tool.serialNumber ||
					item.fromLocation !== locationLabel(tool, scope.projects)
				)
					throw staleRequest();
				legacyChanges.set(tool.id, tool.revision - item.revision);
			}
			continue;
		}
		if (
			item.name !== tool.name ||
			item.serialNumber !== tool.serialNumber ||
			snapshot.model !== tool.model ||
			snapshot.manufacturer !== tool.manufacturer ||
			snapshot.locationKind !== tool.locationKind ||
			snapshot.locationSiteId !== tool.locationSiteId ||
			(tool.locationKind === "unmapped" &&
				item.fromLocation !== locationLabel(tool, scope.projects))
		)
			throw new InventoryError(
				409,
				"Instrumenta identifikācija vai atrašanās vieta ir mainīta. Pārskatiet instrumentu un iesniedziet jaunu pieprasījumu.",
			);
	}
	if (newerRevisions.size) {
		const createdAt = { gte: requestCreatedAt };
		const [moves, assignments] = await Promise.all([
			db.sbStommeToolMovement.findFirst({
				where: { toolId: { in: [...newerRevisions.keys()] }, createdAt },
				select: { id: true },
			}),
			legacyChanges.size
				? db.sbStommeToolAssignment.groupBy({
						by: ["toolId"],
						where: { toolId: { in: [...legacyChanges.keys()] }, createdAt },
						_count: { _all: true },
					})
				: [],
		]);
		if (moves) throw staleRequest();
		if (
			assignments.length !== legacyChanges.size ||
			assignments.some(
				({ toolId, _count }) => legacyChanges.get(toolId) !== _count._all,
			)
		)
			throw new InventoryError(
				409,
				"Vecā pieprasījuma dati ir mainīti. Lūdziet darbiniekam iesniegt jaunu pieprasījumu.",
			);
	}
	return tools.map(({ id, revision }) => ({ id, revision }));
}

function toolsToMove(
	tools: TransferTool[],
	kind: TransferDestination,
	siteId: string,
) {
	return tools.filter(
		(tool) =>
			tool.locationKind !== kind ||
			(kind === "project" && tool.locationSiteId !== siteId),
	);
}

async function availableTransferTools(
	db: Db,
	organizationId: string,
	tools: TransferTool[],
	kind: TransferDestination,
	siteId: string,
) {
	const moving = toolsToMove(tools, kind, siteId);
	const pending = moving.length
		? await db.sbStommeToolTransferRequest.findMany({
				where: {
					organizationId,
					status: "pending",
					OR: moving.map(({ id }) => ({ items: { array_contains: [{ id }] } })),
				},
				select: { items: true },
			})
		: [];
	const pendingIds = new Set(
		pending.flatMap(({ items }) =>
			itemsSchema.parse(items).map(({ id }) => id),
		),
	);
	const available = moving.filter(({ id }) => !pendingIds.has(id));
	return {
		available,
		counts: {
			selected: tools.length,
			requested: available.length,
			alreadyThere: tools.length - moving.length,
			pending: moving.length - available.length,
		},
	};
}

export async function previewTransferRequest(
	db: Db,
	scope: WorkerTransferScope,
	selected: z.infer<typeof selectionSchema>,
	target: TransferTarget,
) {
	const selection = selectionSchema.parse(selected);
	const [tools, worker] = await Promise.all([
		readTransferTools(
			db,
			scope,
			selection.map(({ id }) => id),
		),
		db.workers.findFirst({
			where: {
				id: scope.workerId,
				...organizationWorkerWhere(scope.organizationId),
			},
			select: { name: true, surname: true },
		}),
	]);
	if (!worker) throw new InventoryError(403, "Nav piekļuves instrumentiem.");
	const revisions = new Map(
		selection.map(({ id, revision }) => [id, revision]),
	);
	if (tools.some(({ id, revision }) => revisions.get(id) !== revision))
		throw staleRequest();
	const { available, counts } = await availableTransferTools(
		db,
		scope.organizationId,
		tools,
		target.kind,
		target.project.id,
	);
	const destinationName = locationLabel(location(target));
	const items = available.map(
		({ id, revision, name, serialNumber, ...tool }) => ({
			id,
			revision,
			name,
			serialNumber,
			fromLocation: locationLabel(tool, scope.projects),
			snapshot: {
				model: tool.model,
				manufacturer: tool.manufacturer,
				locationKind: tool.locationKind,
				locationSiteId: tool.locationSiteId,
			},
		}),
	);
	if (!items.length) return { id: null, destinationName, items, counts };
	return db.sbStommeToolTransferRequest
		.create({
			data: {
				organizationId: scope.organizationId,
				workerId: scope.workerId,
				siteId: target.project.id,
				workerName:
					[worker.name, worker.surname].filter(Boolean).join(" ") ||
					"Darbinieks",
				sessionNonce: scope.nonce,
				items,
				destinationKind: target.kind,
				destinationName,
			},
			select: { id: true, destinationName: true },
		})
		.then((request) => ({ ...request, items, counts }));
}

export async function submitTransferRequest(
	db: Db,
	scope: WorkerTransferScope,
	id: string,
) {
	const where = { ...workerRequests(scope), id, sessionNonce: scope.nonce };
	const draft = await db.sbStommeToolTransferRequest.findFirst({
		where,
		select: {
			status: true,
			items: true,
			createdAt: true,
			siteId: true,
			destinationKind: true,
			destinationName: true,
		},
	});
	if (!draft)
		throw new InventoryError(404, "Pārvietošanas pieprasījums nav atrasts.");
	const entries = itemsSchema.parse(draft.items);
	if (entries.some((item) => item.registration)) throw staleRequest();
	const countsAtSubmission = {
		selected: entries.length,
		requested: entries.length,
		alreadyThere: 0,
		pending: 0,
	};
	if (draft.status !== "draft")
		return {
			status: draft.status,
			destinationName: draft.destinationName,
			counts: countsAtSubmission,
		};
	const tools = await readTransferTools(
		db,
		scope,
		entries.map(({ id }) => id),
	);
	const { available, counts } = await availableTransferTools(
		db,
		scope.organizationId,
		tools,
		z.enum(transferDestinations).parse(draft.destinationKind),
		draft.siteId,
	);
	if (!available.length)
		return {
			status: draft.status,
			destinationName: draft.destinationName,
			counts,
		};
	const availableIds = new Set(available.map(({ id }) => id));
	const items = entries.filter(({ id }) => availableIds.has(id));
	await currentRequestSelection(db, scope, items, available, draft.createdAt);
	const submitted = await db.sbStommeToolTransferRequest.updateMany({
		where: { ...where, status: "draft" },
		data: { status: "pending", submittedAt: new Date(), items },
	});
	if (!submitted.count) {
		const latest = await db.sbStommeToolTransferRequest.findFirst({
			where,
			select: { status: true, items: true },
		});
		if (!latest || latest.status === "draft") throw staleRequest();
		const count = itemsSchema.parse(latest.items).length;
		return {
			status: latest.status,
			destinationName: draft.destinationName,
			counts: {
				selected: count,
				requested: count,
				alreadyThere: 0,
				pending: 0,
			},
		};
	}
	return {
		status: "pending" as const,
		destinationName: draft.destinationName,
		counts,
	};
}

export function listWorkerTransferRequests(db: Db, scope: WorkerTransferScope) {
	return db.sbStommeToolTransferRequest.findMany({
		where: { ...workerRequests(scope), status: { not: "draft" } },
		select: {
			id: true,
			destinationName: true,
			status: true,
			submittedAt: true,
			items: true,
		},
		orderBy: [{ submittedAt: "desc" }, { id: "desc" }],
		take: 10,
	});
}

export async function canReviewToolTransfers(
	db: Db,
	actor: InventoryActor,
	siteId: string,
) {
	const access = await readApprovedProjectActor(
		db,
		siteId,
		actor.organizationId,
		{
			kind: "user",
			id: actor.userId,
		},
	);
	return (
		Boolean(access && access.actor.role !== "worker") ||
		Boolean(
			await readSbStommeOwnerAccess(db, actor.userId, actor.organizationId),
		)
	);
}

async function requireReviewer(db: Db, actor: InventoryActor, siteId: string) {
	if (!(await canReviewToolTransfers(db, actor, siteId)))
		throw new InventoryError(
			403,
			"Nav tiesību apstiprināt pārvietošanas pieprasījumus.",
		);
}

export async function listTransferRequests(
	db: Db,
	actor: InventoryActor,
	siteId: string,
) {
	await requireReviewer(db, actor, siteId);
	const where = { organizationId: actor.organizationId, siteId };
	const [pending, recent] = await Promise.all([
		db.sbStommeToolTransferRequest.findMany({
			where: { ...where, status: "pending" },
			select: requestFields,
			orderBy: [{ submittedAt: "asc" }, { id: "asc" }],
			take: 50,
		}),
		db.sbStommeToolTransferRequest.findMany({
			where: { ...where, status: { in: ["approved", "declined"] } },
			select: requestFields,
			orderBy: [{ decidedAt: "desc" }, { id: "desc" }],
			take: 10,
		}),
	]);
	return [...pending, ...recent].map((request) => ({
		...request,
		items: itemsSchema.parse(request.items),
	}));
}

export async function decideTransferRequest(
	db: Db,
	actor: InventoryActor,
	siteId: string,
	{ requestId, decision }: TransferDecision,
) {
	await requireReviewer(db, actor, siteId);
	const where = { id: requestId, organizationId: actor.organizationId, siteId };
	const request = await db.sbStommeToolTransferRequest.findFirst({
		where: { ...where, status: { not: "draft" } },
	});
	if (!request)
		throw new InventoryError(404, "Pārvietošanas pieprasījums nav atrasts.");
	if (request.status === decision) return { status: decision };
	if (request.status !== "pending")
		throw new InventoryError(409, "Pieprasījums jau ir izskatīts.");
	let registered: TransferItem | undefined;
	let move:
		| {
				tools: z.infer<typeof selectionSchema>;
				destination: TransferDestination;
				items: TransferItem[];
		  }
		| undefined;
	if (decision === "approved") {
		const projects = await listSbStommeWorkerProjects(
			db,
			actor.organizationId,
			request.workerId,
		);
		if (!projects.some((project) => project.id === siteId))
			throw new InventoryError(
				409,
				"Darbiniekam vairs nav piekļuves šim objektam.",
			);
		const scope = { organizationId: actor.organizationId, projects };
		const destination = z
			.enum(transferDestinations)
			.parse(request.destinationKind);
		const items = itemsSchema.parse(request.items);
		if (items.length === 1 && items[0].registration) {
			await approveRegistration(
				db,
				actor,
				siteId,
				request.id,
				destination,
				items[0],
			);
			registered = { ...items[0], outcome: "registered" };
		} else {
			const current = await readTransferTools(
				db,
				scope,
				items.map(({ id }) => id),
				true,
			);
			const moving = toolsToMove(
				current.filter(({ writtenOffAt }) => !writtenOffAt),
				destination,
				siteId,
			);
			const tools = await currentRequestSelection(
				db,
				scope,
				items,
				moving,
				request.createdAt,
			);
			const movingIds = new Set(tools.map(({ id }) => id));
			const writtenOffIds = new Set(
				current.filter(({ writtenOffAt }) => writtenOffAt).map(({ id }) => id),
			);
			move = {
				tools,
				destination,
				items: items.map((item) => ({
					...item,
					outcome: writtenOffIds.has(item.id)
						? "written_off"
						: movingIds.has(item.id)
							? "moved"
							: "already_at_destination",
				})),
			};
		}
	}
	const updated = await db.sbStommeToolTransferRequest.updateMany({
		where: { ...where, status: "pending" },
		data: {
			status: decision,
			decidedAt: new Date(),
			decidedByUserId: actor.userId,
			decidedByName: actor.name,
			...(registered
				? { items: [registered] }
				: move
					? { items: move.items }
					: {}),
		},
	});
	if (!updated.count)
		throw new InventoryError(409, "Pieprasījums jau ir izskatīts.");
	if (move?.tools.length) {
		await bulkEditInventory(
			db,
			actor,
			{
				action: "bulk",
				tools: move.tools,
				changes: {
					location: {
						locationKind: move.destination,
						locationSiteId: move.destination === "project" ? siteId : null,
						locationName: null,
					},
				},
			},
			{ transferRequestId: request.id },
		);
	}
	return { status: decision };
}
