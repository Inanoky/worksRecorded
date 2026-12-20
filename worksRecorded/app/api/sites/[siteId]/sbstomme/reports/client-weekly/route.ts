import { z } from "zod";
import {
	clientReportHeaders,
	clientWeeklyErrorResponse,
	withClientWeeklyAccess,
} from "@/flows/sbstomme-construction/client-weekly-access";
import {
	ClientWeeklyError,
	clientWeek,
	clientWeeklySaveSchema,
} from "@/flows/sbstomme-construction/client-weekly-report";
import {
	readClientWeeklyEditor,
	saveClientWeeklyDraft,
} from "@/flows/sbstomme-construction/client-weekly-store";

export const runtime = "nodejs";
type Context = { params: Promise<{ siteId: string }> };

export async function GET(request: Request, { params }: Context) {
	try {
		const { siteId } = await params;
		const date = new URL(request.url).searchParams.get("week");
		if (date && !z.string().date().safeParse(date).success)
			throw new ClientWeeklyError(400, "Pārbaudiet nedēļas datumu.");
		const week = clientWeek(date ?? undefined);
		const data = await withClientWeeklyAccess(siteId, (tx, access) =>
			readClientWeeklyEditor(tx, access.site, week, access.canManageTeam),
		);
		return Response.json(data, { headers: clientReportHeaders });
	} catch (error) {
		return clientWeeklyErrorResponse(error);
	}
}

export async function PUT(request: Request, { params }: Context) {
	try {
		const { siteId } = await params;
		const input = clientWeeklySaveSchema.safeParse(
			await request.json().catch(() => null),
		);
		if (!input.success)
			throw new ClientWeeklyError(
				400,
				"Pārbaudiet melnrakstu. Klienta saturā nedrīkst būt stundas vai finanšu dati, atļauti līdz diviem foto.",
			);
		const week = clientWeek(input.data.week);
		const result = await withClientWeeklyAccess(
			siteId,
			(tx, access) =>
				saveClientWeeklyDraft(tx, access.site, week, access.userId, input.data),
			true,
		);
		return Response.json(result, { headers: clientReportHeaders });
	} catch (error) {
		return clientWeeklyErrorResponse(error);
	}
}
