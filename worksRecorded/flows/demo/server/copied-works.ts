import "server-only";

import { readProdevBisWorkLink } from "@/lib/site-diary/prodev-bis-work-link";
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
			WorkersInvolved: true,
			TimeInvolved: true,
			evalMetadata: true,
		},
		orderBy: [{ Date: "desc" }, { Works: "asc" }, { id: "asc" }],
		take: 5,
	});

	const links = rows.map((row) => ({
		row,
		copy: (
			row.evalMetadata as {
				ozoluStirnuCopy?: { recordId?: unknown; sourceId?: unknown };
			} | null
		)?.ozoluStirnuCopy,
	}));
	const sourceIds = links.flatMap(({ copy }) =>
		typeof copy?.sourceId === "string" ? [copy.sourceId] : [],
	);
	const sources = sourceIds.length
		? await prisma.sitediaryrecords.findMany({
				where: { id: { in: sourceIds } },
				select: { id: true, evalMetadata: true },
			})
		: [];
	const sourceById = new Map(
		sources.map((source) => [
			source.id,
			readProdevBisWorkLink(source.evalMetadata),
		]),
	);

	return links.flatMap(({ row, copy }) => {
		const bisId = demoBisSelectionId.safeParse(copy?.recordId);
		if (!row.Date || !row.Works || !bisId.success) return [];
		const sourceLink =
			typeof copy?.sourceId === "string"
				? sourceById.get(copy.sourceId)
				: undefined;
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
				bisStatus:
					sourceLink?.caseId === caseId && sourceLink.recordId === bisId.data
						? sourceLink.status
						: "draft",
				workers: row.WorkersInvolved,
				hours: row.TimeInvolved,
			},
		];
	});
}
