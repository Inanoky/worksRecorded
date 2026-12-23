import "server-only";

import { createHash } from "node:crypto";
import { isAllowedPhotoExportUrl } from "@/lib/photos/photo-export-zip";
import {
	type ClientReportPhoto,
	publicClientText,
} from "./client-weekly-report";

export function clientReportPhoto(
	url: string,
	date: string,
	label: string,
): ClientReportPhoto | null {
	if (!isAllowedPhotoExportUrl(url)) return null;
	const address = new URL(url);
	if (address.username || address.password || address.port) return null;
	return {
		key: createHash("sha256").update(url).digest("hex"),
		url,
		date,
		label: publicClientText(label) || "Site photo",
	};
}

export async function loadClientReportPhoto(
	photo: ClientReportPhoto,
	maxBytes?: number,
) {
	const url = new URL(photo.url);
	if (
		!isAllowedPhotoExportUrl(photo.url) ||
		url.username ||
		url.password ||
		url.port
	)
		throw new Error("Foto nav pieejams.");
	const response = await fetch(url, {
		redirect: "error",
		cache: "no-store",
		signal: AbortSignal.timeout(12_000),
	});
	if (!response.ok || !response.body)
		throw new Error("Neizdevās ielādēt izvēlēto foto.");
	const reader = response.body.getReader();
	const parts: Uint8Array[] = [];
	let size = 0;
	try {
		while (true) {
			const { done, value } = await reader.read();
			if (done) break;
			size += value.byteLength;
			if (size > 10 * 1024 * 1024) {
				await reader.cancel();
				throw new Error("Foto ir pārāk liels.");
			}
			parts.push(value);
		}
	} finally {
		reader.releaseLock();
	}
	const input = Buffer.concat(parts, size);
	const { default: sharp } = await import("sharp");
	for (const { width, height, quality } of [
		{ width: 1400, height: 1000, quality: 82 },
		{ width: 1050, height: 780, quality: 70 },
		{ width: 800, height: 600, quality: 60 },
	]) {
		const { data, info } = await sharp(input, { limitInputPixels: 40_000_000 })
			.rotate()
			.resize({ width, height, fit: "inside", withoutEnlargement: true })
			.jpeg({ quality })
			.toBuffer({ resolveWithObject: true });
		if (!maxBytes || data.length <= maxBytes)
			return {
				date: photo.date,
				jpeg: data,
				width: info.width,
				height: info.height,
			};
	}
	throw new Error("Foto ir pārāk liels.");
}
