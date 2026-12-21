import "server-only";

import { readFile } from "node:fs/promises";
import { join } from "node:path";
import fontkit from "@pdf-lib/fontkit";
import {
	PageSizes,
	PDFDocument,
	type PDFFont,
	type PDFImage,
	type PDFPage,
	rgb,
} from "pdf-lib";
import sharp from "sharp";
import { isAllowedPhotoExportUrl } from "@/lib/photos/photo-export-zip";
import {
	type ClientReportLanguage,
	type ClientReportPhoto,
	type ClientWeek,
	type ClientWeeklyContent,
	ClientWeeklyError,
	clientReportSections,
	clientWeeklyContentSchema,
	publicClientText,
} from "./client-weekly-report";

const messages = {
	en: {
		title: "Weekly site report",
		project: "Project",
		period: "Reporting week",
		completed: "Completed work",
		notes: "Other matters",
		deviations: "Nonconformities",
		additionalWorks: "Additional work",
		delays: "Delays",
		defects: "Defective elements",
		nonconformities: "Design nonconformities",
		photos: "Site photos",
		locale: "en-GB",
	},
	sv: {
		title: "Veckorapport",
		project: "Projekt",
		period: "Rapportvecka",
		completed: "Utförda arbeten",
		notes: "Övriga noteringar",
		deviations: "Avvikelser",
		additionalWorks: "ÄTA-arbeten",
		delays: "Förseningar",
		defects: "Defekta element",
		nonconformities: "Projektavvikelser",
		photos: "Situationsbilder",
		locale: "sv-SE",
	},
} as const;

const [pageWidth, pageHeight] = PageSizes.A4;
const margin = 35;
const width = pageWidth - 2 * margin;
const footerTop = 55;
const minPhotoHeight = 110;
const photoBlock = minPhotoHeight + 40;
const colors = {
	ink: rgb(0.13, 0.18, 0.22),
	accent: rgb(0.08, 0.29, 0.34),
	muted: rgb(0.36, 0.41, 0.44),
	line: rgb(0.84, 0.88, 0.89),
	pale: rgb(0.95, 0.97, 0.97),
};

export class WeeklyReportOverflowError extends ClientWeeklyError {
	constructor() {
		super(
			422,
			"Saturs neietilpst vienā A4 lapā. Saīsiniet tekstu vai noņemiet foto.",
		);
		this.name = "WeeklyReportOverflowError";
	}
}

export type ClientPdfPhoto = { date: string; jpeg: Uint8Array };

let fontFiles: Promise<[Buffer, Buffer, Buffer]> | undefined;
function assets() {
	const root = process.cwd();
	fontFiles ??= Promise.all([
		readFile(
			join(
				root,
				"node_modules/pdfjs-dist/standard_fonts/LiberationSans-Regular.ttf",
			),
		),
		readFile(
			join(
				root,
				"node_modules/pdfjs-dist/standard_fonts/LiberationSans-Bold.ttf",
			),
		),
		readFile(join(root, "public/sb-stomme-logo.png")),
	]);
	return fontFiles;
}

function wrap(text: string, font: PDFFont, size: number, maxWidth: number) {
	const lines: string[] = [];
	for (const paragraph of text.split(/\r?\n/)) {
		let line = "";
		for (const word of paragraph.trim().split(/\s+/u)) {
			const next = line ? `${line} ${word}` : word;
			if (font.widthOfTextAtSize(next, size) <= maxWidth) {
				line = next;
				continue;
			}
			if (line) lines.push(line);
			line = "";
			for (const char of word) {
				if (line && font.widthOfTextAtSize(line + char, size) > maxWidth) {
					lines.push(line);
					line = "";
				}
				line += char;
			}
		}
		if (line) lines.push(line);
	}
	return lines.length ? lines : ["-"];
}

type TableRow = { label: string[]; value: string[]; height: number };
function prepareRows(
	values: Array<[string, string]>,
	regular: PDFFont,
	bold: PDFFont,
	size: number,
	firstColumn: number,
) {
	const leading = size * 1.24;
	return values.map(([label, text]) => {
		const labels = wrap(label, bold, size, firstColumn - 15);
		const lines = wrap(text, regular, size, width - firstColumn - 15);
		return {
			label: labels,
			value: lines,
			height: Math.max(labels.length, lines.length) * leading + 9,
		};
	});
}

function linesHeight(rows: TableRow[]) {
	return rows.reduce((total, row) => total + row.height, 0);
}

function drawLines(
	page: PDFPage,
	lines: string[],
	font: PDFFont,
	x: number,
	y: number,
	size: number,
	color = colors.ink,
) {
	for (const [index, line] of lines.entries())
		page.drawText(line, {
			x,
			y: y - size - index * size * 1.24,
			size,
			font,
			color,
		});
}

function drawSection(
	page: PDFPage,
	title: string,
	rows: TableRow[],
	y: number,
	firstColumn: number,
	regular: PDFFont,
	bold: PDFFont,
	size: number,
) {
	page.drawText(title, {
		x: margin,
		y: y - 11,
		font: bold,
		size: 12,
		color: colors.accent,
	});
	y -= 20;
	for (const [index, row] of rows.entries()) {
		if (index % 2 === 0)
			page.drawRectangle({
				x: margin,
				y: y - row.height,
				width,
				height: row.height,
				color: colors.pale,
			});
		drawLines(page, row.label, bold, margin + 7, y - 4, size);
		drawLines(page, row.value, regular, margin + firstColumn + 7, y - 4, size);
		y -= row.height;
		page.drawLine({
			start: { x: margin, y },
			end: { x: pageWidth - margin, y },
			thickness: 0.5,
			color: colors.line,
		});
	}
	return y - 12;
}

function dayLabel(date: string, locale: string) {
	return new Intl.DateTimeFormat(locale, {
		weekday: "short",
		day: "numeric",
		month: "short",
		timeZone: "UTC",
	}).format(new Date(`${date}T00:00:00.000Z`));
}

function drawPhotos(
	page: PDFPage,
	title: string,
	images: Array<{ image: PDFImage; date: string }>,
	y: number,
	regular: PDFFont,
	bold: PDFFont,
	locale: string,
) {
	const photoHeight = Math.min(
		images.length === 2 ? 210 : 240,
		y - footerTop - 40,
	);
	page.drawText(title, {
		x: margin,
		y: y - 11,
		font: bold,
		size: 12,
		color: colors.accent,
	});
	y -= 20;
	const gap = 12;
	const frameWidth = images.length === 2 ? (width - gap) / 2 : width;
	for (const [index, { image, date }] of images.entries()) {
		const x = margin + index * (frameWidth + gap);
		const size = image.scaleToFit(frameWidth - 8, photoHeight - 8);
		page.drawRectangle({
			x,
			y: y - photoHeight,
			width: frameWidth,
			height: photoHeight,
			borderWidth: 0.5,
			borderColor: colors.line,
			color: colors.pale,
		});
		page.drawImage(image, {
			x: x + (frameWidth - size.width) / 2,
			y: y - (photoHeight + size.height) / 2,
			width: size.width,
			height: size.height,
		});
		page.drawText(dayLabel(date, locale), {
			x,
			y: y - photoHeight - 12,
			size: 9,
			font: regular,
			color: colors.muted,
		});
	}
}

export async function buildClientWeeklyPdf(args: {
	projectName: string;
	week: ClientWeek;
	language: ClientReportLanguage;
	content: ClientWeeklyContent;
	photos: ClientPdfPhoto[];
}) {
	const { language, week, photos } = args;
	const content = clientWeeklyContentSchema.parse(args.content);
	if (photos.length > 2)
		throw new Error("Nedēļas atskaitē atļauti līdz diviem foto.");
	const t = messages[language];
	const [regularBytes, boldBytes, logoBytes] = await assets();
	const pdf = await PDFDocument.create();
	pdf.registerFontkit(fontkit);
	const [regular, bold, logo] = await Promise.all([
		pdf.embedFont(regularBytes, { subset: true }),
		pdf.embedFont(boldBytes, { subset: true }),
		pdf.embedPng(logoBytes),
	]);
	const projectName = publicClientText(args.projectName) || t.project;
	const projectLines = wrap(
		`${t.project}: ${projectName}`,
		regular,
		12,
		width - 95,
	);
	const headerTop = pageHeight - margin;
	const bodyTop =
		headerTop - Math.max(75, 35 + projectLines.length * 15 + 20) - 12;
	const dayValues: Array<[string, string]> = week.days.map((date, index) => [
		dayLabel(date, t.locale),
		content.days[index],
	]);
	const notes: Array<[string, string]> = clientReportSections.map((section) => [
		t[section],
		content[section],
	]);
	const fit = [10.5, 10, 9.5, 9]
		.map((size) => ({
			size,
			days: prepareRows(dayValues, regular, bold, size, 90),
			notes: prepareRows(notes, regular, bold, size, 145),
		}))
		.find(
			(plan) =>
				bodyTop -
					linesHeight(plan.days) -
					linesHeight(plan.notes) -
					64 -
					(photos.length ? photoBlock : 0) >=
				footerTop,
		);
	if (!fit) throw new WeeklyReportOverflowError();

	pdf.setTitle(`${t.title} - ${projectName} - ${week.start}`);
	pdf.setCreator("WorksRecorded");
	const page = pdf.addPage(PageSizes.A4);
	const logoSize = logo.scaleToFit(68, 57);
	page.drawImage(logo, {
		x: pageWidth - margin - logoSize.width,
		y: headerTop - logoSize.height,
		width: logoSize.width,
		height: logoSize.height,
	});
	page.drawText(t.title, {
		x: margin,
		y: headerTop - 25,
		size: 24,
		font: bold,
		color: colors.accent,
	});
	drawLines(page, projectLines, regular, margin, headerTop - 33, 12);
	page.drawText(`${t.period}: ${week.start} - ${week.through}`, {
		x: margin,
		y: headerTop - 45 - projectLines.length * 15,
		size: 10,
		font: regular,
		color: colors.muted,
	});
	page.drawLine({
		start: { x: margin, y: bodyTop + 7 },
		end: { x: pageWidth - margin, y: bodyTop + 7 },
		color: colors.accent,
		thickness: 1.2,
	});
	let y = drawSection(
		page,
		t.completed,
		fit.days,
		bodyTop,
		90,
		regular,
		bold,
		fit.size,
	);
	y = drawSection(page, t.notes, fit.notes, y, 145, regular, bold, fit.size);
	if (photos.length) {
		const images = await Promise.all(
			photos.map(async (photo) => ({
				image: await pdf.embedJpg(Uint8Array.from(photo.jpeg)),
				date: photo.date,
			})),
		);
		drawPhotos(page, t.photos, images, y, regular, bold, t.locale);
	}
	page.drawLine({
		start: { x: margin, y: 37 },
		end: { x: pageWidth - margin, y: 37 },
		color: colors.line,
		thickness: 0.7,
	});
	page.drawText("SB STOMME AB", {
		x: margin,
		y: 23,
		font: bold,
		size: 8,
		color: colors.muted,
	});
	page.drawText("1 / 1", {
		x: pageWidth - margin - 18,
		y: 23,
		font: regular,
		size: 8,
		color: colors.muted,
	});
	return pdf.save();
}

export async function loadClientPdfPhotos(
	photos: ClientReportPhoto[],
): Promise<ClientPdfPhoto[]> {
	if (photos.length > 2)
		throw new Error("Nedēļas atskaitē atļauti līdz diviem foto.");
	return Promise.all(
		photos.map(async (photo) => {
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
			const jpeg = await sharp(Buffer.concat(parts, size), {
				limitInputPixels: 40_000_000,
			})
				.rotate()
				.resize({
					width: 1400,
					height: 1000,
					fit: "inside",
					withoutEnlargement: true,
				})
				.jpeg({ quality: 82 })
				.toBuffer();
			return { date: photo.date, jpeg };
		}),
	);
}
