import "server-only";

import { isFimaDiary } from "@/lib/fima/diary-collaboration";
import { prisma } from "@/lib/utils/db";
import { LIMENI_ORGANIZATION_ID } from "../lib/diary-photos";
import {
	type LimeniProjectComparisonData,
	summarizeLimeniProjectComparison,
} from "../lib/limeni-project-comparison";
import {
	analyticsRoot,
	getForma2DocumentState,
	loadDefaultConstructionForma2Data,
} from "./forma2-data-read";

export async function loadLimeniProjectComparison(
	sites: ReadonlyArray<{
		id: string;
		name: string;
		organizationId: string | null;
		siteDiaryRecordsMap: unknown;
		bisCaseId: string | null;
	}>,
): Promise<LimeniProjectComparisonData> {
	const projects = sites.filter(
		(site) =>
			site.organizationId === LIMENI_ORGANIZATION_ID &&
			!(site.bisCaseId && isFimaDiary(site.siteDiaryRecordsMap)),
	);
	if (!projects.length) return { projects: [], projectsWithoutEstimate: 0 };
	const analytics = await prisma.analytics.findMany({
		where: { siteId: { in: projects.map(({ id }) => id) } },
		select: { siteId: true, currentWeekProgress: true },
	});
	const roots = new Map(
		analytics.flatMap(({ siteId, currentWeekProgress }) => {
			const root = analyticsRoot(currentWeekProgress);
			return getForma2DocumentState(root).state.document?.positions.length
				? [[siteId, root] as const]
				: [];
		}),
	);
	const withEstimate = projects.filter(({ id }) => roots.has(id));
	const results = [];
	for (let offset = 0; offset < withEstimate.length; offset += 4) {
		const batch = await Promise.all(
			withEstimate.slice(offset, offset + 4).map(async (site) => {
				const config = (site.siteDiaryRecordsMap ?? {}) as Record<
					string,
					unknown
				>;
				const data = await loadDefaultConstructionForma2Data(site.id, {
					authorized: {
						siteName: site.name,
						siteDiaryRecordsMap: config,
						bisCaseId: site.bisCaseId,
					},
					root: roots.get(site.id),
					includeDrawingQuantities: true,
				});
				return {
					id: site.id,
					name: site.name,
					...summarizeLimeniProjectComparison(
						{
							positions: data.state.document?.positions ?? [],
							sources: data.sources,
							allocations: data.state.allocations,
						},
						data.measuredQuantities,
						config,
					),
				};
			}),
		);
		results.push(...batch);
	}
	return {
		projects: results,
		projectsWithoutEstimate: projects.length - withEstimate.length,
	};
}
