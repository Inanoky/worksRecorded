import "server-only";
import { createHash } from "node:crypto";
import { setTimeout as sleep } from "node:timers/promises";
import sharp from "sharp";
import { z } from "zod";
import { prisma } from "@/lib/utils/db";
import {
	getWasenderAccessToken,
	listWasenderGroups,
	listWasenderSessions,
	sendWasenderGroupImage,
	uploadWasenderReportImage,
	WasenderApiError,
} from "../visual/wasender-connections-api";
import {
	readOwnedWasenderQr,
	requireConnectedWasenderSession,
	updateWasenderConnection,
	WasenderConnectionError,
} from "../visual/wasender-connections-store";
import {
	org,
	pilotData,
	pilotSender,
	planImage,
	type Settings,
} from "./pilot-data";
import {
	caption,
	measure,
	type Pilot,
	TEST_GROUP,
	validateFields,
	validateZone,
	type Zone,
	zoneFrame,
} from "./report";
import { imageAspect } from "./report-image";

const decimal = z
	.string()
	.max(7)
	.regex(/^\d+(?:[.,]\d+)?$/);
const input = z
	.object({
		revision: z.string().regex(/^[0-9a-f]{64}$/),
		requestId: z.string().uuid(),
		task: z.number().int().nonnegative().nullable(),
		floor: z.number().int().nonnegative(),
		type: z.enum(["Estrich", "ThermoWhite"]),
		fields: z
			.object({
				date: z.string().date(),
				bags: decimal,
				thickness: decimal,
				notes: z.string().max(300),
			})
			.strict()
			.refine(validateFields),
		points: z
			.array(
				z
					.object({
						x: z.number().finite().min(0).max(1),
						y: z.number().finite().min(0).max(1),
					})
					.strict(),
			)
			.min(3)
			.max(100)
			.nullable(),
	})
	.strict();

export class PilotError extends Error {}
export function prepareReport(data: Pilot, revision: string, raw: unknown) {
	const parsed = input.safeParse(raw);
	if (!parsed.success)
		throw new PilotError("Pārbaudiet ievadītos datus un zonu.");
	const params = parsed.data;
	const { floor: idx, task, type, fields, points } = params;
	const floor = data.floors[idx],
		plan = task === null ? null : data.tasks[task];
	if (
		revision !== params.revision ||
		!floor ||
		(task !== null && (!plan || plan.floor !== idx || plan.type !== type))
	)
		throw new PilotError("Plāns ir mainījies. Atveriet atskaiti vēlreiz.");
	const zones = points
		? validateZone(floor, points, plan?.polygons).zones
		: plan?.polygons;
	const area = zones && measure(floor, zones);
	if (!area || !zones) throw new PilotError("Pārbaudiet darba zonas robežas.");
	return { params, zones, text: caption(data, floor, type, fields, area) };
}

export function onlyTestGroup(
	config: Settings,
	groups: { id: string; name: string }[],
) {
	const found = groups.find(
		(g) => g.id === config.groupId && g.name === TEST_GROUP,
	);
	if (!found)
		throw new PilotError("Grupa Limeni API test nav pieejama šim numuram.");
	return found.id;
}
async function ownerConnection(config: Settings) {
	const { phone, owner } = await pilotSender(config);
	const row = await prisma.wasenderWhatsAppConnection.findFirst({
		where: { ...owner, phone },
		select: { id: true },
	});
	return { owner, phone, row };
}
export async function verifiedTarget(config: Settings) {
	const { owner, phone, row } = await ownerConnection(config);
	if (!row) throw new PilotError("Testa numurs nav savienots ar WaSenderAPI.");
	const session = await requireConnectedWasenderSession(owner, row.id);
	if (session.phone !== phone) throw new PilotError("Pārbaudiet testa numuru.");
	const group = onlyTestGroup(config, await listWasenderGroups(session.token));
	return { token: session.token, group };
}

export async function setupPilot(config: Settings, connect: boolean) {
	const { owner, phone, row } = await ownerConnection(config);
	const access = getWasenderAccessToken();
	if (!access) throw new PilotError("WaSenderAPI nav aktivizēts.");
	if (!connect && !row) {
		const sessions = await listWasenderSessions(access);
		return {
			status: "unlinked",
			sessions: sessions.length,
			connected: sessions.filter((s) => s.status === "connected").length,
		};
	}
	if (connect) {
		const connection = await updateWasenderConnection(
			owner,
			row ? { action: "connect", id: row.id } : { action: "add", phone },
		);
		if (connection?.status === "pairing") {
			const qr = await readOwnedWasenderQr(owner, connection.id);
			if (qr)
				return { status: "pairing", qr: Buffer.from(qr).toString("base64") };
		}
		if (connection?.status !== "connected")
			return { status: connection?.status ?? "unavailable" };
	}
	await verifiedTarget(config);
	return { status: "ready" };
}

export async function reportJpeg(
	floor: Pilot["floors"][number],
	zones: Zone,
	image: Buffer,
	photos: File[],
) {
	const frame = zoneFrame(floor, zones, imageAspect, 1.26);
	const width = 1600,
		height = Math.round(width / imageAspect);
	const sx = width / frame.width,
		sy = height / frame.height;
	const marks = zones
		.map(
			(p) =>
				`<polygon points="${p.map(({ x, y }) => [(x * floor.width - frame.x) * sx, (y * floor.height - frame.y) * sy].join(",")).join(" ")}" fill="#04b77d" fill-opacity=".37" stroke="#008264" stroke-linejoin="round" stroke-width="11"/>`,
		)
		.join("");
	const overlay = Buffer.from(
		`<svg width="${width}" height="${height}" xmlns="http://www.w3.org/2000/svg">${marks}</svg>`,
	);
	const info = await sharp(image).metadata();
	if (!info.width || !info.height) throw Error("Invalid drawing");
	const ratio = info.width / floor.width,
		vertical = info.height / floor.height;
	const left = Math.max(0, Math.floor(frame.x * ratio)),
		top = Math.max(0, Math.floor(frame.y * vertical));
	const w =
			Math.min(info.width, Math.ceil((frame.x + frame.width) * ratio)) - left,
		h =
			Math.min(info.height, Math.ceil((frame.y + frame.height) * vertical)) -
			top;
	const offsetX = Math.max(0, Math.round(-frame.x * sx)),
		offsetY = Math.max(0, Math.round(-frame.y * sy));
	const crop = await sharp(image)
		.extract({ left, top, width: w, height: h })
		.resize(
			Math.min(width, Math.round((w / ratio) * sx)),
			Math.min(height, Math.round((h / vertical) * sy)),
			{ fit: "fill" },
		)
		.png()
		.toBuffer();
	const thumbWidth = Math.floor(width / Math.max(1, photos.length)),
		thumbHeight = photos.length === 1 ? 950 : 530;
	const extras = await Promise.all(
		photos.map(async (photo, i) => {
			if (
				!/^image\/(?:jpeg|png|webp)$/.test(photo.type) ||
				photo.size > 1100000
			)
				throw new PilotError("Pārbaudiet foto izmēru un formātu.");
			const decoder = sharp(Buffer.from(await photo.arrayBuffer()), {
				limitInputPixels: 6_000_000,
			});
			if (
				!["jpeg", "webp", "png"].includes(
					(await decoder.metadata()).format ?? "",
				)
			)
				throw new PilotError("Nederīgs foto.");
			return {
				input: await decoder
					.rotate()
					.resize(thumbWidth, thumbHeight, {
						fit: "contain",
						background: "white",
					})
					.jpeg()
					.toBuffer(),
				top: height + 10,
				left: i * thumbWidth,
			};
		}),
	);
	return sharp({
		create: {
			width,
			height: height + (extras.length ? thumbHeight + 10 : 0),
			channels: 3,
			background: "white",
		},
	})
		.composite([
			{ input: crop, left: offsetX, top: offsetY },
			{ input: overlay, left: 0, top: 0 },
			...extras,
		])
		.jpeg({ quality: 91 })
		.toBuffer();
}

export async function sendPilot(
	config: Settings,
	raw: unknown,
	photos: File[],
) {
	const { data, revision, pages } = await pilotData(config);
	const { params, zones, text } = prepareReport(data, revision, raw);
	const scope = {
		organizationId: org,
		siteId: config.siteId,
		documentType: "limeni-worker-pilot-receipt-v1",
	};
	const id =
		"pilot-report:" +
		createHash("sha256")
			.update(config.tokenHash + params.requestId)
			.digest("hex");
	const hash = createHash("sha256").update(JSON.stringify(params));
	for (const photo of photos)
		hash.update(Buffer.from(await photo.arrayBuffer()));
	const fingerprint = hash.digest("hex");
	const existing = await prisma.documents.findFirst({
		where: { ...scope, id },
		select: { description: true },
	});
	if (existing) {
		if (existing.description === `accepted:${fingerprint}`)
			return { accepted: true };
		throw new PilotError(
			"Šī atskaite jau ir apstrādē. Pārbaudiet testa grupu.",
		);
	}
	const recent = await prisma.documents.count({
		where: { ...scope, createdAt: { gt: new Date(Date.now() - 60000) } },
	});
	if (recent >= 5)
		throw new PilotError("Pārāk daudz testa atskaišu. Uzgaidiet minūti.");
	const { token, group } = await verifiedTarget(config);
	const bytes = await reportJpeg(
		data.floors[params.floor],
		zones,
		await planImage(pages[params.floor]),
		photos,
	);
	const receipt = await prisma.documents.createMany({
		data: {
			...scope,
			id,
			documentName: "Testa atskaite",
			url: "",
			description: "pending",
		},
		skipDuplicates: true,
	});
	if (!receipt.count) throw new PilotError("Atskaite jau ir apstrādē.");
	let uncertain = false;
	try {
		const media = await uploadWasenderReportImage(token, bytes);
		for (let attempt = 0; ; attempt++) {
			if (Date.now() >= config.until)
				throw new PilotError("Testa saite ir beigusies.");
			try {
				uncertain = true;
				await sendWasenderGroupImage(token, group, text, media);
				break;
			} catch (error) {
				if (!(error instanceof WasenderApiError) || error.status !== 429)
					throw error;
				uncertain = false;
				const delay = Math.max(5000, error.retryAfterMs ?? 5000);
				if (attempt >= 1 || delay > 15000)
					throw new PilotError(
						"WaSenderAPI limits sasniegts. Mēģiniet vēlreiz vēlāk.",
					);
				await sleep(delay);
			}
		}
		await prisma.documents.update({
			where: { id },
			data: { description: `accepted:${fingerprint}` },
		});
		return { accepted: true };
	} catch (error) {
		if (uncertain)
			throw new PilotError(
				"Nosūtīšana nav apstiprināta. Pirms atkārtošanas pārbaudiet testa grupu.",
			);
		await prisma.documents.deleteMany({
			where: { ...scope, id, description: "pending" },
		});
		throw error;
	}
}
export function publicFailure(error: unknown) {
	if (error instanceof PilotError || error instanceof WasenderConnectionError)
		return error.message;
	if (error instanceof WasenderApiError && error.status === 402)
		return "WaSenderAPI abonements nav aktīvs.";
	return "Neizdevās pabeigt darbību. Mēģiniet vēlreiz.";
}
