import "server-only";
import type { Prisma } from "@prisma/client";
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
	toolWarnings,
} from "./model";
import type { WorkbookTool } from "./workbook";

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
	locationKind: true,
	locationSiteId: true,
	locationName: true,
	sourceSheet: true,
	sourceRow: true,
	revision: true,
} satisfies Prisma.SbStommeToolSelect;

export async function readInventory(db: Db, organizationId: string) {
	const [projects, tools] = await Promise.all([
		readInventoryProjects(db, organizationId),
		db.sbStommeTool.findMany({
			where: { organizationId },
			select: toolSelect,
			orderBy: [{ name: "asc" }, { id: "asc" }],
		}),
	]);
	return { projects, tools };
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
			select: { sourceKey: true, serialNumber: true },
		}),
	]);
	const existingKeys = new Set(existing.map(({ sourceKey }) => sourceKey));
	const counts = serialCounts([
		...existing,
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

export async function saveInventoryTool(
	db: Db,
	actor: InventoryActor,
	edit: ToolEdit,
) {
	const projects = await readInventoryProjects(db, actor.organizationId);
	const { id, revision, ...fields } = edit;
	const location = checkedLocation(edit, projects);
	const data = {
		...fields,
		...location,
		owner: normalizedOwner(fields.owner),
		purchaseDate: normalizeInventoryDate(fields.purchaseDate),
	};
	const current = id
		? await db.sbStommeTool.findFirst({
				where: { id, organizationId: actor.organizationId },
				select: toolSelect,
			})
		: null;
	if (id && !current) throw new InventoryError(404, "Instruments nav atrasts.");
	let toolId: string;
	if (current) {
		const result = await db.sbStommeTool.updateMany({
			where: { id: current.id, organizationId: actor.organizationId, revision },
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
	if (!current || locationChanged(current, location)) {
		await db.sbStommeToolMovement.create({
			data: {
				toolId,
				actorId: actor.userId,
				actorName: actor.name,
				fromLocation: current ? locationLabel(current, projects) : null,
				toLocation: locationLabel(location, projects),
			},
		});
	}
	return { id: toolId };
}

export async function bulkEditInventory(
	db: Db,
	actor: InventoryActor,
	edit: ToolBulkEdit,
) {
	const projects = await readInventoryProjects(db, actor.organizationId);
	const location = edit.changes.location
		? checkedLocation(edit.changes.location, projects)
		: undefined;
	const owner =
		edit.changes.owner !== undefined
			? normalizedOwner(edit.changes.owner)
			: undefined;
	const responsiblePerson = edit.changes.responsiblePerson;
	const selection = new Map(
		edit.tools.map(({ id, revision }) => [id, revision]),
	);
	const current = await db.sbStommeTool.findMany({
		where: {
			organizationId: actor.organizationId,
			id: { in: [...selection.keys()] },
		},
		select: toolSelect,
	});
	if (
		current.length !== selection.size ||
		selection.size !== edit.tools.length
	) {
		throw new InventoryError(404, "Viens vai vairāki instrumenti nav atrasti.");
	}
	const conflict = () =>
		new InventoryError(
			409,
			"Instrumentu dati ir mainīti. Atjaunojiet sarakstu un atlasiet instrumentus vēlreiz.",
		);
	if (current.some((tool) => selection.get(tool.id) !== tool.revision))
		throw conflict();
	const changed = current.filter(
		(tool) =>
			(location && locationChanged(tool, location)) ||
			(owner !== undefined && tool.owner !== owner) ||
			(responsiblePerson !== undefined &&
				tool.responsiblePerson !== responsiblePerson),
	);
	if (!changed.length) return { updated: 0, moved: 0 };
	const result = await db.sbStommeTool.updateMany({
		where: {
			organizationId: actor.organizationId,
			OR: changed.map(({ id, revision }) => ({ id, revision })),
		},
		data: { ...location, owner, responsiblePerson, revision: { increment: 1 } },
	});
	if (result.count !== changed.length) throw conflict();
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
			})),
		});
	}
	return { updated: changed.length, moved: moved.length };
}

export async function readInventoryHistory(
	db: Db,
	organizationId: string,
	toolId: string,
) {
	const tool = await db.sbStommeTool.findFirst({
		where: { id: toolId, organizationId },
		select: {
			movements: {
				orderBy: [{ createdAt: "desc" }, { id: "desc" }],
				select: {
					id: true,
					actorName: true,
					fromLocation: true,
					toLocation: true,
					createdAt: true,
				},
			},
		},
	});
	if (!tool) throw new InventoryError(404, "Instruments nav atrasts.");
	return tool.movements;
}
