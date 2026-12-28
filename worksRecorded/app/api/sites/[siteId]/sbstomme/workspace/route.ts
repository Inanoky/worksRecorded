import { z } from "zod";
import { readProjectSettings } from "@/app/dashboard/sites/[siteId]/settings/load-settings";
import { getWorkspaceAccess } from "@/components/projects/workspace-access";
import { sbScope } from "@/components/projects/workspace-store";
import { readReportPeople } from "@/flows/sbstomme-construction/internal-report-data";
import { getSbStommeOwnerProjects } from "@/flows/sbstomme-construction/owner-data";
import { sectionResponse } from "@/flows/sbstomme-construction/workspace-response";
import { FLOW_MODULE_KEYS } from "@/lib/flows/types";
import { prisma } from "@/lib/utils/db";
import { getSbStommeTeam } from "@/server/actions/sbstomme-access";
import { getSbStommeDiary } from "@/server/actions/sbstomme-diary";
import {
	getConfig,
	getConstructionDiaryFilterOptions,
	getSiteDiaryMediaOnlyDays,
	getSiteDiaryRecordsPage,
} from "@/server/actions/site-diary-actions";

const labels = z.array(z.string().max(2000)).max(500).optional();
const schema = z.object({
	scope: z.string(),
	section: z.enum([
		"journal",
		"config",
		"filters",
		"media",
		"people",
		"settings",
		"owner",
		"review",
		"team",
	]),
	query: z
		.object({
			page: z.number().int().positive().max(100000),
			workFilters: labels,
			floorFilters: labels,
			sbStommeWorkerFilters: labels,
			keyword: z.string().max(2000).optional(),
			dateFrom: z.string().max(20).optional(),
			dateTo: z.string().max(20).optional(),
			sbStommeInspectionStatus: z.enum(["approved", "pending"]).optional(),
			sbStommeDeviationStatus: z.enum(["open", "resolved"]).optional(),
		})
		.optional(),
	known: z.record(z.string(), z.string()).optional(),
});

export async function POST(
	request: Request,
	{ params }: { params: Promise<{ siteId: string }> },
) {
	const { siteId } = await params;
	const body = schema.safeParse(await request.json().catch(() => null));
	if (!body.success) return new Response(null, { status: 400 });
	const { section, scope, query, known } = body.data;
	const access = await getWorkspaceAccess(siteId);
	if (
		!access.organizationId ||
		access.flowModuleKey !== FLOW_MODULE_KEYS.SBSTOMME_CONSTRUCTION ||
		scope !== sbScope(access)
	)
		return new Response(null, { status: 403 });
	const options = {
		...query,
		flowId: "default" as const,
		sbStommeReview: true,
		pageSize: 75,
	};
	switch (section) {
		case "journal": {
			const page = await getSiteDiaryRecordsPage(siteId, options);
			return sectionResponse(request, page, page, known);
		}
		case "media":
			return sectionResponse(
				request,
				await getSiteDiaryMediaOnlyDays(siteId, options),
			);
		case "config":
			return sectionResponse(
				request,
				await getConfig(siteId, { flowId: "default" }),
			);
		case "filters":
			return sectionResponse(
				request,
				await getConstructionDiaryFilterOptions(siteId, {
					sbStommeReview: true,
				}),
			);
		case "settings":
			return sectionResponse(request, await readProjectSettings(access));
		case "people":
			return sectionResponse(
				request,
				await readReportPeople(prisma, siteId, access.organizationId),
			);
		case "owner": {
			const projects =
				access.sbStomme?.owner &&
				(await getSbStommeOwnerProjects(access.userId, access.organizationId));
			return projects
				? sectionResponse(request, projects)
				: new Response(null, { status: 403 });
		}
		case "team":
			return access.sbStommeRole
				? sectionResponse(request, await getSbStommeTeam(siteId))
				: new Response(null, { status: 403 });
		case "review":
			return sectionResponse(request, await getSbStommeDiary(siteId));
	}
}
