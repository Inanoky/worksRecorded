import { Prisma } from "@prisma/client";
import { createHook } from "workflow";
import {
	getPhotoReadings,
	photoBatchInput,
} from "@/flows/sbstomme-construction/tool-inventory/photo-data";
import { photoChunkSize } from "@/flows/sbstomme-construction/tool-inventory/photo-model";
import {
	prepareToolPhoto,
	recognizeToolSerials,
} from "@/flows/sbstomme-construction/tool-inventory/photo-ocr";
import { downloadWorkFormPhoto } from "@/flows/sbstomme-construction/work-form-photos";
import { prisma } from "@/lib/utils/db";

export async function readToolPhotoBatchStep(batchId: string) {
	"use step";
	const batch = await prisma.sbStommeToolPhotoBatch.findUnique({
		where: { id: batchId },
		select: {
			media: true,
			results: true,
			photoCount: true,
			mediaExpiresAt: true,
		},
	});
	if (!batch) return false;
	const results = getPhotoReadings(batch);
	const pending = results.flatMap(({ status }, index) =>
		status === "pending" ? [index] : [],
	);
	if (!pending.length) return false;
	const parsed = photoBatchInput.safeParse(batch.media);
	const media =
		parsed.success &&
		parsed.data.length === batch.photoCount &&
		batch.mediaExpiresAt.getTime() > Date.now()
			? parsed.data
			: null;
	const chunk = media ? pending.slice(0, photoChunkSize) : pending;
	for (const index of chunk)
		results[index] = { serial: null, status: "failed" };
	if (media) {
		const downloaded = await Promise.allSettled(
			chunk.map((index) =>
				downloadWorkFormPhoto(media[index], AbortSignal.timeout(4_000)).then(
					async ({ bytes }) => ({
						bytes: await prepareToolPhoto(bytes),
						photo: index + 1,
					}),
				),
			),
		);
		const images = downloaded.flatMap((item) =>
			item.status === "fulfilled" ? [item.value] : [],
		);
		if (images.length) {
			try {
				const labels = await recognizeToolSerials(images);
				for (const image of images) {
					const readings = labels.filter(({ photo }) => photo === image.photo);
					const serial =
						readings.length === 1 ? readings[0].serial?.trim() : null;
					results[image.photo - 1] =
						serial && serial.length <= 80
							? { serial, status: "read" }
							: { serial: null, status: "unreadable" };
				}
			} catch {
				console.warn("SB Stomme serial recognition did not complete");
			}
		}
	}
	const remaining = pending.length > chunk.length;
	const saved = await prisma.sbStommeToolPhotoBatch.updateMany({
		where: {
			id: batchId,
			results: { equals: batch.results ?? Prisma.DbNull },
		},
		data: { results, ...(remaining ? {} : { media: Prisma.DbNull }) },
	});
	if (!saved.count)
		throw new Error("SB Stomme photo batch changed during recognition");
	return remaining;
}
readToolPhotoBatchStep.maxRetries = 1;

export async function readToolPhotoBatchWorkflow(batchId: string) {
	"use workflow";
	using ownership = createHook({ token: `sbstomme-tool-photos:${batchId}` });
	if (await ownership.getConflict()) return;
	let remaining = true;
	while (remaining) {
		remaining = await readToolPhotoBatchStep(batchId);
	}
}
