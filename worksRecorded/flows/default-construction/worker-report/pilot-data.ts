import "server-only";
import { createHash, timingSafeEqual } from "node:crypto";
import type { NextRequest } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/utils/db";
import { LIMENI_ORGANIZATION_ID as org } from "../lib/diary-photos";
import { resolvedDrawingScale } from "../visual/drawing-scale";
import { VISUAL_DOCUMENT_TYPE } from "../visual/model";
import { isShareImageUrl } from "../visual/planning-share-model";
import {
	PREVIEW_DOCUMENT_TYPE,
	type PreparedPreview,
	readPreparedPreview,
} from "../visual/prepared-preview-model";
import { previewSource } from "../visual/preview-revision";
import { readLimitedBody } from "../visual/share-body";
import type { Catalog, Plan } from "./report";

const settings = z
	.object({
		tokenHash: z.string().regex(/^[a-f0-9]{64}$/),
		until: z.number().int().positive(),
		siteId: z.string().uuid(),
	})
	.strict();
export const reportCookie = "limeni-worker-access";
export function authenticate(request: NextRequest) {
	try {
		const config = settings.parse(
			JSON.parse(process.env.LIMENI_MOBILE_REPORT ?? "null"),
		);
		const authorization = request.headers.get("authorization");
		const token =
			authorization === null
				? request.cookies.get(reportCookie)?.value
				: /^Bearer ([\w-]{43})$/.exec(authorization)?.[1];
		if (!token || !/^[\w-]{43}$/.test(token) || Date.now() >= config.until)
			return null;
		return timingSafeEqual(
			createHash("sha256").update(token).digest(),
			Buffer.from(config.tokenHash, "hex"),
		)
			? { config, scannedToken: authorization === null ? undefined : token }
			: null;
	} catch {
		return null;
	}
}

export async function catalog({
	siteId,
	until,
}: z.infer<typeof settings>): Promise<Catalog> {
	const [staff, sites] = await Promise.all([
		prisma.workers.findMany({
			where: {
				OR: [
					{ organizationId: org },
					{ organizationId: null, Site: { organizationId: org } },
				],
			},
			select: { name: true, surname: true },
		}),
		prisma.site.findMany({
			where: { organizationId: org },
			select: {
				id: true,
				name: true,
				Documents: {
					where: { organizationId: org, documentType: VISUAL_DOCUMENT_TYPE },
					select: { id: true },
					take: 1,
				},
			},
		}),
	]);
	const workers = Array.from(
		new Set(
			staff
				.map((person) =>
					[person.name, person.surname].filter(Boolean).join(" ").trim(),
				)
				.filter(Boolean),
		),
	).sort((a, b) => a.localeCompare(b, "lv"));
	const projects = sites
		.map(({ id, name, Documents }) => ({
			id,
			name,
			hasPlans: Documents.length > 0,
		}))
		.sort((a, b) => a.name.localeCompare(b.name, "lv", { numeric: true }));
	return {
		workers,
		projects,
		initialSite: projects.some((p) => p.id === siteId) ? siteId : "",
		until,
	};
}
type InternalPlan = { plan: Plan; page?: PreparedPreview["pages"][number] };
const metadata = z.object({
	location: z.string().min(1),
	pageScales: z.record(z.string(), z.number().positive().max(10000)).nullish(),
});
async function loadPlans(siteId: string): Promise<InternalPlan[]> {
	const drawings = await prisma.$queryRaw<
		{ id: string; url: string; meta: unknown }[]
	>`
 SELECT d.id,d.url,jsonb_build_object('location', d.description::jsonb->'location','pageScales',d.description::jsonb->'pageScales') AS meta
 FROM "Documents" d JOIN "Site" s ON d."siteId"=s.id
 WHERE s.id=${siteId} AND s."organizationId"=${org} AND d."organizationId"=${org} AND d."documentType"=${VISUAL_DOCUMENT_TYPE}
 ORDER BY d."createdAt" DESC`;
	if (!drawings.length) return [];
	const items = drawings
		.map((d) => ({ ...d, source: previewSource(d.url) }))
		.map((d) => ({ ...d, previewId: `visual-preview:${d.id}:${d.source}` }));
	const manifests = await prisma.documents.findMany({
		where: {
			organizationId: org,
			siteId,
			documentType: PREVIEW_DOCUMENT_TYPE,
			id: { in: items.map((d) => d.previewId) },
		},
		select: { id: true, description: true },
	});
	const plans: InternalPlan[] = [];
	for (const d of items) {
		const parsed = metadata.safeParse(d.meta);
		if (!parsed.success) continue;
		const saved = readPreparedPreview(
			manifests.find((p) => p.id === d.previewId)?.description,
		);
		const pages = saved?.source === d.source ? saved.pages : [];
		const label = parsed.data.location;
		if (!pages.length) {
			plans.push({
				plan: {
					key: d.source,
					label,
					levels: [],
					width: 0,
					height: 0,
					scale: 0,
					reason: "Nav sagatavots plāns",
				},
			});
			continue;
		}
		for (const page of pages) {
			const scale =
				resolvedDrawingScale(page, parsed.data.pageScales?.[page.page]) ?? 0;
			const levels =
				page.tiles?.levels.map(({ width, height }) => ({ width, height })) ??
				[];
			const key = createHash("sha256")
				.update(JSON.stringify([d.id, d.source, page, scale, label]))
				.digest("hex");
			const reason = !scale
				? "Jāprecizē mērogs"
				: !isShareImageUrl(page.url)
					? "Nav pieejams attēls"
					: undefined;
			plans.push({
				plan: {
					key,
					label: pages.length > 1 ? `${label} · ${page.page}. lapa` : label,
					width: page.width,
					height: page.height,
					scale,
					levels,
					reason,
				},
				page,
			});
		}
	}
	return plans.sort((a, b) =>
		a.plan.label.localeCompare(b.plan.label, "lv", { numeric: true }),
	);
}

const manifests = new Map<
	string,
	{ time: number; promise: Promise<InternalPlan[]> }
>();
export function projectPlans(site: string, refresh = false) {
	const hit = manifests.get(site);
	if (hit && Date.now() - hit.time < (refresh ? 2000 : 60000))
		return hit.promise;
	if (manifests.size >= 12) manifests.clear();
	const promise = loadPlans(site).catch((err) => {
		manifests.delete(site);
		throw err;
	});
	manifests.set(site, { time: Date.now(), promise });
	return promise;
}

export async function drawingAsset(
	site: string,
	key: string,
	tile: string | null,
) {
	const match = (await projectPlans(site)).find((d) => d.plan.key === key);
	if (!match?.page || match.plan.reason) return null;
	let url = match.page.url;
	if (tile !== null) {
		const coords = /^(\d)\.(\d{1,3})$/.exec(tile);
		if (!coords) return null;
		url =
			match.page.tiles?.levels[Number(coords[1])]?.urls[Number(coords[2])] ??
			"";
	}
	if (!isShareImageUrl(url)) return null;
	const response = await fetch(url, {
		redirect: "error",
		cache: "no-store",
		signal: AbortSignal.timeout(12000),
	});
	const type = response.headers.get("content-type")?.split(";")[0];
	if (!response.ok || !type || !/^image\/(webp|png|jpeg)$/.test(type))
		throw Error("Drawing unavailable");
	return { type, bytes: await readLimitedBody(response.body, 3900000) };
}
