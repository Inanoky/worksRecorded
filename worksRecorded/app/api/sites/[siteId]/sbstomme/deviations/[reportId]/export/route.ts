import { z } from "zod";
import {
	clientReportPhoto,
	loadClientReportPhoto,
} from "@/flows/sbstomme-construction/client-report-media";
import { translateDeviationReportTexts } from "@/flows/sbstomme-construction/client-report-translation";
import {
	clientReportHeaders,
	clientWeeklyErrorResponse,
	withDeviationExportAccess,
} from "@/flows/sbstomme-construction/client-weekly-access";
import {
	ClientWeeklyError,
	clientReportLanguageSchema,
} from "@/flows/sbstomme-construction/client-weekly-report";
import { deviationNumber } from "@/flows/sbstomme-construction/deviation-copy";
import { deviationDiarySelect } from "@/flows/sbstomme-construction/deviation-diary-read";
import { buildDeviationPdf } from "@/flows/sbstomme-construction/deviation-pdf";

export const runtime = "nodejs";
export const maxDuration = 60;

const reportText = z.object({
	description: z.string().trim().min(1).max(4000),
	proposedFix: z.string().trim().min(1).max(4000),
});
const exportInput = z.discriminatedUnion("action", [
	reportText.extend({
		action: z.enum(["translate", "download"]),
		language: clientReportLanguageSchema,
	}),
	z.object({
		action: z.literal("translate-original"),
		language: clientReportLanguageSchema,
	}),
]);

async function loadPhotos(urls: string[]) {
	const unique = [...new Set(urls)];
	const photos = [];
	try {
		for (let offset = 0; offset < unique.length; offset += 3) {
			const batch = await Promise.all(
				unique.slice(offset, offset + 3).map((url) => {
					const photo = clientReportPhoto(url, "", "Photo");
					if (!photo) throw new Error("Foto nav pieejams.");
					return loadClientReportPhoto(photo, 320 * 1024);
				}),
			);
			photos.push(...batch);
		}
		return photos;
	} catch {
		throw new ClientWeeklyError(
			422,
			"Neizdevās ielādēt neatbilstības foto. Mēģiniet vēlreiz.",
		);
	}
}

export async function POST(
	request: Request,
	{ params }: { params: Promise<{ siteId: string; reportId: string }> },
) {
	try {
		const { siteId, reportId } = await params;
		const id = z.string().uuid().safeParse(reportId);
		if (!id.success)
			throw new ClientWeeklyError(404, "Neatbilstība nav atrasta.");
		const input = exportInput.safeParse(await request.json().catch(() => null));
		if (!input.success) {
			throw new ClientWeeklyError(
				400,
				"Pārbaudiet aprakstu, risinājumu un PDF valodu.",
			);
		}
		const data = input.data;
		const { action, language } = data;
		const report = await withDeviationExportAccess(
			siteId,
			async (db, { site }) => {
				const record = await db.sbStommeDeviation.findFirst({
					where: { id: id.data, siteId, organizationId: site.organizationId },
					select: { ...deviationDiarySelect, projectName: true },
				});
				if (!record)
					throw new ClientWeeklyError(404, "Neatbilstība nav atrasta.");
				return record;
			},
		);

		if (action !== "download") {
			try {
				const { description, proposedFix } = reportText.parse(
					action === "translate-original" ? report : data,
				);
				const texts = await translateDeviationReportTexts(language, [
					{ key: "description", text: description },
					{ key: "proposedFix", text: proposedFix },
				]);
				return Response.json(
					reportText.parse(
						Object.fromEntries(texts.map(({ key, text }) => [key, text])),
					),
					{ headers: clientReportHeaders },
				);
			} catch {
				throw new ClientWeeklyError(
					422,
					"Neizdevās sagatavot tulkojumu. Mēģiniet vēlreiz vai ievadiet tulkojumu manuāli.",
				);
			}
		}

		const bytes = await buildDeviationPdf({
			...report,
			language,
			description: data.description,
			proposedFix: data.proposedFix,
			estimatedCost: report.estimatedCost?.toNumber() ?? null,
			photos: await loadPhotos(report.photos),
		});
		const title = language === "sv" ? "avvikelserapport" : "deviation-report";
		const filename = `${title}-${deviationNumber(report.number)}.pdf`;
		return new Response(new Uint8Array(bytes), {
			headers: {
				...clientReportHeaders,
				"Content-Type": "application/pdf",
				"Content-Disposition": `attachment; filename="${filename}"`,
			},
		});
	} catch (error) {
		return clientWeeklyErrorResponse(error);
	}
}
