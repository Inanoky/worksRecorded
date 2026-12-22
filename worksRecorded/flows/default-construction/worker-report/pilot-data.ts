import "server-only";
import { createHash, timingSafeEqual } from "node:crypto";
import sharp from "sharp";
import { z } from "zod";
import { prisma } from "@/lib/utils/db";
import { LIMENI_ORGANIZATION_ID } from "../lib/diary-photos";
import { VISUAL_DOCUMENT_TYPE } from "../visual/model";
import {
	VISUAL_PLAN_TYPE,
	visualPlanAreasSchema,
} from "../visual/planning-model";
import { isShareImageUrl } from "../visual/planning-share-model";
import {
	PREVIEW_DOCUMENT_TYPE,
	type PreparedPreview,
	readPreparedPreview,
} from "../visual/prepared-preview-model";
import { previewSource } from "../visual/preview-revision";
import { readLimitedBody } from "../visual/share-body";
import { type Pilot, type Task, TEST_GROUP } from "./report";

const schema = z
	.object({
		tokenHash: z.string().regex(/^[a-f0-9]{64}$/),
		setupHash: z.string().regex(/^[a-f0-9]{64}$/),
		until: z.number().int().positive(),
		siteId: z.string().uuid(),
		taskId: z.string().uuid(),
		previousSendId: z.string().uuid(),
		groupId: z.string().regex(/^[0-9-]{10,31}@g\.us$/),
	})
	.strict();
export type Settings = z.infer<typeof schema>;
export function authenticate(request: Request, setup = false) {
	try {
		const config = schema.parse(
			JSON.parse(process.env.LIMENI_REPORT_PILOT ?? "null"),
		);
		const match = /^Bearer ([\w-]{43})$/.exec(
			request.headers.get("authorization") ?? "",
		);
		if (!match || Date.now() >= config.until) return null;
		const digest = createHash("sha256").update(match[1]).digest();
		return timingSafeEqual(
			digest,
			Buffer.from(setup ? config.setupHash : config.tokenHash, "hex"),
		)
			? config
			: null;
	} catch {
		return null;
	}
}

export const org = LIMENI_ORGANIZATION_ID;
export async function pilotSender(config: Settings) {
	const previous = await prisma.whatsAppTaskSend.findFirst({
		where: {
			id: config.previousSendId,
			siteId: config.siteId,
			organizationId: org,
			provider: "wasender",
			status: "sent",
			recipient: config.groupId,
			recipientLabel: TEST_GROUP,
		},
		select: { senderUserId: true, senderAddress: true },
	});
	if (!previous?.senderAddress || !/^\+?\d{8,15}$/.test(previous.senderAddress))
		throw Error("No verified pilot sender");
	return {
		owner: { organizationId: org, userId: previous.senderUserId },
		phone: `+${previous.senderAddress.replace(/^\+/, "")}`,
	};
}

export async function pilotData(config: Settings) {
	const siteId = config.siteId;
	const scope = { organizationId: org, siteId };
	const [site, docs, records] = await Promise.all([
		prisma.site.findFirstOrThrow({
			where: { id: siteId, organizationId: org },
			select: { name: true },
		}),
		prisma.documents.findMany({
			where: { ...scope, documentType: VISUAL_DOCUMENT_TYPE },
			orderBy: { createdAt: "desc" },
			select: { id: true, description: true, url: true },
		}),
		prisma.constructionPlan.findMany({
			where: {
				siteId,
				site: { organizationId: org },
				archivedAt: null,
				planType: VISUAL_PLAN_TYPE,
				geometryReviewRequired: false,
			},
			select: {
				id: true,
				version: true,
				work: true,
				visualDrawingId: true,
				visualAreas: true,
				visualPlanningContactId: true,
				location: true,
				startDate: true,
				date: true,
				quantity: true,
			},
			orderBy: [{ date: "desc" }, { id: "asc" }],
		}),
	]);
	const drawings = docs
		.flatMap((doc) => {
			const parsed = z
				.object({
					pageCount: z.literal(1),
					location: z.enum(["1. stāvs", "2. stāvs", "3. stāvs"]),
					pageScales: z.object({ "1": z.number().positive() }),
				})
				.safeParse(JSON.parse(doc.description));
			if (!parsed.success) return [];
			const source = previewSource(doc.url);
			return [
				{
					label: parsed.data.location,
					scale: parsed.data.pageScales["1"],
					id: doc.id,
					source,
					previewId: `visual-preview:${doc.id}:${source}`,
				},
			];
		})
		.sort((a, b) => a.label.localeCompare(b.label));
	const previews = await prisma.documents.findMany({
		where: {
			...scope,
			documentType: PREVIEW_DOCUMENT_TYPE,
			id: { in: drawings.map((d) => d.previewId) },
		},
		select: { id: true, description: true },
	});
	const pages: PreparedPreview["pages"] = [];
	const floors = drawings.flatMap((d, i) => {
		if (drawings.findIndex((item) => item.label === d.label) !== i) return [];
		const manifest = readPreparedPreview(
			previews.find((p) => p.id === d.previewId)?.description,
		);
		const page = manifest?.pages[0];
		if (!page || page.page !== 1 || manifest?.source !== d.source) return [];
		pages.push(page);
		return [
			{
				label: d.label,
				scale: d.scale,
				width: page.width,
				height: page.height,
				image: "",
				id: d.id,
			},
		];
	});
	const plans = records.flatMap((row) => {
		const parse = visualPlanAreasSchema.safeParse(row.visualAreas);
		if (
			!parse.success ||
			!row.startDate ||
			parse.data.areas.some((a) => a.page !== 1)
		)
			return [];
		const assignee =
			parse.data.organizationContact ?? row.visualPlanningContactId;
		const floor = floors.findIndex(
			(d) => d.id === row.visualDrawingId && d.label === row.location,
		);
		const type = /thermo/i.test(row.work)
			? "ThermoWhite"
			: /estrich|sausā betona grīda/i.test(row.work)
				? "Estrich"
				: null;
		if (floor < 0 || !assignee || !type) return [];
		const task: Task = {
			floor,
			type,
			work: row.work,
			quantity: row.quantity,
			start: row.startDate.toISOString().slice(0, 10),
			finish: row.date.toISOString().slice(0, 10),
			polygons: parse.data.areas.map((a) => a.polygon),
		};
		return [{ id: row.id, version: row.version, assignee, task }];
	});
	const seed = plans.find((p) => p.id === config.taskId);
	if (!seed) throw Error("Pilot task unavailable");
	const allowed = [
		seed,
		...plans.filter((p) => p !== seed && p.assignee === seed.assignee),
	].slice(0, 12);
	const data: Pilot = {
		site: site.name,
		worker: "Testa darbinieks",
		floors: floors.map(({ id, ...floor }) => floor),
		tasks: allowed.map((p) => p.task),
	};
	const revision = createHash("sha256")
		.update(
			JSON.stringify([
				data,
				drawings.map((d) => d.source),
				allowed.map((p) => [p.id, p.version]),
			]),
		)
		.digest("hex");
	return { data, revision, pages };
}

const cache = new Map<string, Promise<Buffer>>();
async function readTile(url: string) {
	if (!isShareImageUrl(url)) throw Error("Invalid tile");
	const response = await fetch(url, {
		redirect: "error",
		cache: "no-store",
		signal: AbortSignal.timeout(12000),
	});
	if (!response.ok) throw Error("Tile unavailable");
	return Buffer.from(await readLimitedBody(response.body, 3_000_000));
}
async function compose(page: PreparedPreview["pages"][number]) {
	const tiles = page.tiles;
	const level = tiles?.levels.find((l) => l.width === 4096);
	if (!tiles || !level || level.height > 4096 || level.urls.length > 16)
		throw Error("Missing high resolution tiles");
	const columns = Math.ceil(level.width / tiles.size);
	if (level.urls.length !== columns * Math.ceil(level.height / tiles.size))
		throw Error("Incomplete tiles");
	const layers = await Promise.all(
		level.urls.map(async (url, i) => ({
			input: await readTile(url),
			left: (i % columns) * tiles.size,
			top: Math.floor(i / columns) * tiles.size,
		})),
	);
	return sharp({
		create: {
			width: level.width,
			height: level.height,
			channels: 3,
			background: "white",
		},
	})
		.composite(layers)
		.webp({ quality: 90 })
		.toBuffer();
}
export function planImage(page: PreparedPreview["pages"][number]) {
	const key = page.url;
	const pending = cache.get(key);
	if (pending) return pending;
	if (cache.size >= 3) cache.clear();
	const image = compose(page).catch((err) => {
		cache.delete(key);
		throw err;
	});
	cache.set(key, image);
	return image;
}
