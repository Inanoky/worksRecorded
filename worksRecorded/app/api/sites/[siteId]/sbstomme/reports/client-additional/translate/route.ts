import { clientAdditionalTranslateSchema } from "@/flows/sbstomme-construction/client-additional-report";
import { translateClientAdditionalWorks } from "@/flows/sbstomme-construction/client-additional-translation";
import {
	clientReportHeaders,
	clientWeeklyErrorResponse,
	withClientAdditionalAccess,
} from "@/flows/sbstomme-construction/client-weekly-access";
import { ClientWeeklyError } from "@/flows/sbstomme-construction/client-weekly-report";

export const runtime = "nodejs";
export const maxDuration = 120;

export async function POST(
	request: Request,
	{ params }: { params: Promise<{ siteId: string }> },
) {
	try {
		const { siteId } = await params;
		const input = clientAdditionalTranslateSchema.safeParse(
			await request.json().catch(() => null),
		);
		if (!input.success)
			throw new ClientWeeklyError(
				400,
				"Pārbaudiet klienta atskaites saturu un apjomus.",
			);
		await withClientAdditionalAccess(siteId, async () => true);
		const works = await translateClientAdditionalWorks(
			input.data.works,
			input.data.language,
		).catch(() => {
			throw new ClientWeeklyError(
				422,
				"Neizdevās droši iztulkot saturu. Pārbaudiet tekstu un mēģiniet vēlreiz.",
			);
		});
		return Response.json({ works }, { headers: clientReportHeaders });
	} catch (error) {
		return clientWeeklyErrorResponse(error);
	}
}
