import "server-only";
import type { Prisma } from "@prisma/client";
import { z } from "zod";
import { organizationWorkerWhere } from "@/lib/flows/worker-organization-scope";
import {
	listSbStommeWorkerProjects,
	readApprovedProjectActor,
	type SbStommeWorkerProject,
} from "../access";
import { readSbStommeOwnerAccess } from "../owner-access";
import { bulkEditInventory, type InventoryActor, InventoryError } from "./data";
import { locationLabel, serialKey } from "./model";
import { normalizePhotoSerial } from "./photo-model";
import {
	type TransferDecision,
	type TransferDestination,
	type TransferItem,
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

function visibleTools({ organizationId, projects }: ToolVisibility) {
	return {
		organizationId,
		writtenOffAt: null,
		OR: [
			{
				locationKind: "project",
				locationSiteId: { in: projects.map(({ id }) => id) },
			},
			{ locationKind: { in: ["warehouse", "repair"] }, locationSiteId: null },
		],
	} satisfies Prisma.SbStommeToolWhereInput;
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
		take: 11,
	});
}

export async function matchTransferSerials(
	db: Db,
	scope: WorkerTransferScope,
	serials: (string | null)[],
) {
	const keys = serials.map((serial) =>
		serialKey(normalizePhotoSerial(serial ?? "")),
	);
	const wanted = new Set(keys);
	if (!keys.some(Boolean)) return keys.map(() => []);
	const results = await db.sbStommeTool.findMany({
		where: { ...visibleTools(scope), serialNumber: { not: null } },
		select: toolFields,
		orderBy: [{ name: "asc" }, { id: "asc" }],
	});
	const matches = new Map<string, typeof results>();
	for (const result of results) {
		const key = serialKey(normalizePhotoSerial(result.serialNumber ?? ""));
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

function staleRequest() {
	return new InventoryError(
		409,
		"Instrumentu dati ir mainīti. Meklējiet instrumentus vēlreiz.",
	);
}

async function readTransferTools(db: Db, scope: ToolVisibility, ids: string[]) {
	const tools = await db.sbStommeTool.findMany({
		where: { ...visibleTools(scope), id: { in: [...new Set(ids)] } },
		select: toolFields,
		orderBy: [{ name: "asc" }, { id: "asc" }],
	});
	if (tools.length !== ids.length) throw staleRequest();
	return tools;
}

async function currentRequestSelection(
	db: Db,
	scope: ToolVisibility,
	items: TransferItem[],
	requestCreatedAt: Date,
) {
	const tools = await readTransferTools(
		db,
		scope,
		items.map(({ id }) => id),
	);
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
			snapshot.locationSiteId !== tool.locationSiteId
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

function validateTransferTarget(
	tools: Awaited<ReturnType<typeof readTransferTools>>,
	{ project, kind }: TransferTarget,
) {
	if (
		kind !== "project" &&
		tools.some(
			(tool) =>
				tool.locationKind === "project" && tool.locationSiteId !== project.id,
		)
	)
		throw new InventoryError(
			400,
			"Uz noliktavu vai remontu atlasiet viena objekta instrumentus un izvēlieties šo objektu apstiprināšanai.",
		);
	if (
		tools.some(
			(tool) =>
				tool.locationKind === kind &&
				(kind !== "project" || tool.locationSiteId === project.id),
		)
	)
		throw new InventoryError(
			400,
			"Viens vai vairāki instrumenti jau ir izvēlētajā vietā.",
		);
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
	validateTransferTarget(tools, target);
	const items = tools.map(({ id, revision, name, serialNumber, ...tool }) => ({
		id,
		revision,
		name,
		serialNumber,
		fromLocation: locationLabel(tool, scope.projects),
		snapshot: {
			model: tool.model,
			manufacturer: tool.manufacturer,
			locationKind: z.enum(transferDestinations).parse(tool.locationKind),
			locationSiteId: tool.locationSiteId,
		},
	}));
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
				destinationName: locationLabel(location(target)),
			},
			select: { id: true, destinationName: true },
		})
		.then((request) => ({ ...request, items }));
}

export async function submitTransferRequest(
	db: Db,
	scope: WorkerTransferScope,
	id: string,
) {
	const where = { ...workerRequests(scope), id, sessionNonce: scope.nonce };
	const draft = await db.sbStommeToolTransferRequest.findFirst({
		where,
		select: { status: true, items: true, createdAt: true },
	});
	if (!draft)
		throw new InventoryError(404, "Pārvietošanas pieprasījums nav atrasts.");
	if (draft.status !== "draft") return draft.status;
	await currentRequestSelection(
		db,
		scope,
		itemsSchema.parse(draft.items),
		draft.createdAt,
	);
	const submitted = await db.sbStommeToolTransferRequest.updateMany({
		where: { ...where, status: "draft" },
		data: { status: "pending", submittedAt: new Date() },
	});
	if (!submitted.count) {
		const latest = await db.sbStommeToolTransferRequest.findFirst({
			where,
			select: { status: true },
		});
		if (!latest || latest.status === "draft") throw staleRequest();
		return latest.status;
	}
	return "pending";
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
	let tools: z.infer<typeof selectionSchema> = [];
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
		tools = await currentRequestSelection(
			db,
			{ organizationId: actor.organizationId, projects },
			itemsSchema.parse(request.items),
			request.createdAt,
		);
	}

	const updated = await db.sbStommeToolTransferRequest.updateMany({
		where: { ...where, status: "pending" },
		data: {
			status: decision,
			decidedAt: new Date(),
			decidedByUserId: actor.userId,
			decidedByName: actor.name,
		},
	});
	if (!updated.count)
		throw new InventoryError(409, "Pieprasījums jau ir izskatīts.");
	if (decision === "approved") {
		const destination = z
			.enum(transferDestinations)
			.parse(request.destinationKind);
		await bulkEditInventory(
			db,
			actor,
			{
				action: "bulk",
				tools,
				changes: {
					location: {
						locationKind: destination,
						locationSiteId: destination === "project" ? siteId : null,
						locationName: null,
					},
				},
			},
			{ transferRequestId: request.id },
		);
	}
	return { status: decision };
}
