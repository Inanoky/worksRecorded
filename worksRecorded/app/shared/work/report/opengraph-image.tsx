import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { ImageResponse } from "next/og";

export const alt = "Līmeni";
export const size = { width: 1200, height: 800 };
export const contentType = "image/png";

const transparentRightPadding = 60;

export default async function ReportPreview() {
	const logo = await readFile(
		join(process.cwd(), "public/brands/limeni-dark.png"),
	);
	return new ImageResponse(
		<div
			style={{
				display: "flex",
				alignItems: "center",
				justifyContent: "center",
				backgroundColor: "white",
				width: "100%",
				height: "100%",
			}}
		>
			<img
				src={`data:image/png;base64,${logo.toString("base64")}`}
				alt={alt}
				width={780}
				height={254}
				style={{ marginLeft: transparentRightPadding }}
			/>
		</div>,
		size,
	);
}
