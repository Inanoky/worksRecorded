import { translateClientWeeklyContent } from "@/flows/sbstomme-construction/client-report-translation";
import {
	clientReportHeaders,
	clientWeeklyErrorResponse,
	withClientWeeklyAccess,
} from "@/flows/sbstomme-construction/client-weekly-access";
import {
	ClientWeeklyError,
	clientWeeklyTranslateSchema,
} from "@/flows/sbstomme-construction/client-weekly-report";

export const runtime = "nodejs";
export const maxDuration = 60;

export async function POST(
	request: Request,
	{ params }: { params: Promise<{ siteId: string }> },
) {
	try {
		const { siteId } = await params;
		const input = clientWeeklyTranslateSchema.safeParse(
			await request.json().catch(() => null),
		);
		if (!input.success)
			throw new ClientWeeklyError(
				400,
				"Pārbaudiet tekstu. Klienta atskaitē nedrīkst būt stundas vai finanšu dati.",
			);
		await withClientWeeklyAccess(siteId, async () => true);
		const translation = await translateClientWeeklyContent(
			input.data.content,
			input.data.language,
		).catch(() => {
			throw new ClientWeeklyError(
				422,
				"Neizdevās droši iztulkot saturu. Pārbaudiet avotu un mēģiniet vēlreiz.",
			);
		});
		return Response.json(translation, { headers: clientReportHeaders });
	} catch (error) {
		return clientWeeklyErrorResponse(error);
	}
}
