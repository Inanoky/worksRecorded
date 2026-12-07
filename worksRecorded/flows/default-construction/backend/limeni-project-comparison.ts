import "server-only";

import { isFimaDiary } from "@/lib/fima/diary-collaboration";
import { prisma } from "@/lib/utils/db";
import { LIMENI_ORGANIZATION_ID } from "../lib/diary-photos";
import { readForma2DrawingQuantities } from "../lib/forma2-drawing-quantities";
import {
	type LimeniProjectComparisonData,
	summarizeLimeniJournalComparison,
	summarizeLimeniProjectComparison,
} from "../lib/limeni-project-comparison";
import {
	analyticsRoot,
	getForma2DocumentState,
	loadDefaultConstructionForma2Data,
} from "./forma2-data-read";

type ComparisonSite = {
	id: string;
	name: string;
	organizationId: string | null;
	siteDiaryRecordsMap: unknown;
	bisCaseId: string | null;
};

async function loadJournalProjects(
	projects: readonly ComparisonSite[],
): Promise<LimeniProjectComparisonData["projects"]> {
	if (!projects.length) return [];
	const dataBySite = new Map(
		(
			await prisma.site.findMany({
				where: {
					id: { in: projects.map(({ id }) => id) },
					organizationId: LIMENI_ORGANIZATION_ID,
				},
				select: {
					id: true,
					sitediaryrecords: {
						where: { archivedAt: null },
						orderBy: [{ Date: "desc" }, { createdAt: "desc" }],
						select: {
							id: true,
							Date: true,
							Works: true,
							Location: true,
							Units: true,
							Amounts: true,
							Comments: true,
							Comments_Custom_1: true,
							evalMetadata: true,
						},
					},
					Documents: {
						where: {
							documentType: {
								in: ["limeni-visual-v1", "limeni-visual-preview-v1"],
							},
						},
						select: {
							id: true,
							documentType: true,
							documentName: true,
							description: true,
							url: true,
							createdAt: true,
						},
					},
				},
			})
		).map((site) => [site.id, site]),
	);
	return projects.flatMap((site) => {
		const data = dataBySite.get(site.id);
		if (!data) return [];
		return [
			{
				id: site.id,
				name: site.name,
				source: "journal" as const,
				...summarizeLimeniJournalComparison(
					data.sitediaryrecords,
					readForma2DrawingQuantities(data.Documents),
					(site.siteDiaryRecordsMap ?? {}) as Record<string, unknown>,
				),
			},
		];
	});
}

async function loadEstimateProjects(
	projects: readonly ComparisonSite[],
	roots: ReadonlyMap<string, Record<string, unknown>>,
): Promise<LimeniProjectComparisonData["projects"]> {
	const results: LimeniProjectComparisonData["projects"] = [];
	for (let offset = 0; offset < projects.length; offset += 4) {
		const batch = await Promise.all(
			projects.slice(offset, offset + 4).map(async (site) => {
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
					source: "forma2" as const,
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
	return results;
}

export async function loadLimeniProjectComparison(
	sites: readonly ComparisonSite[],
): Promise<LimeniProjectComparisonData> {
	const projects = sites.filter(
		(site) =>
			site.organizationId === LIMENI_ORGANIZATION_ID &&
			!(site.bisCaseId && isFimaDiary(site.siteDiaryRecordsMap)),
	);
	if (!projects.length) return { projects: [] };
	const analytics = await prisma.analytics.findMany({
		where: { siteId: { in: projects.map(({ id }) => id) } },
		select: { siteId: true, currentWeekProgress: true },
	});
	const roots = new Map(
		analytics.flatMap(({ siteId, currentWeekProgress }) => {
			const root = analyticsRoot(currentWeekProgress);
			return siteId &&
				getForma2DocumentState(root).state.document?.positions.length
				? [[siteId, root] as const]
				: [];
		}),
	);
	const [estimate, journal] = await Promise.all([
		loadEstimateProjects(
			projects.filter(({ id }) => roots.has(id)),
			roots,
		),
		loadJournalProjects(projects.filter(({ id }) => !roots.has(id))),
	]);
	return { projects: [...estimate, ...journal] };
}
