import "server-only";
import type { Prisma } from "@prisma/client";
import { readSbStommeOwnerAccess } from "@/flows/sbstomme-construction/owner-access";
import type { ToolLocation } from "./model";

export type ToolWriteOffScope = { company: boolean; projectIds: Set<string> };

export async function readToolWriteOffScope(
	db: Prisma.TransactionClient,
	organizationId: string,
	userId: string,
): Promise<ToolWriteOffScope> {
	if (await readSbStommeOwnerAccess(db, userId, organizationId))
		return { company: true, projectIds: new Set() };
	const [memberships, ownedSites] = await Promise.all([
		db.sbStommeProjectMember.findMany({
			where: {
				userId,
				workerId: null,
				site: { organizationId },
				user: { organizationId, status: "active" },
			},
			select: {
				siteId: true,
				role: true,
				approvedAt: true,
				approvedByUserId: true,
			},
		}),
		db.site.findMany({
			where: {
				organizationId,
				userId,
				organization: { users: { some: { id: userId, status: "active" } } },
			},
			select: { id: true },
		}),
	]);
	const explicitSites = new Set(memberships.map(({ siteId }) => siteId));
	const projectIds = new Set(
		memberships
			.filter(
				(member) =>
					member.role === "project_manager" &&
					member.approvedAt &&
					member.approvedByUserId,
			)
			.map(({ siteId }) => siteId),
	);
	for (const { id } of ownedSites) {
		if (!explicitSites.has(id)) projectIds.add(id);
	}
	return { company: false, projectIds };
}

export function canWriteOffTool(
	scope: ToolWriteOffScope,
	tool: ToolLocation & { writtenOffAt: Date | null },
) {
	return (
		!tool.writtenOffAt &&
		(scope.company ||
			(tool.locationKind === "project" &&
				tool.locationSiteId !== null &&
				scope.projectIds.has(tool.locationSiteId)))
	);
}
