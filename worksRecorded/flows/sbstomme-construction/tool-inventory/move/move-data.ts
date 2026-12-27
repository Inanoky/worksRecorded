import "server-only";
import type { Prisma } from "@prisma/client";
import { SB_STOMME_ORGANIZATION_ID } from "@/flows/default-construction/sb-stomme-inline-plan/model";
import { readInventoryProjects } from "../data";
import { readManagerActor } from "../manager-tools";
import type { MoveInventory } from "./move-model";

export async function readMoveInventory(
	db: Prisma.TransactionClient,
	userId: string,
): Promise<MoveInventory | null> {
	const organizationId = SB_STOMME_ORGANIZATION_ID;
	const user = await db.user.findFirst({
		where: { id: userId, organizationId, status: "active" },
		select: { lastSelectedSiteIdforWhatsapp: true },
	});
	const siteId = user?.lastSelectedSiteIdforWhatsapp;
	if (!siteId || !(await readManagerActor(db, organizationId, siteId, userId)))
		return null;
	const [projects, tools] = await Promise.all([
		readInventoryProjects(db, organizationId),
		db.sbStommeTool.findMany({
			where: { organizationId, writtenOffAt: null },
			select: {
				id: true,
				revision: true,
				name: true,
				model: true,
				manufacturer: true,
				serialNumber: true,
				locationKind: true,
				locationSiteId: true,
				locationName: true,
				photo: { select: { updatedAt: true } },
			},
			orderBy: [{ name: "asc" }, { id: "asc" }],
		}),
	]);
	const site = projects.find((p) => p.id === siteId);
	if (!site) return null;
	return {
		site,
		projects,
		tools: tools.map(({ photo, ...tool }) => ({
			...tool,
			photoUpdatedAt: photo?.updatedAt.toISOString() ?? null,
		})),
	};
}
