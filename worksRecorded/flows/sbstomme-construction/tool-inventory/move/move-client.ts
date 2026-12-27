import { maxToolPhotoBytes } from "../model";
import type { MoveRequest } from "./move-model";

async function jpeg(file: File) {
	const url = URL.createObjectURL(file);
	try {
		const image = new Image();
		image.src = url;
		await image.decode();
		const scale = Math.min(
			1,
			1800 / Math.max(image.naturalWidth, image.naturalHeight),
		);
		const canvas = document.createElement("canvas");
		canvas.width = Math.round(image.naturalWidth * scale);
		canvas.height = Math.round(image.naturalHeight * scale);
		const context = canvas.getContext("2d");
		if (!context) throw new Error();
		context.drawImage(image, 0, 0, canvas.width, canvas.height);
		const blob = await new Promise<Blob | null>((resolve) =>
			canvas.toBlob(resolve, "image/jpeg", 0.9),
		);
		if (!blob || blob.size > maxToolPhotoBytes) throw new Error();
		return blob;
	} catch {
		throw new Error("Neizdevās sagatavot foto. Izvēlieties citu attēlu.");
	} finally {
		URL.revokeObjectURL(url);
	}
}

export class MoveConflict extends Error {}

async function request(endpoint: string, init: RequestInit) {
	const response = await fetch(endpoint, {
		...init,
		redirect: "error",
		cache: "no-store",
	}).catch(() => {
		throw new Error("Neizdevās sazināties ar serveri. Pārbaudiet savienojumu.");
	});
	const result = await response.json().catch(() => null);
	if (response.status === 409 || response.status === 401)
		throw new MoveConflict(result?.error ?? "Atjaunojiet sarakstu.");
	if (!response.ok || !result)
		throw new Error(result?.error ?? "Darbība neizdevās. Mēģiniet vēlreiz.");
	return result;
}

export async function scanPhoto(
	endpoint: string,
	file: File,
): Promise<string[]> {
	const data = await request(`${endpoint}/scan`, {
		method: "POST",
		headers: { "Content-Type": "image/jpeg" },
		body: await jpeg(file),
	});
	return data.serials;
}

export async function submitMove(
	endpoint: string,
	body: MoveRequest,
): Promise<number> {
	const data = await request(endpoint, {
		method: "PATCH",
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify(body),
	});
	if (!Number.isInteger(data.moved) || data.moved < 0)
		throw new Error("Neizdevās pārbaudīt pārvietošanu.");
	return data.moved;
}
