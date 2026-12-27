import "server-only";
import type { Prisma } from "@prisma/client";
import sharp from "sharp";
import { InventoryError } from "./data";
import { maxToolPhotoBytes } from "./model";

export async function prepareToolPhoto(file: FormDataEntryValue | null) {
	if (!(file instanceof File) || !file.size || file.size > maxToolPhotoBytes)
		throw new InventoryError(
			400,
			"Izvēlieties JPG, PNG vai WebP foto līdz 4 MB.",
		);
	return prepareInventoryPhoto(Buffer.from(await file.arrayBuffer()));
}

export async function prepareInventoryPhoto(bytes: Buffer) {
	try {
		const image = sharp(bytes, {
			limitInputPixels: 50_000_000,
			failOn: "error",
		});
		const { format, pages } = await image.metadata();
		if (!["jpeg", "png", "webp"].includes(format ?? "") || (pages ?? 1) > 1)
			throw new Error();
		const resize = (width: number) =>
			image
				.clone()
				.rotate()
				.resize({
					width,
					height: width,
					fit: "inside",
					withoutEnlargement: true,
				})
				.webp({ quality: 82 })
				.toBuffer();
		const preview = await resize(1280);
		const thumbnail = await resize(144);
		return {
			thumbnail: new Uint8Array(thumbnail),
			preview: new Uint8Array(preview),
		};
	} catch {
		throw new InventoryError(
			400,
			"Neizdevās nolasīt foto. Izvēlieties JPG, PNG vai WebP failu.",
		);
	}
}

export type ToolPhotoData = Awaited<ReturnType<typeof prepareToolPhoto>>;

export async function readToolPhoto(
	db: Prisma.TransactionClient,
	organizationId: string,
	toolId: string,
	size: string,
) {
	if (size !== "thumbnail" && size !== "preview")
		throw new InventoryError(400, "Nederīgs foto izmērs.");
	const photo = await db.sbStommeToolPhoto.findFirst({
		where: { toolId, tool: { organizationId } },
		select: { thumbnail: size === "thumbnail", preview: size === "preview" },
	});
	if (!photo) throw new InventoryError(404, "Foto nav atrasts.");
	return new Response(new Uint8Array(photo[size]), {
		headers: {
			"Content-Type": "image/webp",
			"Cache-Control": "private, no-store",
			"X-Content-Type-Options": "nosniff",
		},
	});
}
