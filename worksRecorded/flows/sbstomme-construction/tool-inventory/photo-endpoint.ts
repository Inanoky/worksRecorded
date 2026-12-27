import "server-only";
import { createHash, randomUUID } from "node:crypto";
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
import {
	normalizePhotoSerial,
	normalizePhotoSerials,
	photoBatchLimit,
	photoReviewSlots,
	photoSerialKey,
	photoSerialLength,
} from "./photo-model";
import {
	matchTransferSerials,
	type WorkerTransferScope,
} from "./transfer-data";
import { transferToolLimit } from "./transfer-model";
import {
	clip,
	legacyTransferDestinationOptions,
	renderTransferPreview,
} from "./transfer-selection";

const inFormWaitMs = 4_000;
const legacyPhotoSlots = photoReviewSlots.slice(0, 3);
const idSchema = z.string().uuid();
const serialSchema = z
	.string()
	.transform(normalizePhotoSerial)
	.pipe(z.string().max(photoSerialLength));
const skip = { id: "skip", title: "Izlaist instrumentu", description: "" };
const maxToolChoices = 19;
const reviewSelections = z.array(
	z.object({ id: z.string(), tool: z.string() }),
);
type PhotoReviewLayout = "legacy" | "edit" | "inline";

function pendingScreen(id: string) {
	return { screen: "TOOL_PHOTO_PENDING", data: { batch_id: id } };
}

function captureScreen(
	message = "Fotografējiet etiķetes tuvumā, lai sērijas numuri būtu salasāmi.",
) {
	return {
		screen: "TOOL_PHOTO_CAPTURE",
		data: { capture_id: randomUUID(), message },
	};
}

export function batchReadings(batch: PhotoBatch) {
	const readings = getPhotoReadings(batch);
	if (batch.mediaExpiresAt.getTime() > Date.now()) return readings;
	return readings.map(
		(reading): PhotoReading =>
			reading.status === "pending"
				? { serials: [], status: "failed" }
				: reading,
	);
}

function isReading(readings: PhotoReading[]) {
	return readings.some(({ status }) => status === "pending");
}

function serialRows(readings: PhotoReading[], legacy: boolean) {
	const photos = legacy ? readings.slice(0, legacyPhotoSlots.length) : readings;
	const rows = photos.flatMap(({ serials }, photoIndex) => {
		const codes = serials.length ? serials : [null];
		return (legacy ? codes.slice(0, 1) : codes).map((serial, serialIndex) => ({
			id: serialIndex
				? `${photoIndex + 1}.${serialIndex + 1}`
				: String(photoIndex + 1),
			photoIndex,
			serialIndex,
			serial,
		}));
	});
	if (legacy) return rows;
	const seen = new Set<string>();
	return rows.filter(({ serial }) => {
		const key = photoSerialKey(serial);
		if (!key) return true;
		if (seen.has(key)) return false;
		seen.add(key);
		return true;
	});
}

type SerialRow = ReturnType<typeof serialRows>[number];

function reviewRevision(readings: PhotoReading[]) {
	return createHash("sha256").update(JSON.stringify(readings)).digest("hex");
}

function readReviewPage(
	rows: SerialRow[],
	form: Record<string, unknown>,
	legacy: boolean,
) {
	const slots = legacy ? legacyPhotoSlots : photoReviewSlots;
	const count = Math.max(1, Math.ceil(rows.length / slots.length));
	const requested = form.review_page;
	const page =
		!legacy && typeof requested === "number" && Number.isInteger(requested)
			? Math.min(count - 1, Math.max(0, requested))
			: 0;
	const parsed = reviewSelections.safeParse(form.selections);
	const selected = new Map(
		legacy || !parsed.success
			? []
			: parsed.data.map(({ id, tool }) => [id, tool] as const),
	);
	for (const [index, row] of rows
		.slice(page * slots.length, (page + 1) * slots.length)
		.entries()) {
		const tool = form[`tool_${index + 1}`];
		if (typeof tool === "string" && tool) selected.set(row.id, tool);
	}
	return { page, count, slots, selected };
}

async function readingsScreen(scope: WorkerTransferScope, batch: PhotoBatch) {
	const readings = batchReadings(batch);
	if (isReading(readings)) return pendingScreen(batch.id);
	const rows = serialRows(readings, true);
	const matches = await matchTransferSerials(
		prisma,
		scope,
		rows.map(({ serial }) => serial),
	);
	const summary = rows.map(({ serial }, index) => {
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
				legacyPhotoSlots.map((i) => [`show_${i}`, i <= rows.length]),
			),
			init_values: Object.fromEntries(
				legacyPhotoSlots.map((i) => [`serial_${i}`, rows[i - 1]?.serial ?? ""]),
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
	layout: PhotoReviewLayout = "edit",
) {
	const latest = await waitForPhotoBatch(scope, batch, deadline);
	if (!latest) return null;
	return layout === "legacy"
		? readingsScreen(scope, latest)
		: showMatches(scope, latest, { layout });
}
export async function waitForPhotoBatch(
	scope: WorkerTransferScope,
	batch: PhotoBatch,
	deadline: number,
) {
	if (!isReading(batchReadings(batch))) return batch;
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
		if (!isReading(batchReadings(found))) break;
		await delay(350);
	}
	return latest;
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
		layout = "edit",
		nextPage = false,
		selected,
	}: {
		readings?: PhotoReading[];
		error?: string;
		form?: Record<string, unknown>;
		correcting?: boolean;
		layout?: PhotoReviewLayout;
		nextPage?: boolean;
		selected?: Map<string, string>;
	} = {},
) {
	const legacy = layout === "legacy";
	const inline = layout === "inline";
	const processing = isReading(readings);
	const rows = processing ? [] : serialRows(readings, legacy);
	const review = readReviewPage(rows, form, legacy);
	const matches = await matchTransferSerials(
		prisma,
		scope,
		rows.map(({ serial }) => serial),
	);
	const page = nextPage ? (review.page + 1) % review.count : review.page;
	const selectionState = selected ?? review.selected;
	const validated = new Map(
		rows.flatMap(({ id }, index) => {
			const tool = selectionState.get(id);
			const candidates = matches[index] ?? [];
			return tool &&
				(tool === skip.id ||
					(candidates.length <= maxToolChoices &&
						candidates.some(
							(candidate) => `${candidate.id}:${candidate.revision}` === tool,
						)))
				? [[id, tool] as const]
				: [];
		}),
	);
	const init: Record<string, string> = {};
	const options: Record<string, unknown> = {};
	const lines: string[] = [];
	const photos = [];
	let canRetry = false;
	for (const i of review.slots) {
		const index = page * review.slots.length + i - 1;
		const row = rows[index];
		const candidates = matches[index] ?? [];
		const shown = candidates.length <= maxToolChoices ? candidates : [];
		const choices = shown.map((candidate) => ({
			id: `${candidate.id}:${candidate.revision}`,
			title: clip(candidate.name, 30),
			description: clip(
				[
					candidate.model,
					candidate.serialNumber &&
						normalizePhotoSerial(candidate.serialNumber),
					locationLabel(candidate, scope.projects),
				]
					.filter(Boolean)
					.join(" · "),
				120,
			),
		}));
		options[`options_${i}`] = [
			legacy ? { ...skip, title: "Izlaist foto" } : skip,
			...choices,
		];
		options[`show_${i}`] = Boolean(row && choices.length);
		const photoLabel = row ? `Foto ${row.photoIndex + 1}` : "Instruments";
		if (!legacy)
			options[`label_${i}`] = row?.serial
				? clip(`${photoLabel} · ${row.serial}`, 30)
				: photoLabel;
		if (inline) {
			const editable = Boolean(row && !candidates.length);
			options[`edit_${i}`] = editable;
			options[`serial_label_${i}`] = row
				? clip(`${photoLabel} · nr. ${row.serialIndex + 1}`, 20)
				: "Sērijas numurs";
			if (editable) {
				canRetry = true;
				init[`serial_${i}`] = row.serial ?? "";
			}
		}
		const previous = row ? validated.get(row.id) : undefined;
		init[`tool_${i}`] =
			previous ??
			(review.count === 1 && choices.length === 1 ? choices[0].id : skip.id);
		if (row) {
			photos.push({
				id: row.id,
				title: row.serialIndex
					? `${photoLabel} · ${row.serialIndex + 1}. numurs`
					: photoLabel,
				description: row.serial ?? "Numurs nav nolasīts",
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
			if (
				legacy ||
				(!inline && choices.length !== 1) ||
				candidates.length > maxToolChoices
			)
				lines.push(
					`${photoLabel} · ${row.serial ?? "Nav nolasīts"} · ${outcome}`,
				);
		}
	}
	const destinations = legacyTransferDestinationOptions(scope);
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
	const found = matches.filter((candidates) => candidates.length > 0).length;
	const duplicates =
		readings.reduce(
			(total, { serials }) => total + Math.max(serials.length, 1),
			0,
		) - rows.length;
	const content = processing
		? [
				`Apstrādāti ${processed} no ${readings.length} foto. Pēc brīža nospiediet «Pārbaudīt rezultātus» šajā skatā.`,
			]
		: [
				`Atrasti instrumenti: ${found} · Dublikāti: ${duplicates} · Bez atbilstības: ${rows.length - found}`,
				inline && canRetry
					? "Labojiet vai ievadiet sērijas numurus un nospiediet «Meklēt vēlreiz»."
					: canSelect
						? "Pārbaudiet instrumentus un izvēlieties galamērķi."
						: "Instrumenti nav atrasti. Pārbaudiet sērijas numurus.",
				...(review.count > 1
					? [
							`Rezultāti ${page + 1} no ${review.count}. Atlasiet līdz ${transferToolLimit} instrumentiem vienam pieprasījumam.`,
						]
					: []),
				...lines,
			];
	const destination = destinations.find(({ id }) => id === form.destination);
	if (destination) init.destination = destination.id;
	const photo = photos.find(({ id }) => id === form.correction_photo);
	if (photo) init.correction_photo = photo.id;
	if (correcting && typeof form.correction_serial === "string")
		init.correction_serial = clip(form.correction_serial, photoSerialLength);
	return {
		screen: "TOOL_PHOTO_REVIEW",
		data: {
			batch_id: batch.id,
			init_values: init,
			...options,
			destinations,
			can_select: canSelect,
			message: [error, ...content].filter(Boolean).join("\n"),
			...(inline
				? { can_retry: canRetry, review_revision: reviewRevision(readings) }
				: {
						photos,
						correcting,
						can_correct: !processing,
						edit_choice: correcting ? "cancel-photo-edit" : "edit-photo-serial",
						edit_label: correcting ? "Atcelt labošanu" : "Labot sērijas numuru",
					}),
			review_page: page,
			selections: Array.from(validated, ([id, tool]) => ({ id, tool })),
			has_more_results: review.count > 1 && !correcting,
			more_results_label:
				page === review.count - 1 ? "Pirmie rezultāti" : "Nākamie rezultāti",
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
	const layout = legacy ? "legacy" : "edit";
	if (isReading(current))
		return legacy ? pendingScreen(batch.id) : showMatches(scope, batch);
	const rows = serialRows(current, legacy);
	const row = rows.find(({ id }) => id === data.correction_photo);
	const serial = serialSchema.safeParse(data.correction_serial);
	if (!legacy && (!row || !serial.success || !serial.data))
		return showMatches(scope, batch, {
			form: data,
			correcting: true,
			error: "Izvēlieties labojamo nolasījumu un ievadiet sērijas numuru.",
		});
	const readings = current.map((reading, index) => {
		const parsed = legacy
			? index < legacyPhotoSlots.length
				? serialSchema.safeParse(data[`serial_${index + 1}`])
				: null
			: index === row?.photoIndex
				? serial
				: null;
		if (!parsed?.success) return reading;
		const serialIndex = legacy ? 0 : (row?.serialIndex ?? 0);
		if ((reading.serials[serialIndex] ?? "") === parsed.data) return reading;
		const codes = [...reading.serials];
		codes[serialIndex] = parsed.data;
		const serials = normalizePhotoSerials(codes);
		return {
			serials,
			status: serials.length ? ("read" as const) : ("unreadable" as const),
		};
	});
	const changed = readings.some((reading, i) => reading !== current[i]);
	if (changed) {
		const saved = await saveReadings(scope, batch, readings);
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
	const { selected } = readReviewPage(rows, data, legacy);
	if (changed && !legacy && row) {
		selected.delete(row.id);
		if (
			readings[row.photoIndex].serials.length !==
			current[row.photoIndex].serials.length
		)
			for (const sibling of rows.filter(
				({ photoIndex }) => photoIndex === row.photoIndex,
			))
				selected.delete(sibling.id);
	}
	return showMatches(scope, batch, { readings, form: data, layout, selected });
}

function saveReadings(
	scope: WorkerTransferScope,
	batch: PhotoBatch,
	readings: PhotoReading[],
) {
	const previous = Array.isArray(batch.results)
		? (batch.results as Prisma.JsonArray)
		: null;
	return editPhotoReadings(scope, batch.id, readings, previous);
}

async function applyInlineCorrections(
	scope: WorkerTransferScope,
	batch: PhotoBatch,
	form: Record<string, unknown>,
) {
	const readings = batchReadings(batch);
	const layout = "inline";
	if (isReading(readings)) return showMatches(scope, batch, { layout });
	const staleMessage =
		"Nolasījumi ir mainīti. Pārbaudiet numurus un mēģiniet vēlreiz.";
	if (form.review_revision !== reviewRevision(readings))
		return showMatches(scope, batch, { layout, error: staleMessage });

	const rows = serialRows(readings, false);
	const { page, slots, selected } = readReviewPage(rows, form, false);
	const edits = rows
		.slice(page * slots.length, (page + 1) * slots.length)
		.flatMap((row, index) => {
			const parsed = serialSchema.safeParse(form[`serial_${index + 1}`]);
			return parsed.success && parsed.data && parsed.data !== row.serial
				? [{ row, serial: parsed.data }]
				: [];
		});
	if (!edits.length) return undefined;

	const candidates = await matchTransferSerials(
		prisma,
		scope,
		edits.map(({ row }) => row.serial),
	);
	const updates = new Map<number, string[]>();
	for (const [index, { row, serial }] of edits.entries()) {
		if (candidates[index].length) continue;
		const serials = updates.get(row.photoIndex) ?? [
			...readings[row.photoIndex].serials,
		];
		serials[row.serialIndex] = serial;
		updates.set(row.photoIndex, serials);
		selected.delete(row.id);
	}
	if (!updates.size) return showMatches(scope, batch, { form, layout });

	const corrected = readings.map((reading, index): PhotoReading => {
		const serials = updates.get(index);
		return serials
			? { serials: normalizePhotoSerials(serials), status: "read" }
			: reading;
	});
	const stored = await saveReadings(scope, batch, corrected);
	if (!stored.count) {
		const latest = await readPhotoBatch(scope, batch.id);
		return latest
			? showMatches(scope, latest, { layout, error: staleMessage })
			: null;
	}

	const selectionsBySerial = new Map(
		rows.flatMap(({ id, serial }) => {
			const key = photoSerialKey(serial);
			const selection = selected.get(id);
			return key && selection ? [[key, selection] as const] : [];
		}),
	);
	const nextSelections = new Map(
		serialRows(corrected, false).flatMap(({ id, serial }) => {
			const key = photoSerialKey(serial);
			const selection = key && selectionsBySerial.get(key);
			return selection ? [[id, selection] as const] : [];
		}),
	);
	return showMatches(scope, batch, {
		readings: corrected,
		form,
		layout,
		selected: nextSelections,
	});
}

async function previewPhotoTransfer(
	scope: WorkerTransferScope,
	batch: PhotoBatch,
	data: Record<string, unknown>,
	layout: PhotoReviewLayout = "edit",
) {
	const legacy = layout === "legacy";
	const readings = batchReadings(batch);
	if (isReading(readings))
		return legacy
			? pendingScreen(batch.id)
			: showMatches(scope, batch, { layout });
	const rows = serialRows(readings, legacy);
	const { selected: selections } = readReviewPage(rows, data, legacy);
	const matches = await matchTransferSerials(
		prisma,
		scope,
		rows.map(({ serial }) => serial),
	);
	const selected = new Map<string, { id: string; revision: number }>();
	for (const [index, candidates] of matches.entries()) {
		const selection = selections.get(rows[index].id);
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
				layout,
				error: "Instrumenta dati ir mainīti. Pārbaudiet atlasi vēlreiz.",
			});
		selected.set(tool.id, { id: tool.id, revision: tool.revision });
	}
	const destination = z.string().min(1).max(200).safeParse(data.destination);
	if (selected.size > transferToolLimit)
		return showMatches(scope, batch, {
			readings,
			form: data,
			layout,
			error: `Vienā pieprasījumā var pārvietot līdz ${transferToolLimit} instrumentiem.`,
		});
	if (!selected.size || !destination.success)
		return showMatches(scope, batch, {
			readings,
			form: data,
			layout,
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
			layout,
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
		(data?.choice === "scan-photos" ||
			data?.choice === "scan-photo-transfer" ||
			data?.choice === "scan-photo-inline")
	) {
		const legacy = data.choice === "scan-photos";
		const layout = legacy
			? "legacy"
			: data.choice === "scan-photo-inline"
				? "inline"
				: "edit";
		const deadline = Date.now() + inFormWaitMs;
		const captureId = idSchema.safeParse(data.capture_id);
		const photos = photoBatchInput.safeParse(data.photos);
		const limit = legacy ? legacyPhotoSlots.length : photoBatchLimit;
		if (!captureId.success || !photos.success || photos.data.length > limit)
			return captureScreen(`Pievienojiet 1–${limit} salasāmus etiķešu foto.`);
		const batch = await savePhotoBatch(scope, captureId.data, photos.data);
		return waitForReadings(scope, batch, deadline, layout);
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
		return waitForReadings(scope, batch, Date.now() + 1200, "legacy");
	if (screen === "TOOL_PHOTO_RESULTS" && data.choice === "check-photo-serials")
		return checkReadings(scope, batch, data, true);
	if (
		screen === "TOOL_PHOTO_SELECT" &&
		data.choice === "preview-photo-transfer"
	)
		return previewPhotoTransfer(scope, batch, data, "legacy");
	if (screen !== "TOOL_PHOTO_REVIEW") return null;
	const layout = typeof data.review_revision === "string" ? "inline" : "edit";
	if (data.choice === "refresh-photo-transfer") {
		await startRecognition(scope, batch);
		return showMatches(scope, batch, { layout });
	}
	if (layout === "inline") {
		if (
			data.choice === "retry-photo-matches" ||
			data.choice === "next-photo-results" ||
			data.choice === "review-photo-transfer"
		) {
			const corrected = await applyInlineCorrections(scope, batch, data);
			if (corrected !== undefined) return corrected;
		}
		if (data.choice === "retry-photo-matches")
			return showMatches(scope, batch, { form: data, layout });
	}
	if (data.choice === "next-photo-results")
		return showMatches(scope, batch, { form: data, layout, nextPage: true });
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
		return previewPhotoTransfer(scope, batch, data, layout);
	return null;
}
