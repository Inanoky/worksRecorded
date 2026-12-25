import "server-only";
import { randomUUID } from "node:crypto";
import { setTimeout as delay } from "node:timers/promises";
import type { Prisma } from "@prisma/client";
import { start } from "workflow/api";
import { z } from "zod";
import { prisma } from "@/lib/utils/db";
import { readToolPhotoBatchWorkflow } from "@/workflows/sbstomme-tool-photos";
import type { FlowPayload, FlowResult } from "../flow-envelope";
import { InventoryError } from "./data";
import { locationLabel } from "./model";
import {
	claimPhotoDispatch,
	editPhotoReadings,
	listPhotoBatches,
	type PhotoBatch,
	type PhotoReading,
	photoBatchInput,
	photoReadingsSchema,
	readPhotoBatch,
	savePhotoBatch,
} from "./photo-data";
import { photoBatchLimit } from "./photo-model";
import {
	matchTransferSerials,
	type WorkerTransferScope,
} from "./transfer-data";
import {
	clip,
	renderTransferPreview,
	transferDestinationOptions,
} from "./transfer-selection";

const inFormWaitMs = 5_000;
const photoSlots = Array.from({ length: photoBatchLimit }, (_, i) => i + 1);
const idSchema = z.string().uuid();
const serialSchema = z.string().trim().max(80);
const skip = { id: "skip", title: "Izlaist foto", description: "" };

function pendingScreen(id: string) {
	return { screen: "TOOL_PHOTO_PENDING", data: { batch_id: id } };
}

function captureScreen(
	message = "Pietuviniet etiķeti, lai sērijas numurs būtu salasāms.",
) {
	return {
		screen: "TOOL_PHOTO_CAPTURE",
		data: { capture_id: randomUUID(), message },
	};
}

function batchReadings(batch: PhotoBatch) {
	const results = photoReadingsSchema.safeParse(batch.results);
	if (results.success && results.data.length === batch.photoCount)
		return results.data;
	if (batch.mediaExpiresAt.getTime() > Date.now()) return null;
	return Array.from(
		{ length: batch.photoCount },
		(): PhotoReading => ({
			serial: null,
			status: "failed",
		}),
	);
}

async function readingsScreen(scope: WorkerTransferScope, batch: PhotoBatch) {
	const readings = batchReadings(batch);
	if (!readings) return pendingScreen(batch.id);
	const matches = await matchTransferSerials(
		prisma,
		scope,
		readings.map(({ serial }) => serial),
	);
	const summary = readings.map(({ serial }, index) => {
		const candidates = matches[index] ?? [];
		const match = candidates[0];
		const details =
			candidates.length === 1 && match
				? `${match.name} · ${locationLabel(match, scope.projects)}`
				: candidates.length > 1
					? "Vairākas atbilstības"
					: "Nav atbilstības";
		return `Foto ${index + 1} · ${serial ?? "Nav nolasīts"} · ${clip(details, 105)}`;
	});
	return {
		screen: "TOOL_PHOTO_RESULTS",
		data: {
			batch_id: batch.id,
			message: [
				"Pārbaudiet nolasītos numurus un atbilstības.",
				...summary,
			].join("\n"),
			...Object.fromEntries(
				photoSlots.map((i) => [`show_${i}`, i <= readings.length]),
			),
			init_values: Object.fromEntries(
				photoSlots.map((i) => [`serial_${i}`, readings[i - 1]?.serial ?? ""]),
			),
		},
	};
}

async function startRecognition(scope: WorkerTransferScope, batch: PhotoBatch) {
	if (batchReadings(batch)) return;
	try {
		const claim = await claimPhotoDispatch(scope, batch.id);
		if (claim.count) await start(readToolPhotoBatchWorkflow, [batch.id]);
	} catch {
		console.warn("SB Stomme photo batch could not be dispatched");
	}
}

async function waitForReadings(
	scope: WorkerTransferScope,
	batch: PhotoBatch,
	deadline: number,
) {
	if (batchReadings(batch)) return readingsScreen(scope, batch);
	const waitMs = Math.max(0, deadline - Date.now());
	let wake: ReturnType<typeof setTimeout> | undefined;
	try {
		await Promise.race([
			startRecognition(scope, batch),
			new Promise<void>((resolve) => {
				wake = setTimeout(resolve, waitMs);
			}),
		]);
	} finally {
		if (wake) clearTimeout(wake);
	}
	while (Date.now() + 250 < deadline) {
		const found = await readPhotoBatch(scope, batch.id);
		if (!found) return null;
		if (batchReadings(found)) return readingsScreen(scope, found);
		await delay(250);
	}
	return pendingScreen(batch.id);
}

async function showBatches(scope: WorkerTransferScope) {
	const batches = await listPhotoBatches(scope);
	return {
		screen: "TOOL_PHOTO_BATCHES",
		data: {
			has_batches: batches.length > 0,
			batches: batches.map((batch) => ({
				id: batch.id,
				title: batch.createdAt.toLocaleString("lv-LV", {
					dateStyle: "short",
					timeStyle: "short",
					timeZone: "Europe/Riga",
				}),
				description: `${batch.photoCount} foto · ${batchReadings(batch) ? "Rezultāti" : "Apstrādē"}`,
			})),
			message: batches.length ? "Izvēlieties foto kopu." : "Foto kopu vēl nav.",
		},
	};
}

async function showMatches(
	scope: WorkerTransferScope,
	batch: PhotoBatch,
	readings: PhotoReading[],
	error?: string,
) {
	const matches = await matchTransferSerials(
		prisma,
		scope,
		readings.map(({ serial }) => serial),
	);
	const init: Record<string, string> = {};
	const options: Record<string, unknown> = {};
	const lines: string[] = [];
	for (const i of photoSlots) {
		const reading = readings[i - 1];
		const candidates = matches[i - 1] ?? [];
		const shown = candidates.length <= 20 ? candidates : [];
		const choices = shown.map((candidate) => ({
			id: `${candidate.id}:${candidate.revision}`,
			title: clip(candidate.name, 30),
			description: clip(
				[
					candidate.model,
					candidate.serialNumber,
					locationLabel(candidate, scope.projects),
				]
					.filter(Boolean)
					.join(" · "),
				120,
			),
		}));
		options[`options_${i}`] = [skip, ...choices];
		options[`show_${i}`] = Boolean(reading && choices.length);
		init[`tool_${i}`] = choices.length === 1 ? choices[0].id : skip.id;
		if (reading) {
			const outcome =
				candidates.length > 20
					? "Pārāk daudz atbilstību. Meklējiet instrumentu manuāli."
					: choices.length > 1
						? "Izvēlieties instrumentu."
						: choices.length === 1
							? "Atrasta viena atbilstība."
							: "Nav atbilstības. Atgriezieties un labojiet numuru.";
			lines.push(
				`Foto ${i} · ${reading.serial ?? "Nav nolasīts"} · ${outcome}`,
			);
		}
	}
	return {
		screen: "TOOL_PHOTO_SELECT",
		data: {
			batch_id: batch.id,
			init_values: init,
			...options,
			destinations: transferDestinationOptions(scope),
			can_select: matches.some((list) => list.length > 0 && list.length <= 20),
			message: [error, ...lines].filter(Boolean).join("\n"),
		},
	};
}

async function checkReadings(
	scope: WorkerTransferScope,
	batch: PhotoBatch,
	data: Record<string, unknown>,
) {
	const current = batchReadings(batch);
	if (!current) return pendingScreen(batch.id);
	const readings = current.map((reading, index) => {
		const parsed = serialSchema.safeParse(data[`serial_${index + 1}`]);
		if (!parsed.success) return reading;
		return {
			serial: parsed.data || null,
			status: parsed.data ? ("read" as const) : ("unreadable" as const),
		};
	});
	if (readings.some((reading, i) => reading.serial !== current[i].serial)) {
		const previous = Array.isArray(batch.results)
			? (batch.results as Prisma.JsonArray)
			: null;
		const saved = await editPhotoReadings(scope, batch.id, readings, previous);
		if (!saved.count) {
			const latest = await readPhotoBatch(scope, batch.id);
			return latest ? readingsScreen(scope, latest) : null;
		}
	}
	return showMatches(scope, batch, readings);
}

async function previewPhotoTransfer(
	scope: WorkerTransferScope,
	batch: PhotoBatch,
	data: Record<string, unknown>,
) {
	const readings = batchReadings(batch);
	if (!readings) return pendingScreen(batch.id);
	const matches = await matchTransferSerials(
		prisma,
		scope,
		readings.map(({ serial }) => serial),
	);
	const selected = new Map<string, { id: string; revision: number }>();
	for (const [index, candidates] of matches.entries()) {
		const selection = data[`tool_${index + 1}`];
		if (!selection || selection === skip.id) continue;
		const tool =
			candidates.length <= 20
				? candidates.find(
						({ id, revision }) => `${id}:${revision}` === selection,
					)
				: null;
		if (!tool)
			return showMatches(
				scope,
				batch,
				readings,
				"Instrumenta dati ir mainīti. Pārbaudiet atlasi vēlreiz.",
			);
		selected.set(tool.id, { id: tool.id, revision: tool.revision });
	}
	const destination = z.string().min(1).max(200).safeParse(data.destination);
	if (!selected.size || !destination.success)
		return showMatches(
			scope,
			batch,
			readings,
			"Atlasiet instrumentus un galamērķi.",
		);
	try {
		return await renderTransferPreview(
			scope,
			[...selected.values()],
			destination.data,
		);
	} catch (error) {
		if (!(error instanceof InventoryError)) throw error;
		return showMatches(scope, batch, readings, error.message);
	}
}

export async function exchangeToolPhotos(
	scope: WorkerTransferScope,
	{ screen, data }: FlowPayload,
): Promise<FlowResult | null> {
	if (screen === "TOOL_MENU" && data?.choice === "capture-photos")
		return captureScreen();
	if (screen === "TOOL_MENU" && data?.choice === "photo-batches")
		return showBatches(scope);
	if (screen === "TOOL_PHOTO_CAPTURE" && data?.choice === "scan-photos") {
		const deadline = Date.now() + inFormWaitMs;
		const captureId = idSchema.safeParse(data.capture_id);
		const photos = photoBatchInput.safeParse(data.photos);
		if (!captureId.success || !photos.success)
			return captureScreen("Pievienojiet 1–3 salasāmus etiķešu foto.");
		const batch = await savePhotoBatch(scope, captureId.data, photos.data);
		return waitForReadings(scope, batch, deadline);
	}
	if (!data) return null;
	const id = idSchema.safeParse(data.batch_id);
	if (!id.success) return null;
	const batch = await readPhotoBatch(scope, id.data);
	if (!batch) return null;
	if (
		(screen === "TOOL_PHOTO_BATCHES" && data.choice === "open-photo-batch") ||
		(screen === "TOOL_PHOTO_PENDING" && data.choice === "refresh-photo-batch")
	)
		return waitForReadings(scope, batch, Date.now() + 1200);
	if (screen === "TOOL_PHOTO_RESULTS" && data.choice === "check-photo-serials")
		return checkReadings(scope, batch, data);
	if (
		screen === "TOOL_PHOTO_SELECT" &&
		data.choice === "preview-photo-transfer"
	)
		return previewPhotoTransfer(scope, batch, data);
	return null;
}
