import "server-only";

import fontkit from "@pdf-lib/fontkit";
import { formatInTimeZone } from "date-fns-tz";
import { PageSizes, PDFDocument, rgb } from "pdf-lib";
import { loadClientPdfAssets, wrapClientPdfText } from "./client-weekly-pdf";
import type { ClientReportLanguage } from "./client-weekly-report";
import { deviationNumber, deviationTimeZone } from "./deviation-copy";

const labels = {
	en: {
		title: "Deviation report",
		site: "Site",
		number: "No.",
		buildingPart: "Building part",
		drawings: "Drawings",
		noticedBy: "Deviation noticed by",
		reportedBy: "Report made by",
		date: "Date",
		category: "Forma 2 nonconformity",
		description: "Description",
		proposedFix: "Solution proposal",
		reason: "Deviation reason",
		estimatedCost: "Estimated costs",
		pendingCost: "To be confirmed",
		responsibility: "Responsibility for deviation occurrence",
		repair: "Repair decision",
		decisions: [
			"Deviation accepted without repair",
			"Deviation accepted with repair",
			"Deviation is not accepted",
		],
		attachments: "Photo attachments",
		status: "Status",
		resolved: "Resolved",
		open: "Open",
		closedDate: "Date closed",
		photos: "Photo attachments",
		photo: "Photo",
		continued: "continued",
		locale: "en-GB",
	},
	sv: {
		title: "Avvikelserapport",
		site: "Projekt",
		number: "Nr",
		buildingPart: "Byggnadsdel",
		drawings: "Ritningar",
		noticedBy: "Avvikelsen upptäcktes av",
		reportedBy: "Rapport upprättad av",
		date: "Datum",
		category: "Avvikelse i Forma 2",
		description: "Beskrivning",
		proposedFix: "Åtgärdsförslag",
		reason: "Orsak till avvikelsen",
		estimatedCost: "Beräknade kostnader",
		pendingCost: "Fastställs senare",
		responsibility: "Ansvarig för avvikelsen",
		repair: "Beslut om åtgärd",
		decisions: [
			"Avvikelsen godkänns utan åtgärd",
			"Avvikelsen godkänns med åtgärd",
			"Avvikelsen godkänns inte",
		],
		attachments: "Bildbilagor",
		status: "Status",
		resolved: "Åtgärdad",
		open: "Öppen",
		closedDate: "Avslutsdatum",
		photos: "Bildbilagor",
		photo: "Bild",
		continued: "fortsättning",
		locale: "sv-SE",
	},
} as const;

type DeviationPdfInput = {
	language: ClientReportLanguage;
	number: number;
	projectName: string;
	projectAddress: string | null;
	reportedBy: string;
	createdAt: Date;
	resolvedAt: Date | null;
	description: string;
	proposedFix: string;
	forma2NonconformityDescription: string | null;
	estimatedCost: number | null;
	currency: string;
	photos: { jpeg: Uint8Array }[];
};

type Cell = { label: string; value?: string; choices?: readonly string[] };

const [pageWidth, pageHeight] = PageSizes.A4;
const margin = 38;
const width = pageWidth - 2 * margin;
const padding = 8;
const labelHeight = 22;
const fontSize = 10.5;
const leading = 14;
const ink = rgb(0.06, 0.06, 0.06);
const rule = rgb(0.35, 0.35, 0.35);

export async function buildDeviationPdf(report: DeviationPdfInput) {
	const t = labels[report.language];
	const number = deviationNumber(report.number);
	const pdf = await PDFDocument.create();
	pdf.registerFontkit(fontkit);
	const [regularBytes, boldBytes, logoBytes] = await loadClientPdfAssets();
	const [regular, bold, logo] = await Promise.all([
		pdf.embedFont(regularBytes, { subset: true }),
		pdf.embedFont(boldBytes, { subset: true }),
		pdf.embedPng(logoBytes),
	]);
	pdf.setTitle(`${t.title} - ${number}`);
	pdf.setCreator("WorksRecorded");
	let y = 0;

	function addPage(title: string, subtitle?: string) {
		const page = pdf.addPage(PageSizes.A4);
		const top = pageHeight - margin;
		const logoSize = logo.scaleToFit(47, 42);
		page.drawRectangle({
			x: margin,
			y: top - 57,
			width,
			height: 57,
			borderColor: rule,
			borderWidth: 0.6,
		});
		page.drawText(title.toLocaleUpperCase(t.locale), {
			x: margin + 14,
			y: top - (subtitle ? 25 : 36),
			size: 23,
			font: bold,
			color: ink,
		});
		if (subtitle) {
			page.drawText(subtitle, {
				x: margin + 14,
				y: top - 43,
				size: fontSize,
				font: regular,
				color: ink,
			});
		}
		page.drawImage(logo, {
			x: pageWidth - margin - logoSize.width - padding,
			y: top - (57 + logoSize.height) / 2,
			width: logoSize.width,
			height: logoSize.height,
		});
		y = top - 57;
		return page;
	}

	let page = addPage(t.title);

	function drawRow(cells: Cell[], minHeight = 36) {
		const layouts = cells.map((cell, index) => {
			const cellWidth =
				width * (cells.length === 1 ? 1 : index === 0 ? 0.7 : 0.3);
			const lines =
				cell.choices ??
				(cell.value
					? wrapClientPdfText(
							cell.value,
							regular,
							fontSize,
							cellWidth - 2 * padding,
						)
					: []);
			return { ...cell, cellWidth, lines };
		});
		const lineCount = Math.max(1, ...layouts.map(({ lines }) => lines.length));
		for (let offset = 0; offset < lineCount; ) {
			const minimum = Math.max(
				minHeight,
				labelHeight + Math.min(3, lineCount - offset) * leading,
			);
			if (y - minimum < margin) page = addPage(t.title, number);
			const available = Math.floor((y - margin - labelHeight) / leading);
			const count = Math.min(lineCount - offset, available);
			const height = Math.max(minHeight, labelHeight + count * leading);
			let x = margin;
			for (const { label, cellWidth, choices, lines } of layouts) {
				page.drawRectangle({
					x,
					y: y - height,
					width: cellWidth,
					height,
					borderColor: rule,
					borderWidth: 0.6,
				});
				page.drawText(offset ? `${label} (${t.continued})` : label, {
					x: x + padding,
					y: y - 13,
					size: fontSize,
					font: bold,
					color: ink,
				});
				for (const [index, text] of lines
					.slice(offset, offset + count)
					.entries()) {
					const textY = y - 28 - index * leading;
					if (choices) {
						page.drawRectangle({
							x: x + padding,
							y: textY,
							width: 8,
							height: 8,
							borderColor: rule,
							borderWidth: 0.6,
						});
					}
					page.drawText(text, {
						x: x + padding + (choices ? 14 : 0),
						y: textY,
						size: fontSize,
						font: regular,
						color: ink,
					});
				}
				x += cellWidth;
			}
			y -= height;
			offset += count;
		}
	}

	const date = (value: Date) =>
		formatInTimeZone(value, deviationTimeZone, "dd.MM.yyyy");
	const cost =
		report.estimatedCost === null
			? t.pendingCost
			: new Intl.NumberFormat(t.locale, {
					style: "currency",
					currency: report.currency,
					currencyDisplay: "code",
				}).format(report.estimatedCost);

	drawRow([
		{
			label: t.site,
			value: [report.projectName, report.projectAddress]
				.filter(Boolean)
				.join(", "),
		},
		{ label: t.number, value: number },
	]);
	drawRow([{ label: t.buildingPart }, { label: t.drawings }]);
	drawRow([{ label: t.noticedBy }, { label: t.date }]);
	drawRow([
		{ label: t.reportedBy, value: report.reportedBy },
		{ label: t.date, value: date(report.createdAt) },
	]);
	if (report.forma2NonconformityDescription) {
		drawRow([
			{ label: t.category, value: report.forma2NonconformityDescription },
		]);
	}
	drawRow([{ label: t.description, value: report.description }], 58);
	drawRow([{ label: t.proposedFix, value: report.proposedFix }], 54);
	drawRow([{ label: t.reason }]);
	drawRow([{ label: t.estimatedCost, value: cost }]);
	drawRow([{ label: t.responsibility }]);
	drawRow([
		{ label: t.repair, choices: t.decisions },
		{ label: t.attachments, value: String(report.photos.length) },
	]);
	drawRow([
		{ label: t.status, value: report.resolvedAt ? t.resolved : t.open },
		{
			label: t.closedDate,
			value: report.resolvedAt ? date(report.resolvedAt) : undefined,
		},
	]);

	for (const [index, { jpeg }] of report.photos.entries()) {
		const photoPage = addPage(
			t.photos,
			`${number}  |  ${t.photo} ${index + 1} / ${report.photos.length}`,
		);
		const image = await pdf.embedJpg(jpeg);
		const available = y - margin - padding;
		const size = image.scaleToFit(width, available - padding);
		photoPage.drawImage(image, {
			x: (pageWidth - size.width) / 2,
			y: margin + (available - size.height) / 2,
			width: size.width,
			height: size.height,
		});
	}

	const pages = pdf.getPages();
	for (const [index, item] of pages.entries()) {
		item.drawText(`${number}  |  ${index + 1} / ${pages.length}`, {
			x: margin,
			y: 22,
			size: 8,
			font: regular,
			color: rule,
		});
	}
	return pdf.save();
}
