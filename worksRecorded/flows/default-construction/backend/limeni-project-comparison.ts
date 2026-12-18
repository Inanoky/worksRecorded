import "server-only";

import { createHash } from "node:crypto";
import { unstable_cache } from "next/cache";
import {
	loadDashboardAccount,
	loadDashboardFlowModuleKey,
} from "@/lib/dashboard/dashboard-request-data";
import { isFimaDiary } from "@/lib/fima/diary-collaboration";
import { FLOW_MODULE_KEYS } from "@/lib/flows/types";
import { prisma } from "@/lib/utils/db";
import { isSuperUserId } from "@/lib/utils/super-user";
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

export async function getLimeniComparisonScope(userId: string) {
	if (isSuperUserId(userId)) return null;
	const account = await loadDashboardAccount(userId);
	if (
		account?.organizationId !== LIMENI_ORGANIZATION_ID ||
		(await loadDashboardFlowModuleKey(account.organizationId, false)) !==
			FLOW_MODULE_KEYS.DEFAULT_CONSTRUCTION
	)
		return null;
	return `${userId}:${account.organizationId}`;
}

// Include the calculation version in the server cache and in conditional responses.
const calculationVersion =
	process.env.VERCEL_GIT_COMMIT_SHA ?? "limeni-comparison-v2";

export async function readLimeniComparisonRevision(scope: string) {
	const rows = await prisma.$queryRaw<Array<{ id: string; revision: string }>>`
		WITH sites AS MATERIALIZED (
			SELECT id, xmin, ctid FROM public."Site"
			WHERE "organizationId" = ${LIMENI_ORGANIZATION_ID}
		), revisions AS (
			SELECT id, 's' || id || ':' || xmin::text || ':' || ctid::text AS value FROM sites
			UNION ALL
			SELECT s.id, 'r' || t.id || ':' || t.xmin::text || ':' || t.ctid::text
			FROM public.sitediaryrecords t JOIN sites s ON s.id = t."siteId"
			WHERE t."archivedAt" IS NULL
			UNION ALL
			SELECT s.id, 'a' || t.id || ':' || t.xmin::text || ':' || t.ctid::text
			FROM public.analytics t JOIN sites s ON s.id = t."siteId"
			UNION ALL
			SELECT s.id, 'm' || t.id || ':' || t.xmin::text || ':' || t.ctid::text
			FROM public."BISmaterialRecords" t JOIN sites s ON s.id = t."siteId"
			UNION ALL
			SELECT s.id, 'd' || t.id || ':' || t.xmin::text || ':' || t.ctid::text
			FROM public."Documents" t JOIN sites s ON s.id = t."siteId"
			WHERE t."documentType" IN ('limeni-visual-v1', 'limeni-visual-preview-v1')
		)
		SELECT id, md5(string_agg(value, ',' ORDER BY value)) AS revision
		FROM revisions GROUP BY id ORDER BY id
	`;
	const revisions = new Map(rows.map(({ id, revision }) => [id, revision]));
	const hash = createHash("sha256")
		.update(JSON.stringify([scope, calculationVersion, ...revisions]))
		.digest("hex");
	return { etag: `"${hash}"`, revisions };
}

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

async function calculateProjects(ids: string[]) {
	const sites = await prisma.site.findMany({
		where: { organizationId: LIMENI_ORGANIZATION_ID, id: { in: ids } },
		select: {
			id: true,
			name: true,
			organizationId: true,
			siteDiaryRecordsMap: true,
			bisCaseId: true,
		},
	});
	const projects = sites.filter(
		(site) =>
			site.organizationId === LIMENI_ORGANIZATION_ID &&
			!(site.bisCaseId && isFimaDiary(site.siteDiaryRecordsMap)),
	);
	if (!projects.length) return [];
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
	return [...estimate, ...journal];
}

type Project = LimeniProjectComparisonData["projects"][number];

// Cache lookups finish independently. Coalesce misses so the first visit still
// reads journal projects together and limits concurrent Forma 2 calculations.
function createBatchLoader() {
	let queue: string[] = [];
	let batch: Promise<Map<string, Project>> | undefined;
	let previous: Promise<void> = Promise.resolve();
	return async (id: string) => {
		queue.push(id);
		if (!batch) {
			batch = new Promise<void>((resolve) => setTimeout(resolve, 10)).then(
				async () => {
					const ids = queue;
					queue = [];
					batch = undefined;
					const projects = previous.then(() => calculateProjects(ids));
					previous = projects.then(
						() => {},
						() => {},
					);
					return new Map(
						(await projects).map((project) => [project.id, project]),
					);
				},
			);
		}
		return (await batch).get(id) ?? null;
	};
}

export async function loadLimeniProjectComparison(
	revisions: ReadonlyMap<string, string>,
): Promise<LimeniProjectComparisonData> {
	const load = createBatchLoader();
	// Only the server's Līmeni revision query supplies IDs. The data is identical
	// across authorized members, while the HTTP response and ETag are user-scoped.
	const results = await Promise.all(
		Array.from(revisions, ([id, revision]) =>
			unstable_cache(
				() => load(id),
				[
					"limeni-project-comparison",
					LIMENI_ORGANIZATION_ID,
					calculationVersion,
					id,
					revision,
				],
				{ revalidate: false },
			)(),
		),
	);
	return {
		projects: results.filter((project): project is Project => project !== null),
	};
}
