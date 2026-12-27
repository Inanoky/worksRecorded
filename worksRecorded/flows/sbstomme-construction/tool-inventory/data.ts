import "server-only";
import type { Prisma } from "@prisma/client";
import { SB_STOMME_ORGANIZATION_ID } from "@/flows/default-construction/sb-stomme-inline-plan/model";
import type { ToolPhotoData } from "./inventory-photo";
import {
	type ImportTool,
	locationLabel,
	normalizedOwner,
	normalizeInventoryDate,
	resolveImportedLocation,
	serialCounts,
	type ToolBulkEdit,
	type ToolEdit,
	type ToolLocation,
	type ToolProject,
	type ToolWriteOff,
	toolWarnings,
} from "./model";
import { readInventoryPeople } from "./people";
import type { WorkbookTool } from "./workbook";
import { canWriteOffTool, readToolWriteOffScope } from "./write-off-access";

type Db = Prisma.TransactionClient;
export type InventoryActor = {
	organizationId: string;
	userId: string;
	name: string;
};

export class InventoryError extends Error {
	constructor(
		public status: number,
		message: string,
	) {
		super(message);
	}
}

export function readInventoryProjects(db: Db, organizationId: string) {
	return db.site.findMany({
		where: { organizationId },
		select: { id: true, name: true },
		orderBy: [{ name: "asc" }, { id: "asc" }],
	});
}

const toolSelect = {
	id: true,
	name: true,
	model: true,
	manufacturer: true,
	serialNumber: true,
	owner: true,
	purchaseDate: true,
	warrantyUntil: true,
	responsiblePerson: true,
	responsiblePersonKey: true,
	locationKind: true,
	locationSiteId: true,
	locationName: true,
	sourceSheet: true,
	sourceRow: true,
	revision: true,
	writtenOffAt: true,
	writtenOffByName: true,
	writeOffReason: true,
} satisfies Prisma.SbStommeToolSelect;

export async function readInventory(db: Db, actor: InventoryActor) {
	const direct = actor.organizationId === SB_STOMME_ORGANIZATION_ID;
	const [projects, people, tools, writeOffScope] = await Promise.all([
		readInventoryProjects(db, actor.organizationId),
		readInventoryPeople(db, actor.organizationId),
		db.sbStommeTool.findMany({
			where: { organizationId: actor.organizationId },
			select: {
				...toolSelect,
				photo: direct && { select: { updatedAt: true } },
				_count: direct && {
					select: { changes: true, movements: true, assignments: true },
				},
			},
			orderBy: [{ name: "asc" }, { id: "asc" }],
		}),
		readToolWriteOffScope(db, actor.organizationId, actor.userId),
	]);
	return {
		projects,
		people,
		tools: tools.map(({ photo, _count, ...tool }) => ({
			...tool,
			...(direct
				? {
						photoUpdatedAt: photo?.updatedAt ?? null,
						historyCount:
							(_count?.movements ?? 0) +
							(_count?.assignments ?? 0) +
							(_count?.changes ?? 0) +
							Number(Boolean(tool.writtenOffAt)),
					}
				: {}),
			canWriteOff: canWriteOffTool(writeOffScope, tool),
		})),
	};
}

export async function previewInventory(
	db: Db,
	actor: InventoryActor,
	rows: WorkbookTool[],
) {
	const [projects, existing] = await Promise.all([
		readInventoryProjects(db, actor.organizationId),
		db.sbStommeTool.findMany({
			where: { organizationId: actor.organizationId },
			select: { sourceKey: true, serialNumber: true, writtenOffAt: true },
		}),
	]);
	const existingKeys = new Set(existing.map(({ sourceKey }) => sourceKey));
	const counts = serialCounts([
		...existing.filter((tool) => !tool.writtenOffAt),
		...rows.filter(({ sourceKey }) => !existingKeys.has(sourceKey)),
	]);
	return rows.map(({ location, ...row }): ImportTool => {
		const candidate = {
			...row,
			...resolveImportedLocation(location, projects),
		};
		return {
			...candidate,
			alreadyImported: existingKeys.has(row.sourceKey),
			warnings: toolWarnings(candidate, counts),
		};
	});
}

export async function importInventory(
	db: Db,
	actor: InventoryActor,
	rows: WorkbookTool[],
	selection: string[],
) {
	const keys = new Set(rows.map(({ sourceKey }) => sourceKey));
	if (selection.some((key) => !keys.has(key))) {
		throw new InventoryError(
			400,
			"Importa dati ir mainījušies. Atveriet priekšskatījumu vēlreiz.",
		);
	}
	const preview = await previewInventory(db, actor, rows);
	const selected = new Set(selection);
	const values = preview.filter(
		({ sourceKey, alreadyImported }) =>
			!alreadyImported && selected.has(sourceKey),
	);
	if (!values.length) return { imported: 0 };
	const projects = await readInventoryProjects(db, actor.organizationId);
	const inserted = await db.sbStommeTool.createManyAndReturn({
		data: values.map(
			({
				alreadyImported: _alreadyImported,
				warnings: _warnings,
				...tool
			}) => ({ ...tool, organizationId: actor.organizationId }),
		),
		skipDuplicates: true,
		select: {
			id: true,
			locationKind: true,
			locationSiteId: true,
			locationName: true,
			responsiblePerson: true,
		},
	});
	if (inserted.length) {
		await db.sbStommeToolMovement.createMany({
			data: inserted.map((tool) => ({
				toolId: tool.id,
				actorId: actor.userId,
				actorName: actor.name,
				toLocation: locationLabel(tool, projects),
			})),
		});
		const assigned = inserted.filter((tool) => tool.responsiblePerson);
		if (assigned.length) {
			await db.sbStommeToolAssignment.createMany({
				data: assigned.map((tool) =>
					assignmentEvent(actor, tool.id, null, {
						responsiblePersonKey: null,
						responsiblePerson: tool.responsiblePerson,
					}),
				),
			});
		}
	}
	return { imported: inserted.length };
}

function checkedLocation(
	edit: ToolLocation,
	projects: ToolProject[],
): ToolLocation {
	if (edit.locationKind === "project") {
		const project = projects.find(({ id }) => id === edit.locationSiteId);
		if (!project)
			throw new InventoryError(400, "Izvēlieties organizācijas objektu.");
		return {
			locationKind: "project",
			locationSiteId: project.id,
			locationName: project.name,
		};
	}
	if (edit.locationKind === "unmapped") {
		if (!edit.locationName)
			throw new InventoryError(400, "Norādiet atrašanās vietas nosaukumu.");
		return {
			locationKind: "unmapped",
			locationSiteId: null,
			locationName: edit.locationName,
		};
	}
	return {
		locationKind: edit.locationKind,
		locationSiteId: null,
		locationName: null,
	};
}

function locationChanged(current: ToolLocation, next: ToolLocation) {
	return (
		current.locationKind !== next.locationKind ||
		current.locationSiteId !== next.locationSiteId ||
		(next.locationKind === "unmapped" &&
			current.locationName !== next.locationName)
	);
}

type AssignmentSnapshot = {
	responsiblePersonKey: string | null;
	responsiblePerson: string | null;
};

async function resolveAssignment(
	db: Db,
	actor: InventoryActor,
	key: string | null,
): Promise<AssignmentSnapshot> {
	if (key === null)
		return { responsiblePersonKey: null, responsiblePerson: null };
	const person = (await readInventoryPeople(db, actor.organizationId)).find(
		(candidate) => candidate.key === key,
	);
	if (!person)
		throw new InventoryError(
			400,
			"Izvēlieties aktīvu organizācijas darbinieku vai vadītāju.",
		);
	return { responsiblePersonKey: person.key, responsiblePerson: person.name };
}

function assignmentChanged(
	current: AssignmentSnapshot | null,
	next: AssignmentSnapshot,
) {
	const previousKey = current?.responsiblePersonKey ?? null;
	return (
		previousKey !== next.responsiblePersonKey ||
		(previousKey === null &&
			(current?.responsiblePerson ?? null) !== next.responsiblePerson)
	);
}

function assignmentEvent(
	actor: InventoryActor,
	toolId: string,
	previous: AssignmentSnapshot | null,
	next: AssignmentSnapshot,
) {
	return {
		toolId,
		actorId: actor.userId,
		actorName: actor.name,
		fromPersonKey: previous?.responsiblePersonKey ?? null,
		fromPersonName: previous?.responsiblePerson ?? null,
		toPersonKey: next.responsiblePersonKey,
		toPersonName: next.responsiblePerson,
	};
}

function batchConflict() {
	return new InventoryError(
		409,
		"Instrumentu dati ir mainīti. Atjaunojiet sarakstu un atlasiet instrumentus vēlreiz.",
	);
}

async function readSelectedActiveTools(
	db: Db,
	actor: InventoryActor,
	tools: ToolBulkEdit["tools"],
) {
	const selection = new Map(tools.map(({ id, revision }) => [id, revision]));
	const current = await db.sbStommeTool.findMany({
		where: {
			organizationId: actor.organizationId,
			id: { in: [...selection.keys()] },
		},
		select: toolSelect,
	});
	if (current.length !== selection.size || selection.size !== tools.length)
		throw new InventoryError(404, "Viens vai vairāki instrumenti nav atrasti.");
	if (
		current.some(
			(tool) => tool.writtenOffAt || selection.get(tool.id) !== tool.revision,
		)
	)
		throw batchConflict();
	return current;
}

const metadataFields = [
	"name",
	"manufacturer",
	"model",
	"serialNumber",
	"owner",
	"purchaseDate",
	"warrantyUntil",
] as const;

function toolChange(
	actor: InventoryActor,
	toolId: string,
	field: (typeof metadataFields)[number] | "photo",
	fromValue: string | null,
	toValue: string | null,
) {
	return {
		toolId,
		actorId: actor.userId,
		actorName: actor.name,
		field,
		fromValue,
		toValue,
	};
}

export async function saveInventoryTool(
	db: Db,
	actor: InventoryActor,
	edit: ToolEdit,
	source?: { transferRequestId: string },
	photo?: ToolPhotoData | null,
) {
	const projects = await readInventoryProjects(db, actor.organizationId);
	const direct = actor.organizationId === SB_STOMME_ORGANIZATION_ID;
	if (!direct && photo !== undefined)
		throw new InventoryError(403, "Nav piekļuves foto.");
	const { id, revision, responsiblePerson, responsiblePersonKey, ...fields } =
		edit;
	const location = checkedLocation(edit, projects);
	const current = id
		? await db.sbStommeTool.findFirst({
				where: { id, organizationId: actor.organizationId },
				select: {
					...toolSelect,
					photo: photo !== undefined && { select: { updatedAt: true } },
				},
			})
		: null;
	if (id && !current) throw new InventoryError(404, "Instruments nav atrasts.");
	if (current?.writtenOffAt)
		throw new InventoryError(409, "Instruments ir norakstīts.");
	if (
		responsiblePersonKey === undefined &&
		responsiblePerson !== (current?.responsiblePerson ?? null)
	) {
		throw new InventoryError(
			400,
			"Izvēlieties atbildīgo personu no organizācijas saraksta.",
		);
	}
	const assignment =
		responsiblePersonKey === undefined
			? undefined
			: await resolveAssignment(db, actor, responsiblePersonKey);
	const data = {
		...fields,
		...location,
		owner: normalizedOwner(fields.owner),
		purchaseDate: normalizeInventoryDate(fields.purchaseDate),
		...assignment,
	};
	let toolId: string;
	if (current) {
		const result = await db.sbStommeTool.updateMany({
			where: {
				id: current.id,
				organizationId: actor.organizationId,
				revision,
				writtenOffAt: null,
			},
			data: { ...data, revision: { increment: 1 } },
		});
		if (!result.count)
			throw new InventoryError(
				409,
				"Instruments ir mainīts. Atjaunojiet sarakstu un mēģiniet vēlreiz.",
			);
		toolId = current.id;
	} else {
		const tool = await db.sbStommeTool.create({
			data: { ...data, organizationId: actor.organizationId },
			select: { id: true },
		});
		toolId = tool.id;
	}
	if (direct) {
		const changes = current
			? metadataFields.flatMap((field) =>
					current[field] !== data[field]
						? [toolChange(actor, toolId, field, current[field], data[field])]
						: [],
				)
			: [];
		if (photo || (photo === null && current?.photo)) {
			if (photo)
				await db.sbStommeToolPhoto.upsert({
					where: { toolId },
					create: { toolId, ...photo },
					update: photo,
					select: { toolId: true },
				});
			else await db.sbStommeToolPhoto.deleteMany({ where: { toolId } });
			changes.push(
				toolChange(
					actor,
					toolId,
					"photo",
					current?.photo ? "Foto" : null,
					photo ? "Foto" : null,
				),
			);
		}
		if (changes.length)
			await db.sbStommeToolChange.createMany({ data: changes });
	}
	if (!current || locationChanged(current, location)) {
		await db.sbStommeToolMovement.create({
			data: {
				toolId,
				actorId: actor.userId,
				actorName: actor.name,
				...source,
				fromLocation: current ? locationLabel(current, projects) : null,
				toLocation: locationLabel(location, projects),
			},
		});
	}
	if (assignment && assignmentChanged(current, assignment)) {
		await db.sbStommeToolAssignment.create({
			data: assignmentEvent(actor, toolId, current, assignment),
		});
	}
	return { id: toolId };
}

export async function bulkEditInventory(
	db: Db,
	actor: InventoryActor,
	edit: ToolBulkEdit,
	source?: { transferRequestId: string },
) {
	const projects = await readInventoryProjects(db, actor.organizationId);
	const location = edit.changes.location
		? checkedLocation(edit.changes.location, projects)
		: undefined;
	const owner =
		edit.changes.owner !== undefined
			? normalizedOwner(edit.changes.owner)
			: undefined;
	const current = await readSelectedActiveTools(db, actor, edit.tools);
	const assignment =
		edit.changes.responsiblePersonKey === undefined
			? undefined
			: await resolveAssignment(db, actor, edit.changes.responsiblePersonKey);
	const changed = current.filter(
		(tool) =>
			(location && locationChanged(tool, location)) ||
			(owner !== undefined && tool.owner !== owner) ||
			(assignment && assignmentChanged(tool, assignment)),
	);
	if (!changed.length) return { updated: 0, moved: 0 };
	const result = await db.sbStommeTool.updateMany({
		where: {
			organizationId: actor.organizationId,
			writtenOffAt: null,
			OR: changed.map(({ id, revision }) => ({ id, revision })),
		},
		data: { ...location, owner, ...assignment, revision: { increment: 1 } },
	});
	if (result.count !== changed.length) throw batchConflict();
	if (
		owner !== undefined &&
		actor.organizationId === SB_STOMME_ORGANIZATION_ID
	) {
		const changes = changed
			.filter((t) => t.owner !== owner)
			.map((t) => toolChange(actor, t.id, "owner", t.owner, owner));
		if (changes.length)
			await db.sbStommeToolChange.createMany({ data: changes });
	}
	const moved = location
		? changed.filter((tool) => locationChanged(tool, location))
		: [];
	if (location && moved.length) {
		await db.sbStommeToolMovement.createMany({
			data: moved.map((tool) => ({
				toolId: tool.id,
				actorId: actor.userId,
				actorName: actor.name,
				fromLocation: locationLabel(tool, projects),
				toLocation: locationLabel(location, projects),
				...source,
			})),
		});
	}
	if (assignment) {
		const assigned = changed.filter((tool) =>
			assignmentChanged(tool, assignment),
		);
		if (assigned.length)
			await db.sbStommeToolAssignment.createMany({
				data: assigned.map((tool) =>
					assignmentEvent(actor, tool.id, tool, assignment),
				),
			});
	}
	return { updated: changed.length, moved: moved.length };
}

export async function writeOffInventory(
	db: Db,
	actor: InventoryActor,
	edit: ToolWriteOff,
) {
	const current = await readSelectedActiveTools(db, actor, edit.tools);
	const scope = await readToolWriteOffScope(
		db,
		actor.organizationId,
		actor.userId,
	);
	if (current.some((tool) => !canWriteOffTool(scope, tool)))
		throw new InventoryError(
			403,
			"Nav tiesību norakstīt visus atlasītos instrumentus.",
		);
	const result = await db.sbStommeTool.updateMany({
		where: {
			organizationId: actor.organizationId,
			writtenOffAt: null,
			OR: current.map(({ id, revision }) => ({ id, revision })),
		},
		data: {
			writtenOffAt: new Date(),
			writtenOffByUserId: actor.userId,
			writtenOffByName: actor.name,
			writeOffReason: edit.reason,
			revision: { increment: 1 },
		},
	});
	if (result.count !== current.length) throw batchConflict();
	return { updated: result.count, moved: 0 };
}

export async function readInventoryHistory(
	db: Db,
	organizationId: string,
	toolId: string,
) {
	const tool = await db.sbStommeTool.findFirst({
		where: { id: toolId, organizationId },
		select: {
			changes: organizationId === SB_STOMME_ORGANIZATION_ID && {
				orderBy: [{ createdAt: "desc" }, { id: "desc" }],
				select: {
					id: true,
					actorName: true,
					field: true,
					fromValue: true,
					toValue: true,
					createdAt: true,
				},
			},
			movements: {
				orderBy: [{ createdAt: "desc" }, { id: "desc" }],
				select: {
					id: true,
					actorName: true,
					fromLocation: true,
					toLocation: true,
					createdAt: true,
					transferRequest: { select: { workerName: true } },
				},
			},
			assignments: {
				orderBy: [{ createdAt: "desc" }, { id: "desc" }],
				select: {
					id: true,
					actorName: true,
					fromPersonKey: true,
					fromPersonName: true,
					toPersonKey: true,
					toPersonName: true,
					createdAt: true,
				},
			},
		},
	});
	if (!tool) throw new InventoryError(404, "Instruments nav atrasts.");
	return tool;
}
