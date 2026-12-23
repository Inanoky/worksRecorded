import {
	clientReportHeaders,
	clientWeeklyErrorResponse,
	withClientWeeklyAccess,
} from "@/flows/sbstomme-construction/client-weekly-access";
import { readClientWeeklySource } from "@/flows/sbstomme-construction/client-weekly-data";
import {
	buildClientWeeklyPdf,
	loadClientPdfPhotos,
} from "@/flows/sbstomme-construction/client-weekly-pdf";
import {
	ClientWeeklyError,
	clientWeek,
	clientWeeklyPdfSchema,
	clientWeeklyReportFilename,
} from "@/flows/sbstomme-construction/client-weekly-report";
import { selectedClientPhotos } from "@/flows/sbstomme-construction/client-weekly-store";

export const runtime = "nodejs";
export const maxDuration = 60;

export async function POST(
	request: Request,
	{ params }: { params: Promise<{ siteId: string }> },
) {
	try {
		const { siteId } = await params;
		const input = clientWeeklyPdfSchema.safeParse(
			await request.json().catch(() => null),
		);
		if (!input.success)
			throw new ClientWeeklyError(
				400,
				"Pārbaudiet klienta atskaiti. Stundas un finanšu dati nav atļauti; izvēlieties līdz diviem foto.",
			);
		const { language, content, photoKeys } = input.data;
		const week = clientWeek(input.data.week);
		const { projectName, photos } = await withClientWeeklyAccess(
			siteId,
			async (tx, { site }) => ({
				projectName: site.name,
				photos: photoKeys.length
					? selectedClientPhotos(
							photoKeys,
							(await readClientWeeklySource(tx, site, week)).photos,
						)
					: [],
			}),
		);
		const images = await loadClientPdfPhotos(photos).catch(() => {
			throw new ClientWeeklyError(
				422,
				"Neizdevās ielādēt izvēlēto foto. Pārbaudiet foto atlasi un mēģiniet vēlreiz.",
			);
		});
		const bytes = await buildClientWeeklyPdf({
			projectName,
			week,
			language,
			content,
			photos: images,
		});
		return new Response(new Uint8Array(bytes), {
			headers: {
				...clientReportHeaders,
				"Content-Type": "application/pdf",
				"Content-Disposition": `inline; filename="${clientWeeklyReportFilename(projectName, week, language)}"`,
			},
		});
	} catch (error) {
		return clientWeeklyErrorResponse(error);
	}
}
