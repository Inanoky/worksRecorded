import "server-only";

import { prisma } from "@/lib/utils/db";
import type { DemoCopiedWork } from "../bis-settings";
import { DEMO_SITE_ID } from "../constants";
import { demoBisSelectionId } from "./production-bis";

export async function getDemoCopiedWorks(
	caseId: string,
): Promise<DemoCopiedWork[]> {
	const rows = await prisma.sitediaryrecords.findMany({
		where: {
			siteId: DEMO_SITE_ID,
			archivedAt: null,
			Date: { not: null },
			evalMetadata: { path: ["ozoluStirnuCopy", "caseId"], equals: caseId },
		},
		select: {
			id: true,
			Date: true,
			Works: true,
			Location: true,
			Amounts: true,
			Units: true,
			Comments: true,
			evalMetadata: true,
		},
		orderBy: [{ Date: "desc" }, { Works: "asc" }, { id: "asc" }],
		take: 5,
	});

	return rows.flatMap((row) => {
		const link = (
			row.evalMetadata as { ozoluStirnuCopy?: { recordId?: unknown } } | null
		)?.ozoluStirnuCopy;
		const bisId = demoBisSelectionId.safeParse(link?.recordId);
		if (!row.Date || !row.Works || !bisId.success) return [];
		return [
			{
				id: row.id,
				date: row.Date.toISOString(),
				work: row.Works,
				location: row.Location,
				quantity: row.Amounts,
				unit: row.Units,
				description: row.Comments,
				bisId: bisId.data,
			},
		];
	});
}
