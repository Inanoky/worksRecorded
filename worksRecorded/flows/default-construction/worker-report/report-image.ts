import { type Floor, type Zone, zoneFrame } from "./report";
import { type Assets, visibleTiles } from "./report-client";

export const imageAspect = 1.38;
const width = 1600;
const height = Math.round(width / imageAspect);
function canvas2d(w: number, h: number) {
	const canvas = document.createElement("canvas");
	canvas.width = w;
	canvas.height = h;
	const ctx = canvas.getContext("2d");
	if (!ctx) throw Error("Neizdevās izveidot attēlu.");
	ctx.fillStyle = "#fff";
	ctx.fillRect(0, 0, w, h);
	return ctx;
}
async function loadPicture(src: string) {
	const image = new Image();
	image.src = src;
	await image.decode();
	return image;
}
async function fromBlob(blob: Blob) {
	const url = URL.createObjectURL(blob);
	try {
		return await loadPicture(url);
	} finally {
		URL.revokeObjectURL(url);
	}
}

export async function makeDrawing(floor: Floor, zones: Zone, assets: Assets) {
	const frame = zoneFrame(floor, zones, imageAspect, 1.26);
	const sx = width / frame.width,
		sy = height / frame.height;
	const ctx = canvas2d(width, height);
	const overview = await loadPicture(floor.image);
	ctx.drawImage(
		overview,
		-frame.x * sx,
		-frame.y * sy,
		floor.width * sx,
		floor.height * sy,
	);
	const tiles = visibleTiles(floor, assets.levels, frame, width);
	await Promise.all(
		tiles.map(async (tile) => {
			try {
				const image = await fromBlob(await assets.load(tile.id));
				ctx.drawImage(
					image,
					(tile.x - frame.x) * sx,
					(tile.y - frame.y) * sy,
					tile.width * sx,
					tile.height * sy,
				);
			} catch {}
		}),
	);
	for (const polygon of zones) {
		ctx.beginPath();
		polygon.forEach(({ x, y }, i) => {
			const px = (x * floor.width - frame.x) * sx,
				py = (y * floor.height - frame.y) * sy;
			if (i === 0) ctx.moveTo(px, py);
			else ctx.lineTo(px, py);
		});
		ctx.closePath();
		ctx.fillStyle = "rgba(4,183,125,.37)";
		ctx.fill();
		ctx.strokeStyle = "#008264";
		ctx.lineJoin = "round";
		ctx.lineWidth = 9;
		ctx.stroke();
	}
	return ctx.canvas;
}

async function withPhotos(drawing: HTMLCanvasElement, photos: File[]) {
	const photoHeight = photos.length === 1 ? 950 : 540;
	const ctx = canvas2d(drawing.width, drawing.height + photoHeight);
	ctx.drawImage(drawing, 0, 0);
	for (const [index, photo] of photos.entries()) {
		const image = await fromBlob(photo);
		const cell = drawing.width / photos.length;
		const scale = Math.min(
			(cell - 16) / image.naturalWidth,
			(photoHeight - 16) / image.naturalHeight,
		);
		const w = image.naturalWidth * scale,
			h = image.naturalHeight * scale;
		ctx.drawImage(
			image,
			index * cell + (cell - w) / 2,
			drawing.height + (photoHeight - h) / 2,
			w,
			h,
		);
	}
	return ctx.canvas;
}

export async function reportFile(
	drawing: HTMLCanvasElement,
	date: string,
	photos: File[],
) {
	const canvas = photos.length ? await withPhotos(drawing, photos) : drawing;
	const blob = await new Promise<Blob>((resolve, reject) =>
		canvas.toBlob(
			(b) => (b ? resolve(b) : reject(Error("Attēla kļūda."))),
			"image/jpeg",
			0.92,
		),
	);
	return new File([blob], `Limeni-${date}.jpg`, { type: "image/jpeg" });
}

export function shareReport(
	file: File,
	text: string,
	device: Pick<Navigator, "share" | "canShare"> = navigator,
) {
	const payload = text ? { files: [file], text } : { files: [file] };
	if (!device.share || !device.canShare?.(payload)) return null;
	return device.share(payload);
}
