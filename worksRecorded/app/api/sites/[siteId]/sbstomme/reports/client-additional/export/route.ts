import {
	readClientAdditionalSource,
	selectClientAdditionalPhotos,
} from "@/flows/sbstomme-construction/client-additional-data";
import {
	type ClientAdditionalImage,
	clientAdditionalExportSchema,
} from "@/flows/sbstomme-construction/client-additional-report";
import { loadClientReportPhoto } from "@/flows/sbstomme-construction/client-report-media";
import {
	clientReportHeaders,
	clientWeeklyErrorResponse,
	withClientAdditionalAccess,
} from "@/flows/sbstomme-construction/client-weekly-access";
import { ClientWeeklyError } from "@/flows/sbstomme-construction/client-weekly-report";

export const runtime = "nodejs";
export const maxDuration = 60;

export async function POST(
	request: Request,
	{ params }: { params: Promise<{ siteId: string }> },
) {
	try {
		const { siteId } = await params;
		const input = clientAdditionalExportSchema.safeParse(
			await request.json().catch(() => null),
		);
		if (!input.success)
			throw new ClientWeeklyError(
				400,
				"Pārbaudiet klienta atskaites saturu un apjomus. Atļauti līdz desmit foto.",
			);
		const { period, works, language, format, photoKeys } = input.data;
		const { projectName, selected } = await withClientAdditionalAccess(
			siteId,
			async (tx, { site }) => ({
				projectName: site.name,
				selected: selectClientAdditionalPhotos(
					await readClientAdditionalSource(tx, site, period),
					works,
					photoKeys,
				),
			}),
		);
		const photos: ClientAdditionalImage[] = [];
		try {
			for (let index = 0; index < selected.length; index += 4) {
				const batch = await Promise.all(
					selected.slice(index, index + 4).map(async ({ photo, reference }) => {
						const { jpeg, width, height } = await loadClientReportPhoto(
							photo,
							320 * 1024,
						);
						return { jpeg, width, height, reference };
					}),
				);
				photos.push(...batch);
			}
		} catch {
			throw new ClientWeeklyError(
				422,
				"Neizdevās ielādēt izvēlēto foto. Pārbaudiet foto atlasi un mēģiniet vēlreiz.",
			);
		}
		const report = { projectName, period, works, language, photos };
		const bytes =
			format === "pdf"
				? await (
						await import("@/flows/sbstomme-construction/client-additional-pdf")
					).buildClientAdditionalPdf(report)
				: await (
						await import(
							"@/flows/sbstomme-construction/client-additional-workbook"
						)
					).buildClientAdditionalWorkbook(report);
		const filename = `additional-works-${period.from}-${period.through}-${language}.${format}`;
		return new Response(new Uint8Array(bytes), {
			headers: {
				...clientReportHeaders,
				"Content-Type":
					format === "pdf"
						? "application/pdf"
						: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
				"Content-Disposition": `${format === "pdf" ? "inline" : "attachment"}; filename="${filename}"`,
			},
		});
	} catch (error) {
		return clientWeeklyErrorResponse(error);
	}
}
