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
	getPhotoReadings,
	listPhotoBatches,
	type PhotoBatch,
	type PhotoReading,
	photoBatchInput,
	readPhotoBatch,
	releasePhotoDispatch,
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

const inFormWaitMs = 4_000;
const photoSlots = Array.from({ length: photoBatchLimit }, (_, i) => i + 1);
const idSchema = z.string().uuid();
const serialSchema = z.string().trim().max(80);
const skip = { id: "skip", title: "Izlaist foto", description: "" };
const maxToolChoices = 19;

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
	const readings = getPhotoReadings(batch);
	if (batch.mediaExpiresAt.getTime() > Date.now()) return readings;
	return readings.map(
		(reading): PhotoReading =>
			reading.status === "pending"
				? { serial: null, status: "failed" }
				: reading,
	);
}

function isReading(readings: PhotoReading[]) {
	return readings.some(({ status }) => status === "pending");
}

async function readingsScreen(scope: WorkerTransferScope, batch: PhotoBatch) {
	const readings = batchReadings(batch);
	if (isReading(readings)) return pendingScreen(batch.id);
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
	if (!isReading(batchReadings(batch))) return;
	try {
		const dispatchAfter = await claimPhotoDispatch(scope, batch.id);
		if (!dispatchAfter) return;
		try {
			await start(readToolPhotoBatchWorkflow, [batch.id]);
		} catch (error) {
			await releasePhotoDispatch(scope, batch.id, dispatchAfter);
			throw error;
		}
	} catch {
		console.warn("SB Stomme photo batch could not be dispatched");
	}
}

async function waitForReadings(
	scope: WorkerTransferScope,
	batch: PhotoBatch,
	deadline: number,
	legacy = false,
) {
	const render = (current: PhotoBatch) =>
		legacy ? readingsScreen(scope, current) : showMatches(scope, current);
	if (!isReading(batchReadings(batch))) return render(batch);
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
	let latest = batch;
	while (Date.now() + 350 < deadline) {
		const found = await readPhotoBatch(scope, batch.id);
		if (!found) return null;
		latest = found;
		if (batchReadings(found).some(({ status }) => status !== "pending")) break;
		await delay(350);
	}
	return render(latest);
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
				description: `${batch.photoCount} foto · ${isReading(batchReadings(batch)) ? "Apstrādē" : "Rezultāti"}`,
			})),
			message: batches.length ? "Izvēlieties foto kopu." : "Foto kopu vēl nav.",
		},
	};
}

async function showMatches(
	scope: WorkerTransferScope,
	batch: PhotoBatch,
	{
		readings = batchReadings(batch),
		error,
		form = {},
		correcting = false,
		legacy = false,
	}: {
		readings?: PhotoReading[];
		error?: string;
		form?: Record<string, unknown>;
		correcting?: boolean;
		legacy?: boolean;
	} = {},
) {
	const processing = isReading(readings);
	const matches = processing
		? []
		: await matchTransferSerials(
				prisma,
				scope,
				readings.map(({ serial }) => serial),
			);
	const init: Record<string, string> = {};
	const options: Record<string, unknown> = {};
	const lines: string[] = [];
	const photos = [];
	for (const i of legacy ? photoSlots.slice(0, 3) : photoSlots) {
		const reading = readings[i - 1];
		const candidates = matches[i - 1] ?? [];
		const shown = candidates.length <= maxToolChoices ? candidates : [];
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
		const previous = form[`tool_${i}`];
		init[`tool_${i}`] =
			previous === skip.id || choices.some(({ id }) => id === previous)
				? String(previous)
				: choices.length === 1
					? choices[0].id
					: skip.id;
		if (reading && !processing) {
			photos.push({
				id: String(i),
				title: `Foto ${i}`,
				description: reading.serial ?? "Numurs nav nolasīts",
			});
			const outcome =
				candidates.length > maxToolChoices
					? "Pārāk daudz atbilstību. Meklējiet instrumentu manuāli."
					: choices.length > 1
						? "Izvēlieties instrumentu."
						: choices.length === 1
							? "Atrasta viena atbilstība."
							: legacy
								? "Nav atbilstības. Atgriezieties un labojiet numuru."
								: "Nav atbilstības.";
			if (legacy || choices.length !== 1)
				lines.push(
					`Foto ${i} · ${reading.serial ?? "Nav nolasīts"} · ${outcome}`,
				);
		}
	}
	const destinations = transferDestinationOptions(scope);
	const canSelect = matches.some(
		(list) => list.length > 0 && list.length <= maxToolChoices,
	);
	if (legacy) {
		return {
			screen: "TOOL_PHOTO_SELECT",
			data: {
				batch_id: batch.id,
				init_values: init,
				...options,
				destinations,
				can_select: canSelect,
				message: [error, ...lines].filter(Boolean).join("\n"),
			},
		};
	}
	const processed = readings.filter(
		({ status }) => status !== "pending",
	).length;
	const content = processing
		? [
				`Apstrādāti ${processed} no ${readings.length} foto. Pārbaudiet vēlreiz pēc brīža.`,
			]
		: [
				canSelect
					? "Pārbaudiet instrumentus un izvēlieties galamērķi."
					: "Instrumenti nav atrasti. Pārbaudiet sērijas numurus.",
				...lines,
			];
	const destination = destinations.find(({ id }) => id === form.destination);
	if (destination) init.destination = destination.id;
	const photo = photos.find(({ id }) => id === form.correction_photo);
	if (photo) init.correction_photo = photo.id;
	if (correcting && typeof form.correction_serial === "string")
		init.correction_serial = clip(form.correction_serial, 80);
	return {
		screen: "TOOL_PHOTO_REVIEW",
		data: {
			batch_id: batch.id,
			init_values: init,
			...options,
			destinations,
			can_select: canSelect,
			message: [error, ...content].filter(Boolean).join("\n"),
			photos,
			correcting,
			can_correct: !processing && !correcting,
			footer_enabled: processing || correcting || canSelect,
			footer_label: processing
				? "Pārbaudīt rezultātus"
				: correcting
					? "Meklēt pēc numura"
					: "Pārskatīt pārvietošanu",
			footer_choice: processing
				? "refresh-photo-transfer"
				: correcting
					? "save-photo-serial"
					: "review-photo-transfer",
		},
	};
}

async function checkReadings(
	scope: WorkerTransferScope,
	batch: PhotoBatch,
	data: Record<string, unknown>,
	legacy = false,
) {
	const current = batchReadings(batch);
	if (isReading(current))
		return legacy ? pendingScreen(batch.id) : showMatches(scope, batch);
	const photoIndex = current.findIndex(
		(_, i) => String(i + 1) === data.correction_photo,
	);
	const serial = serialSchema.safeParse(data.correction_serial);
	if (!legacy && (photoIndex < 0 || !serial.success || !serial.data))
		return showMatches(scope, batch, {
			form: data,
			correcting: true,
			error: "Izvēlieties foto un ievadiet sērijas numuru.",
		});
	const readings = current.map((reading, index) => {
		const parsed = legacy
			? serialSchema.safeParse(data[`serial_${index + 1}`])
			: index === photoIndex
				? serial
				: null;
		if (!parsed?.success) return reading;
		return {
			serial: parsed.data || null,
			status: parsed.data ? ("read" as const) : ("unreadable" as const),
		};
	});
	const changed = readings.some(
		(reading, i) => reading.serial !== current[i].serial,
	);
	if (changed) {
		const previous = Array.isArray(batch.results)
			? (batch.results as Prisma.JsonArray)
			: null;
		const saved = await editPhotoReadings(scope, batch.id, readings, previous);
		if (!saved.count) {
			const latest = await readPhotoBatch(scope, batch.id);
			if (!latest) return null;
			return legacy
				? readingsScreen(scope, latest)
				: showMatches(scope, latest, {
						form: data,
						correcting: true,
						error:
							"Nolasījums ir mainīts. Pārbaudiet numuru un mēģiniet vēlreiz.",
					});
		}
	}
	const form = { ...data };
	if (changed && !legacy) delete form[`tool_${photoIndex + 1}`];
	return showMatches(scope, batch, { readings, form, legacy });
}

async function previewPhotoTransfer(
	scope: WorkerTransferScope,
	batch: PhotoBatch,
	data: Record<string, unknown>,
	legacy = false,
) {
	const readings = batchReadings(batch);
	if (isReading(readings))
		return legacy ? pendingScreen(batch.id) : showMatches(scope, batch);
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
			candidates.length <= maxToolChoices
				? candidates.find(
						({ id, revision }) => `${id}:${revision}` === selection,
					)
				: null;
		if (!tool)
			return showMatches(scope, batch, {
				readings,
				form: data,
				legacy,
				error: "Instrumenta dati ir mainīti. Pārbaudiet atlasi vēlreiz.",
			});
		selected.set(tool.id, { id: tool.id, revision: tool.revision });
	}
	const destination = z.string().min(1).max(200).safeParse(data.destination);
	if (!selected.size || !destination.success)
		return showMatches(scope, batch, {
			readings,
			form: data,
			legacy,
			error: "Atlasiet instrumentus un galamērķi.",
		});
	try {
		return await renderTransferPreview(
			scope,
			[...selected.values()],
			destination.data,
		);
	} catch (error) {
		if (!(error instanceof InventoryError)) throw error;
		return showMatches(scope, batch, {
			readings,
			form: data,
			legacy,
			error: error.message,
		});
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
	if (
		screen === "TOOL_PHOTO_CAPTURE" &&
		(data?.choice === "scan-photos" || data?.choice === "scan-photo-transfer")
	) {
		const legacy = data.choice === "scan-photos";
		const deadline = Date.now() + inFormWaitMs;
		const captureId = idSchema.safeParse(data.capture_id);
		const photos = photoBatchInput.safeParse(data.photos);
		const limit = legacy ? 3 : photoBatchLimit;
		if (!captureId.success || !photos.success || photos.data.length > limit)
			return captureScreen(`Pievienojiet 1–${limit} salasāmus etiķešu foto.`);
		const batch = await savePhotoBatch(scope, captureId.data, photos.data);
		return waitForReadings(scope, batch, deadline, legacy);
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
		return waitForReadings(scope, batch, Date.now() + 1200, true);
	if (screen === "TOOL_PHOTO_RESULTS" && data.choice === "check-photo-serials")
		return checkReadings(scope, batch, data, true);
	if (
		screen === "TOOL_PHOTO_SELECT" &&
		data.choice === "preview-photo-transfer"
	)
		return previewPhotoTransfer(scope, batch, data, true);
	if (screen !== "TOOL_PHOTO_REVIEW") return null;
	if (data.choice === "refresh-photo-transfer") {
		await startRecognition(scope, batch);
		return showMatches(scope, batch);
	}
	if (
		data.choice === "edit-photo-serial" ||
		data.choice === "cancel-photo-edit"
	)
		return showMatches(scope, batch, {
			form: data,
			correcting:
				!isReading(batchReadings(batch)) && data.choice === "edit-photo-serial",
		});
	if (data.choice === "save-photo-serial")
		return checkReadings(scope, batch, data);
	if (data.choice === "review-photo-transfer")
		return previewPhotoTransfer(scope, batch, data);
	return null;
}
