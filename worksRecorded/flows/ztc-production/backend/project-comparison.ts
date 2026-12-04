import { createHash } from "node:crypto";
import { Prisma } from "@prisma/client";
import defaultConfig from "@/components/sitediary/configs/ZTC/siteDiaryRecordsMap.json";
import {
	ZTC_PROJECT_COMPARISON_VERSION,
	type ZtcComparisonResult,
} from "@/flows/ztc-production/lib/ztc-project-comparison";
import type { ZtcRateProject } from "@/flows/ztc-production/lib/ztc-rate-resolver";
import {
	buildZtcNotCancelledWhere,
	ZTC_CANCELLED_SESSION_PREFIX,
} from "@/flows/ztc-production/lib/ztc-session-markers";
import { resolveFlowModuleKeyForRuntime } from "@/lib/flows/resolve-flow-module-server";
import { FLOW_MODULE_KEYS } from "@/lib/flows/types";
import { prisma } from "@/lib/utils/db";
import { requireUser } from "@/lib/utils/requireUser";
import { buildZtcProjectComparison } from "./project-comparison-summary";

export async function getZtcComparisonContext() {
	const user = await requireUser();
	const account = await prisma.user.findUnique({
		where: { id: user.id },
		select: { organizationId: true },
	});
	const organizationId = account?.organizationId;
	if (
		!organizationId ||
		(await resolveFlowModuleKeyForRuntime({ organizationId })) !==
			FLOW_MODULE_KEYS.ZTC_PRODUCTION
	)
		return null;
	return { organizationId, scope: `${user.id}:${organizationId}` };
}

const formatVersion = createHash("sha256")
	.update(JSON.stringify([ZTC_PROJECT_COMPARISON_VERSION, defaultConfig]))
	.digest("hex");

export async function loadZtcProjectComparison(
	db: Prisma.TransactionClient,
	context: { organizationId: string; scope: string },
	known: unknown,
	getRates: (config: Record<string, unknown>) => ZtcRateProject[],
): Promise<ZtcComparisonResult> {
	const sites = await db.site.findMany({
		where: { organizationId: context.organizationId },
		select: { id: true, name: true },
		orderBy: { name: "asc" },
	});
	const previous =
		known && typeof known === "object" && !Array.isArray(known)
			? (known as Record<string, unknown>)
			: {};
	const metadata = sites.length
		? await db.$queryRaw<{ siteId: string; revision: string }[]>(Prisma.sql`
    WITH records AS (
      SELECT r."siteId", md5(string_agg(md5(jsonb_build_array(
        r.id, r."Date", r."Date_Custom_1", r."createdAt", r."Location", r."Location_Custom_1", r."Location_Custom_2",
        r."Works", r."Works_Custom_1", r."Works_Custom_2", r."Units",
        r."Amounts", r."WorkersInvolved", r."TimeInvolved", r."Comments_Custom_2"
      )::text), '' ORDER BY r.id)) AS revision
      FROM "ZTCrecords" r
      WHERE r."organizationId" = ${context.organizationId}
        AND r."siteId" IN (${Prisma.join(sites.map((site) => site.id))})
        AND r."Date_Custom_2" IS NOT NULL AND r."Date" IS NOT NULL
        AND r."Works" IS NOT NULL AND r."Works" <> ''
        AND (r."Comments_Custom_1" IS NULL OR left(r."Comments_Custom_1", length(${ZTC_CANCELLED_SESSION_PREFIX})) <> ${ZTC_CANCELLED_SESSION_PREFIX})
      GROUP BY r."siteId"
    )
    SELECT s.id AS "siteId", md5(jsonb_build_array(${formatVersion}::text, s.name, records.revision, c."siteDiaryRecordsMap")::text) AS revision
    FROM "Site" s LEFT JOIN records ON records."siteId" = s.id
      LEFT JOIN "ZtcSiteConfiguration" c ON c."siteId" = s.id
    WHERE s."organizationId" = ${context.organizationId}
      AND s.id IN (${Prisma.join(sites.map((site) => site.id))})
  `)
		: [];
	const revisions = new Map(
		metadata.map((item) => [item.siteId, item.revision]),
	);
	if (sites.some((site) => !revisions.has(site.id)))
		throw new Error("Neizdevās pārbaudīt projektu izmaiņas.");
	const changed = sites.filter(
		(site) => previous[site.id] !== revisions.get(site.id),
	);
	const changedIds = changed.map((site) => site.id);
	const [rows, configs] = changedIds.length
		? await Promise.all([
				db.ztcRecords.findMany({
					where: {
						organizationId: context.organizationId,
						siteId: { in: changedIds },
						Date_Custom_2: { not: null },
						NOT: [{ Date: null }, { Works: null }, { Works: "" }],
						AND: [buildZtcNotCancelledWhere()],
					},
					orderBy: [
						{ Date: "desc" },
						{ Date_Custom_1: "desc" },
						{ createdAt: "desc" },
						{ id: "desc" },
					],
					select: {
						siteId: true,
						Date: true,
						Location: true,
						Location_Custom_1: true,
						Location_Custom_2: true,
						Works: true,
						Works_Custom_1: true,
						Works_Custom_2: true,
						Units: true,
						Amounts: true,
						WorkersInvolved: true,
						TimeInvolved: true,
						Comments_Custom_2: true,
					},
				}),
				db.ztcSiteConfiguration.findMany({
					where: { siteId: { in: changedIds } },
					select: { siteId: true, siteDiaryRecordsMap: true },
				}),
			])
		: [[], []];
	const rowsBySite = new Map<string, typeof rows>();
	for (const row of rows) {
		if (!row.siteId) continue;
		const bucket = rowsBySite.get(row.siteId) ?? [];
		bucket.push(row);
		rowsBySite.set(row.siteId, bucket);
	}
	const configsBySite = new Map(
		configs.map((config) => [config.siteId, config.siteDiaryRecordsMap]),
	);
	return {
		status: "ok",
		scope: context.scope,
		siteIds: sites.map((site) => site.id),
		checkedAt: new Date().toISOString(),
		changedSites: changed.map((site) => {
			const config = configsBySite.get(site.id);
			const saved =
				config && typeof config === "object" && !Array.isArray(config)
					? (config as Record<string, unknown>)
					: {};
			const other =
				saved.otherSettings &&
				typeof saved.otherSettings === "object" &&
				!Array.isArray(saved.otherSettings)
					? (saved.otherSettings as Record<string, unknown>)
					: {};
			return {
				siteId: site.id,
				name: site.name,
				revision: revisions.get(site.id) ?? "",
				...buildZtcProjectComparison(
					(rowsBySite.get(site.id) ?? []).flatMap((row) =>
						row.Date
							? [
									{
										...row,
										Date: row.Date,
									},
								]
							: [],
					),
					getRates({
						...defaultConfig,
						otherSettings: { ...defaultConfig.otherSettings, ...other },
					}),
				),
			};
		}),
	};
}
