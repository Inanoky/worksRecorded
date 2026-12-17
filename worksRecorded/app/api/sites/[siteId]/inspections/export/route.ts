import * as XLSX from "xlsx";
import { approvedActor } from "@/flows/sbstomme-construction/access";
import {
	inspectionNumber,
	inspectionProblemNames,
	inspectionWeek,
} from "@/flows/sbstomme-construction/inspection-fields";
import { prisma } from "@/lib/utils/db";
import { requireUser } from "@/lib/utils/requireUser";

export async function GET(
	request: Request,
	{ params }: { params: Promise<{ siteId: string }> },
) {
	const [{ siteId }, user] = await Promise.all([params, requireUser()]);
	const access = await approvedActor(prisma, siteId, {
		kind: "user",
		id: user.id,
	});
	if (!access || access.actor.role === "worker")
		return new Response(null, { status: 404 });
	const { start, end } = inspectionWeek(
		new URL(request.url).searchParams.get("week"),
	);
	const reports = await prisma.sbStommeInspection.findMany({
		where: {
			siteId,
			organizationId: access.organizationId,
			approvedAt: { not: null },
			inspectionDate: { gte: start, lt: end },
		},
		orderBy: [{ inspectionDate: "asc" }, { number: "asc" }],
		include: { site: { select: { name: true } } },
	});
	const workbook = XLSX.utils.book_new();
	const sheet = XLSX.utils.aoa_to_sheet([
		[
			"Nr.",
			"Projekts",
			"Pārbaudes datums",
			"Piegādātājs",
			"Sastādītājs",
			"Rezultāts",
			"Apraksts",
			"Foto saites",
		],
		...reports.map((row) => [
			inspectionNumber(row.number),
			row.site.name,
			row.inspectionDate.toISOString().slice(0, 10),
			row.supplier,
			row.submittedBy,
			inspectionProblemNames(row.problems),
			row.description,
			row.photos.join("\n"),
		]),
	]);
	sheet["!cols"] = [12, 24, 18, 30, 25, 30, 42, 42].map((wch) => ({ wch }));
	XLSX.utils.book_append_sheet(workbook, sheet, "Pieņemšanas kontrole");
	const bytes: Uint8Array = XLSX.write(workbook, {
		type: "array",
		bookType: "xlsx",
	});
	return new Response(new Uint8Array(bytes), {
		headers: {
			"Content-Type":
				"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
			"Content-Disposition": `attachment; filename="pienemsanas-kontrole-${start.toISOString().slice(0, 10)}.xlsx"`,
			"Cache-Control": "private, no-store",
		},
	});
}
