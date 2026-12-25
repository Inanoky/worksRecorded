import { Prisma } from "@prisma/client";
import { createHook } from "workflow";
import {
	type PhotoReading,
	photoBatchInput,
} from "@/flows/sbstomme-construction/tool-inventory/photo-data";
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
	if (!batch || batch.results !== null) return;

	const results: PhotoReading[] = Array.from(
		{ length: batch.photoCount },
		() => ({
			serial: null,
			status: "failed",
		}),
	);
	const parsed = photoBatchInput.safeParse(batch.media);
	if (parsed.success && batch.mediaExpiresAt.getTime() > Date.now()) {
		const downloaded = await Promise.allSettled(
			parsed.data.map((item, index) =>
				downloadWorkFormPhoto(item, AbortSignal.timeout(4_000)).then(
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
	await prisma.sbStommeToolPhotoBatch.updateMany({
		where: { id: batchId, results: { equals: Prisma.DbNull } },
		data: { results, media: Prisma.DbNull },
	});
}
readToolPhotoBatchStep.maxRetries = 1;

export async function readToolPhotoBatchWorkflow(batchId: string) {
	"use workflow";
	using ownership = createHook({ token: `sbstomme-tool-photos:${batchId}` });
	if (await ownership.getConflict()) return;
	await readToolPhotoBatchStep(batchId);
}
