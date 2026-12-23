import "server-only";

import fontkit from "@pdf-lib/fontkit";
import {
	PageSizes,
	PDFDocument,
	type PDFFont,
	type PDFPage,
	rgb,
} from "pdf-lib";
import {
	type ClientAdditionalFile,
	type ClientAdditionalWork,
	clientAdditionalLabels,
	clientAdditionalPhotoLimit,
	clientAdditionalWorksSchema,
	totalClientAdditionalQuantity,
} from "./client-additional-report";
import { loadClientPdfAssets, wrapClientPdfText } from "./client-weekly-pdf";
import { publicClientText } from "./client-weekly-report";

const [pageWidth, pageHeight] = PageSizes.A4;
const margin = 35;
const contentWidth = pageWidth - 2 * margin;
const bottom = 53;
const lineHeight = 12.5;
const rowPadding = 5;
const ink = rgb(0.13, 0.18, 0.22);
const accent = rgb(0.08, 0.29, 0.34);
const muted = rgb(0.36, 0.41, 0.44);
const line = rgb(0.84, 0.88, 0.89);
const pale = rgb(0.95, 0.97, 0.97);
const white = rgb(1, 1, 1);
const columns = [71, 108, 80, contentWidth - 259];

function drawLines(
	page: PDFPage,
	lines: string[],
	font: PDFFont,
	x: number,
	y: number,
	size: number,
	leading: number,
	color = ink,
) {
	for (const [index, text] of lines.entries())
		page.drawText(text, {
			x,
			y: y - size - index * leading,
			size,
			font,
			color,
		});
}

export async function buildClientAdditionalPdf(args: ClientAdditionalFile) {
	const works = clientAdditionalWorksSchema.parse(args.works);
	if (args.photos.length > clientAdditionalPhotoLimit)
		throw new Error("Papildu darbu atskaitē atļauti līdz desmit foto.");
	const t = clientAdditionalLabels[args.language];
	const number = new Intl.NumberFormat(t.locale, {
		maximumFractionDigits: 6,
		useGrouping: false,
	});
	const projectName = publicClientText(args.projectName) || t.project;
	const pdf = await PDFDocument.create();
	pdf.registerFontkit(fontkit);
	const [regularBytes, boldBytes, logoBytes] = await loadClientPdfAssets();
	const [regular, bold, logo] = await Promise.all([
		pdf.embedFont(regularBytes, { subset: true }),
		pdf.embedFont(boldBytes, { subset: true }),
		pdf.embedPng(logoBytes),
	]);
	pdf.setTitle(`${t.title} - ${projectName} - ${args.period.from}`);
	pdf.setCreator("WorksRecorded");
	let page = pdf.addPage(PageSizes.A4);
	let y = pageHeight - margin;
	function pageHeader() {
		const top = pageHeight - margin;
		const logoSize = logo.scaleToFit(68, 57);
		page.drawImage(logo, {
			x: pageWidth - margin - logoSize.width,
			y: top - logoSize.height,
			width: logoSize.width,
			height: logoSize.height,
		});
		page.drawText(t.title, {
			x: margin,
			y: top - 24,
			size: 23,
			font: bold,
			color: accent,
		});
		const projectHeader =
			projectName.length > 300 ? `${projectName.slice(0, 299)}…` : projectName;
		const projectLines = wrapClientPdfText(
			`${t.project}: ${projectHeader}`,
			regular,
			11,
			contentWidth - 87,
		);
		drawLines(page, projectLines, regular, margin, top - 35, 11, 14);
		page.drawText(`${t.period}: ${args.period.from} – ${args.period.through}`, {
			x: margin,
			y: top - 51 - projectLines.length * 14,
			font: regular,
			size: 10,
			color: muted,
		});
		y = top - Math.max(75, 58 + projectLines.length * 14) - 13;
		page.drawLine({
			start: { x: margin, y: y + 6 },
			end: { x: pageWidth - margin, y: y + 6 },
			thickness: 1.1,
			color: accent,
		});
	}

	function newPage() {
		page = pdf.addPage(PageSizes.A4);
		pageHeader();
	}

	function workHeader(work: ClientAdditionalWork) {
		const title = wrapClientPdfText(
			[work.code, work.name].filter(Boolean).join(" · "),
			bold,
			12,
			contentWidth - 14,
		);
		const total = totalClientAdditionalQuantity(work);
		const unmeasured = work.entries.filter(
			(entry) => entry.quantity === null,
		).length;
		const details = [
			`${t.total}: ${total === null ? "–" : [number.format(total), work.unit].filter(Boolean).join(" ")}`,
			unmeasured ? `${t.unmeasured}: ${unmeasured}` : "",
		]
			.filter(Boolean)
			.join("  ·  ");
		const totals = wrapClientPdfText(details, regular, 10, contentWidth - 14);
		const height = title.length * 15 + totals.length * 13 + 13;
		if (y - height - 23 - lineHeight - rowPadding * 2 < bottom) newPage();
		page.drawRectangle({
			x: margin,
			y: y - height,
			width: contentWidth,
			height,
			color: pale,
		});
		drawLines(page, title, bold, margin + 7, y - 5, 12, 15, accent);
		drawLines(
			page,
			totals,
			regular,
			margin + 7,
			y - 7 - title.length * 15,
			10,
			13,
		);
		y -= height;
		page.drawRectangle({
			x: margin,
			y: y - 23,
			width: contentWidth,
			height: 23,
			color: accent,
		});
		let x = margin;
		for (const [index, label] of [
			t.date,
			t.location,
			t.quantity,
			t.description,
		].entries()) {
			page.drawText(label, {
				x: x + 5,
				y: y - 15,
				size: 9,
				font: bold,
				color: white,
			});
			x += columns[index];
		}
		y -= 23;
	}

	pageHeader();
	for (const work of works) {
		workHeader(work);
		for (const [index, entry] of work.entries.entries()) {
			const cells = [
				entry.date,
				entry.location,
				entry.quantity === null ? "–" : number.format(entry.quantity),
				entry.description,
			].map((text, column) =>
				wrapClientPdfText(text, regular, 9.5, columns[column] - 10),
			);
			const lineCount = Math.max(...cells.map((cell) => cell.length));
			let offset = 0;
			while (offset < lineCount) {
				let available = Math.floor((y - bottom - rowPadding * 2) / lineHeight);
				if (
					available < 1 ||
					(offset === 0 && available < lineCount && available < 4)
				) {
					newPage();
					workHeader(work);
					available = Math.floor((y - bottom - rowPadding * 2) / lineHeight);
				}
				const count = Math.min(available, lineCount - offset);
				const height = count * lineHeight + rowPadding * 2;
				if (index % 2 === 0)
					page.drawRectangle({
						x: margin,
						y: y - height,
						width: contentWidth,
						height,
						color: pale,
					});
				let x = margin;
				for (const [column, cell] of cells.entries()) {
					const lines =
						column === 0 && offset > 0
							? [entry.date, t.continued].slice(0, count)
							: cell.slice(offset, offset + count);
					drawLines(
						page,
						lines,
						regular,
						x + 5,
						y - rowPadding,
						9.5,
						lineHeight,
					);
					x += columns[column];
				}
				y -= height;
				page.drawLine({
					start: { x: margin, y },
					end: { x: pageWidth - margin, y },
					color: line,
					thickness: 0.5,
				});
				offset += count;
			}
		}
		y -= 15;
	}

	function photoPage() {
		newPage();
		page.drawText(t.photos, {
			x: margin,
			y: y - 14,
			size: 15,
			font: bold,
			color: accent,
		});
		y -= 25;
	}

	if (args.photos.length) {
		photoPage();
		for (const [index, photo] of args.photos.entries()) {
			const caption = wrapClientPdfText(
				`${index + 1}. ${photo.reference}`,
				regular,
				10,
				contentWidth - 8,
			);
			const height = 246;
			if (y - height - Math.min(caption.length, 3) * 13 - 15 < bottom)
				photoPage();
			const image = await pdf.embedJpg(Uint8Array.from(photo.jpeg));
			const size = image.scaleToFit(contentWidth - 10, height - 10);
			page.drawRectangle({
				x: margin,
				y: y - height,
				width: contentWidth,
				height,
				color: pale,
				borderColor: line,
				borderWidth: 0.5,
			});
			page.drawImage(image, {
				x: margin + (contentWidth - size.width) / 2,
				y: y - (height + size.height) / 2,
				width: size.width,
				height: size.height,
			});
			y -= height + 5;
			for (const captionLine of caption) {
				if (y - 13 < bottom) photoPage();
				drawLines(page, [captionLine], regular, margin + 4, y, 10, 13, muted);
				y -= 13;
			}
			y -= 10;
		}
	}

	const pages = pdf.getPages();
	for (const [index, current] of pages.entries()) {
		current.drawLine({
			start: { x: margin, y: 37 },
			end: { x: pageWidth - margin, y: 37 },
			color: line,
			thickness: 0.7,
		});
		current.drawText("SB STOMME AB", {
			x: margin,
			y: 23,
			font: bold,
			size: 8,
			color: muted,
		});
		const count = `${index + 1} / ${pages.length}`;
		current.drawText(count, {
			x: pageWidth - margin - regular.widthOfTextAtSize(count, 8),
			y: 23,
			font: regular,
			size: 8,
			color: muted,
		});
	}
	return pdf.save();
}
