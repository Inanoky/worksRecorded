import { type Floor, type Zone, zoneFrame } from "./report";

// Render the same crop for the chat preview and the downloadable drawing.
export const imageAspect = 1.38;
export async function makeDrawing(floor: Floor, zones: Zone) {
	const image = new Image();
	image.src = floor.image;
	await image.decode();
	const canvas = document.createElement("canvas");
	canvas.width = 1600;
	canvas.height = Math.round(canvas.width / imageAspect);
	const ctx = canvas.getContext("2d");
	if (!ctx) throw Error("Neizdevās izveidot attēlu.");
	const frame = zoneFrame(floor, zones, imageAspect, 1.26);
	const sx = canvas.width / frame.width,
		sy = canvas.height / frame.height;
	ctx.fillStyle = "#fff";
	ctx.fillRect(0, 0, canvas.width, canvas.height);
	ctx.drawImage(
		image,
		-frame.x * sx,
		-frame.y * sy,
		floor.width * sx,
		floor.height * sy,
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
		ctx.strokeStyle = "#008264";
		ctx.lineJoin = "round";
		ctx.lineWidth = (canvas.width * 2.5) / 360;
		ctx.fill();
		ctx.stroke();
	}
	return new Promise<Blob>((resolve, reject) =>
		canvas.toBlob(
			(blob) => (blob ? resolve(blob) : reject(Error("Attēla kļūda."))),
			"image/jpeg",
			0.94,
		),
	);
}
