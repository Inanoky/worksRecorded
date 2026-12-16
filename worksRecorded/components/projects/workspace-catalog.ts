import "server-only";
import { createHash } from "node:crypto";
import {
	dashboardSitesWhere,
	loadDashboardAccount,
} from "@/lib/dashboard/dashboard-request-data";
import { prisma } from "@/lib/utils/db";
import { isSuperUserId } from "@/lib/utils/super-user";

export function workspaceCatalogScope(
	userId: string,
	organizationId: string | null,
) {
	return `${userId}:${organizationId ?? "admin"}`;
}

export function workspaceCatalogRevision(
	sites: ReadonlyArray<{
		id: string;
		name: string;
		description: string | null;
		imageUrl: string | null;
		organizationId: string | null;
		bisCaseId: string | null;
	}>,
	language: string,
) {
	return createHash("sha256")
		.update(
			JSON.stringify([
				language,
				sites.map((s) => [
					s.id,
					s.name,
					s.description,
					s.imageUrl,
					s.organizationId,
					s.bisCaseId,
				]),
			]),
		)
		.digest("hex");
}
export async function loadWorkspaceCatalogRevision(userId: string) {
	const account = await loadDashboardAccount(userId);
	const organizationId = account?.organizationId ?? null;
	const admin = isSuperUserId(userId);
	const sites = await prisma.site.findMany({
		where: dashboardSitesWhere(organizationId, admin, userId),
		select: {
			id: true,
			name: true,
			description: true,
			imageUrl: true,
			organizationId: true,
			bisCaseId: true,
		},
		orderBy: [{ createdAt: "desc" }, { id: "desc" }],
	});
	const language = admin ? "en" : (account?.organization?.orgLanguage ?? "en");
	return {
		revision: workspaceCatalogRevision(sites, language),
		scope: workspaceCatalogScope(userId, organizationId),
	};
}
