import "server-only";
import { randomUUID } from "node:crypto";

import type { Prisma } from "@prisma/client";
import { z } from "zod";
import { organizationWorkerWhere } from "@/lib/flows/worker-organization-scope";
import { type InventoryActor, InventoryError, saveInventoryTool } from "./data";
import { locationLabels, toolEditSchema } from "./model";
import {
	normalizePhotoSerial,
	photoSerialKey,
	photoSerialLength,
} from "./photo-model";
import type { TransferTarget, WorkerTransferScope } from "./transfer-data";
import {
	type TransferDestination,
	type TransferItem,
	transferItemSchema,
} from "./transfer-model";

const label = z
	.string()
	.trim()
	.max(80)
	.nullish()
	.transform((v) => v || null);
export const registrationFields = z.object({
	name: z.string().trim().min(1).max(100),
	manufacturer: label,
	model: label,
	serial: z
		.string()
		.transform(normalizePhotoSerial)
		.pipe(
			z
				.string()
				.min(1)
				.max(photoSerialLength)
				.refine((v) => Boolean(photoSerialKey(v))),
		),
});
type Db = Prisma.TransactionClient;

export async function checkSerial(
	db: Db,
	organizationId: string,
	serial: string,
) {
	const key = photoSerialKey(serial);
	const existing = await db.sbStommeTool.findMany({
		where: { organizationId, serialNumber: { not: null } },
		select: { serialNumber: true },
	});
	if (!key || existing.some((t) => photoSerialKey(t.serialNumber) === key))
		throw new InventoryError(
			409,
			"Šāds sērijas numurs jau ir reģistrēts. Pārbaudiet numuru vai izvēlieties «Pārvietot instrumentu».",
		);
}

export async function registerToolRequest(
	db: Db,
	scope: WorkerTransferScope,
	target: TransferTarget,
	values: z.infer<typeof registrationFields>,
	intake: string,
) {
	const { organizationId, workerId, nonce } = scope;
	const { name, serial, manufacturer, model } = values;
	const worker = await db.workers.findFirst({
		where: { id: workerId, ...organizationWorkerWhere(organizationId) },
		select: { name: true, surname: true },
	});
	if (!worker || !scope.projects.some((p) => p.id === target.project.id))
		throw new InventoryError(403, "Nav piekļuves objektam.");
	const previous = await db.sbStommeToolTransferRequest.findFirst({
		where: {
			organizationId,
			workerId,
			sessionNonce: nonce,
			items: { array_contains: [{ registration: { intake } }] },
		},
		select: { status: true, items: true },
	});
	if (
		previous &&
		z.array(transferItemSchema).parse(previous.items)[0]?.registration
	)
		return previous.status;
	await checkSerial(db, organizationId, serial);
	const pending = await db.sbStommeToolTransferRequest.findMany({
		where: { organizationId, status: "pending" },
		select: { items: true },
	});
	if (
		pending.some((r) =>
			z
				.array(transferItemSchema)
				.parse(r.items)
				.some(
					(item) =>
						item.registration &&
						photoSerialKey(item.serialNumber) === photoSerialKey(serial),
				),
		)
	)
		throw new InventoryError(
			409,
			"Šis sērijas numurs jau gaida apstiprinājumu.",
		);
	const item: TransferItem = {
		id: randomUUID(),
		revision: 1,
		name,
		serialNumber: serial,
		fromLocation: "Jauns instruments",
		registration: { intake, manufacturer, model },
	};
	const result = await db.sbStommeToolTransferRequest.create({
		data: {
			organizationId,
			workerId,
			workerName:
				[worker.name, worker.surname].filter(Boolean).join(" ") || "Darbinieks",
			siteId: target.project.id,
			sessionNonce: nonce,
			items: [item],
			status: "pending",
			submittedAt: new Date(),
			destinationKind: target.kind,
			destinationName:
				target.kind === "project"
					? target.project.name
					: locationLabels[target.kind],
		},
		select: { status: true },
	});
	return result.status;
}

export async function approveRegistration(
	db: Db,
	actor: InventoryActor,
	siteId: string,
	requestId: string,
	kind: TransferDestination,
	item: TransferItem,
) {
	if (!item.registration || !item.serialNumber)
		throw new InventoryError(400, "Nepilnīgi instrumenta dati.");
	await checkSerial(db, actor.organizationId, item.serialNumber);
	const input = toolEditSchema.parse({
		name: item.name,
		...item.registration,
		serialNumber: item.serialNumber,
		locationKind: kind,
		locationSiteId: kind === "project" ? siteId : null,
		locationName: null,
		owner: null,
		purchaseDate: null,
		warrantyUntil: null,
		responsiblePerson: null,
	});
	await saveInventoryTool(db, actor, input, { transferRequestId: requestId });
}
