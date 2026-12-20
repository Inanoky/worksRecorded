import * as XLSX from "xlsx";
import { requireSbStommeDiaryAccess } from "@/flows/sbstomme-construction/diary-access";
import { readInternalReportData } from "@/flows/sbstomme-construction/internal-report-data";
import {
	internalReportRequestSchema,
	reportDateRange,
} from "@/flows/sbstomme-construction/internal-report-query";
import { buildInternalReportWorkbook } from "@/flows/sbstomme-construction/internal-report-workbook";
import { createPerfTrace } from "@/lib/observability/perf";
import { prisma } from "@/lib/utils/db";
import { requireUser } from "@/lib/utils/requireUser";

export const runtime = "nodejs";
const headers = { "Cache-Control": "private, no-store" };

export async function POST(
	request: Request,
	{ params }: { params: Promise<{ siteId: string }> },
) {
	const { siteId } = await params;
	const trace = createPerfTrace({
		route: "/api/sites/[siteId]/sbstomme/reports/export",
		category: "api",
		siteId,
	});
	const selection = internalReportRequestSchema.safeParse(
		await request.json().catch(() => null),
	);
	if (!selection.success) {
		trace.end({ status: 400 });
		return Response.json(
			{ error: "Pārbaudiet periodu un izvēlētās atskaites." },
			{ status: 400, headers },
		);
	}
	const user = await trace.measure("auth", () =>
		requireUser().catch(() => null),
	);
	if (!user?.id) {
		trace.end({ status: 401 });
		return Response.json(
			{ error: "Pieslēdzieties atkārtoti." },
			{ status: 401, headers },
		);
	}

	try {
		const range = reportDateRange(selection.data.period);
		const data = await prisma.$transaction(
			async (tx) => {
				try {
					const { site } = await requireSbStommeDiaryAccess(
						tx,
						siteId,
						user.id,
						trace,
					);
					return trace.measure("reportData", () =>
						readInternalReportData(tx, site, range),
					);
				} catch (error) {
					if (
						error instanceof Error &&
						error.message === "Nav piekļuves projektam."
					)
						return null;
					throw error;
				}
			},
			{ isolationLevel: "RepeatableRead", timeout: 15_000 },
		);
		if (!data) {
			trace.end({ status: 403 });
			return Response.json(
				{ error: "Nav piekļuves projekta atskaitēm." },
				{ status: 403, headers },
			);
		}
		const bytes = await trace.measure(
			"excel",
			() =>
				XLSX.write(buildInternalReportWorkbook(data, selection.data), {
					type: "array",
					bookType: "xlsx",
				}) as Uint8Array,
		);
		const project =
			data.projectName
				.normalize("NFKD")
				.replace(/\p{M}/gu, "")
				.toLowerCase()
				.replace(/[^a-z0-9]+/g, "-")
				.replace(/^-|-$/g, "")
				.slice(0, 80) || "projekts";
		const period =
			selection.data.period.type === "month"
				? selection.data.period.month
				: range.from && range.through
					? `${range.from}-${range.through}`
					: "viss-periods";
		trace.end({
			status: 200,
			extra: {
				records: data.facts.length,
				sheets: selection.data.sheets.length,
			},
		});
		return new Response(new Uint8Array(bytes), {
			headers: {
				...headers,
				"Content-Type":
					"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
				"Content-Disposition": `attachment; filename="atskaites-${project}-${period}.xlsx"`,
			},
		});
	} catch (error) {
		trace.fail(error, { status: 503 });
		return Response.json(
			{ error: "Neizdevās sagatavot Excel atskaiti." },
			{ status: 503, headers },
		);
	}
}
