import { readClientAdditionalSource } from "@/flows/sbstomme-construction/client-additional-data";
import { clientAdditionalPeriodSchema } from "@/flows/sbstomme-construction/client-additional-report";
import {
	clientReportHeaders,
	clientWeeklyErrorResponse,
	withClientAdditionalAccess,
} from "@/flows/sbstomme-construction/client-weekly-access";
import { ClientWeeklyError } from "@/flows/sbstomme-construction/client-weekly-report";

export const runtime = "nodejs";

export async function GET(
	request: Request,
	{ params }: { params: Promise<{ siteId: string }> },
) {
	try {
		const { siteId } = await params;
		const query = new URL(request.url).searchParams;
		const period = clientAdditionalPeriodSchema.safeParse({
			from: query.get("from"),
			through: query.get("through"),
		});
		if (!period.success)
			throw new ClientWeeklyError(400, "Pārbaudiet atskaites periodu.");
		const data = await withClientAdditionalAccess(siteId, (tx, { site }) =>
			readClientAdditionalSource(tx, site, period.data),
		);
		return Response.json(data, { headers: clientReportHeaders });
	} catch (error) {
		return clientWeeklyErrorResponse(error);
	}
}
