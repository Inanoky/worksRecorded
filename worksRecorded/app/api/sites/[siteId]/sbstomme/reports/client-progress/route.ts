import { readClientProgressReport } from "@/flows/sbstomme-construction/client-progress-data";
import {
	clientProgressRange,
	clientProgressSelection,
} from "@/flows/sbstomme-construction/client-progress-report";
import { buildClientProgressWorkbook } from "@/flows/sbstomme-construction/client-progress-workbook";
import {
	clientReportHeaders,
	clientWeeklyErrorResponse,
	withClientProgressAccess,
} from "@/flows/sbstomme-construction/client-weekly-access";
import { ClientWeeklyError } from "@/flows/sbstomme-construction/client-weekly-report";
import { reportProjectFilenameSegment } from "@/flows/sbstomme-construction/report-filename";

export const runtime = "nodejs";

export async function GET(
	request: Request,
	{ params }: { params: Promise<{ siteId: string }> },
) {
	try {
		const { siteId } = await params;
		const query = new URL(request.url).searchParams;
		const input = clientProgressSelection.safeParse({
			mode: query.get("mode"),
			date: query.get("date"),
		});
		if (!input.success)
			throw new ClientWeeklyError(
				400,
				"Izvēlieties dienu vai nedēļu un derīgu datumu.",
			);
		const range = clientProgressRange(input.data);
		const report = await withClientProgressAccess(
			siteId,
			(tx, { site, userId }) =>
				readClientProgressReport(tx, site, userId, range),
		);
		const bytes = await buildClientProgressWorkbook(report);
		const project =
			reportProjectFilenameSegment(report.project.name) || "project";
		const period = range.mode === "week" ? range.isoWeek : range.from;
		return new Response(new Uint8Array(bytes), {
			headers: {
				...clientReportHeaders,
				"Content-Type":
					"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
				"Content-Disposition": `attachment; filename="progress-${project}-${period}.xlsx"`,
			},
		});
	} catch (error) {
		return clientWeeklyErrorResponse(error);
	}
}
