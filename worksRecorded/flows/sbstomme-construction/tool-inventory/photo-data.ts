import "server-only";
import { createHash } from "node:crypto";
import { Prisma } from "@prisma/client";
import { z } from "zod";
import { prisma } from "@/lib/utils/db";
import { workFormPhotoSchema } from "../work-form-photos";
import {
	normalizePhotoSerials,
	photoBatchLimit,
	photoSerialLength,
} from "./photo-model";
import type { WorkerTransferScope } from "./transfer-data";
export const photoBatchInput = z
	.array(workFormPhotoSchema)
	.min(1)
	.max(photoBatchLimit);
const mediaLifetimeMs = 10 * 60 * 1000;
const dispatchLeaseMs = 120_000;

type PhotoStatus = "pending" | "read" | "unreadable" | "failed";
export type PhotoReading = {
	serials: string[];
	status: PhotoStatus;
	manufacturer?: string;
	model?: string;
};

const storedReading = z.object({
	manufacturer: z.string().max(80).optional(),
	model: z.string().max(80).optional(),
	serial: z.string().max(photoSerialLength).nullable().optional(),
	serials: z.array(z.string().max(photoSerialLength)).optional(),
	status: z.enum(["pending", "read", "unreadable", "failed"]),
});
const photoReadingsSchema = z.array(storedReading).min(1).max(photoBatchLimit);

const batchFields = {
	id: true,
	photoCount: true,
	results: true,
	mediaExpiresAt: true,
	createdAt: true,
} satisfies Prisma.SbStommeToolPhotoBatchSelect;

export type PhotoBatch = Prisma.SbStommeToolPhotoBatchGetPayload<{
	select: typeof batchFields;
}>;

export function getPhotoReadings(
	batch: Pick<PhotoBatch, "results" | "photoCount">,
): PhotoReading[] {
	const parsed = photoReadingsSchema.safeParse(batch.results);
	if (parsed.success && parsed.data.length === batch.photoCount)
		return parsed.data.map(({ serial, serials, status, ...label }) => {
			const codes = normalizePhotoSerials(serials ?? (serial ? [serial] : []));
			return {
				...label,
				serials: codes,
				status: status === "read" && !codes.length ? "unreadable" : status,
			};
		});
	return Array.from({ length: batch.photoCount }, () => ({
		serials: [],
		status: "pending",
	}));
}

function owner(scope: WorkerTransferScope) {
	return { organizationId: scope.organizationId, workerId: scope.workerId };
}

export async function savePhotoBatch(
	scope: WorkerTransferScope,
	captureId: string,
	media: z.infer<typeof photoBatchInput>,
) {
	const fingerprint = createHash("sha256")
		.update(
			JSON.stringify(
				media.map((photo) => photo.encryption_metadata.plaintext_hash),
			),
		)
		.digest("hex");
	const intake = { ...owner(scope), captureId, fingerprint };
	const now = new Date();
	await prisma.sbStommeToolPhotoBatch.updateMany({
		where: {
			organizationId: scope.organizationId,
			mediaExpiresAt: { lte: now },
			media: { not: Prisma.DbNull },
		},
		data: { media: Prisma.DbNull },
	});
	await prisma.sbStommeToolPhotoBatch.createMany({
		data: {
			...intake,
			media,
			photoCount: media.length,
			mediaExpiresAt: new Date(now.getTime() + mediaLifetimeMs),
		},
		skipDuplicates: true,
	});
	return prisma.sbStommeToolPhotoBatch.findUniqueOrThrow({
		where: { organizationId_workerId_captureId_fingerprint: intake },
		select: batchFields,
	});
}

export function readPhotoBatch(scope: WorkerTransferScope, id: string) {
	return prisma.sbStommeToolPhotoBatch.findFirst({
		where: { ...owner(scope), id },
		select: batchFields,
	});
}

export function listPhotoBatches(scope: WorkerTransferScope) {
	return prisma.sbStommeToolPhotoBatch.findMany({
		where: owner(scope),
		select: batchFields,
		orderBy: [{ createdAt: "desc" }, { id: "desc" }],
		take: 10,
	});
}

export async function claimPhotoDispatch(
	scope: WorkerTransferScope,
	id: string,
) {
	const now = new Date();
	const dispatchAfter = new Date(now.getTime() + dispatchLeaseMs);
	const claim = await prisma.sbStommeToolPhotoBatch.updateMany({
		where: {
			...owner(scope),
			id,
			media: { not: Prisma.DbNull },
			mediaExpiresAt: { gt: now },
			OR: [{ dispatchAfter: null }, { dispatchAfter: { lte: now } }],
		},
		data: { dispatchAfter },
	});
	return claim.count ? dispatchAfter : null;
}

export function releasePhotoDispatch(
	scope: WorkerTransferScope,
	id: string,
	dispatchAfter: Date,
) {
	return prisma.sbStommeToolPhotoBatch.updateMany({
		where: { ...owner(scope), id, dispatchAfter },
		data: { dispatchAfter: null },
	});
}

export function editPhotoReadings(
	scope: WorkerTransferScope,
	id: string,
	readings: PhotoReading[],
	expected: Prisma.JsonArray | null,
) {
	return prisma.sbStommeToolPhotoBatch.updateMany({
		where: {
			...owner(scope),
			id,
			results: { equals: expected ?? Prisma.DbNull },
			...(expected === null ? { mediaExpiresAt: { lte: new Date() } } : {}),
		},
		data: { results: readings, media: Prisma.DbNull },
	});
}
