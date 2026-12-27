import "server-only";
import { randomUUID } from "node:crypto";
import { Prisma } from "@prisma/client";
import { z } from "zod";
import { prisma } from "@/lib/utils/db";
import type { FlowResult } from "../flow-envelope";
import { InventoryError } from "./data";
import {
	previewManagerMove,
	readRegistrationPhoto,
	registerManagerTool,
} from "./manager-tools";
import { locationLabel } from "./model";
import {
	type PhotoReading,
	photoBatchInput,
	readPhotoBatch,
	savePhotoBatch,
} from "./photo-data";
import { batchReadings, waitForPhotoBatch } from "./photo-endpoint";
import {
	normalizePhotoSerial,
	photoSerialKey,
	photoSerialLength,
} from "./photo-model";
import { registerToolRequest, registrationFields } from "./registration";
import {
	matchTransferSerials,
	readTransferTools,
	searchTransferTools,
	type WorkerTransferScope,
} from "./transfer-data";
import {
	toolDropdownLimit,
	transferStatusLabels,
	transferToolLimit,
} from "./transfer-model";
import {
	approvalOptions,
	clip,
	renderTransferPreview,
	resolveTarget,
	transferDestinationOptions,
} from "./transfer-selection";

type Scope = WorkerTransferScope;
type Form = Record<string, unknown>;
type Tool = Awaited<ReturnType<typeof searchTransferTools>>[number];
const toolRef = z
	.string()
	.regex(/^[\da-f-]{36}:[1-9]\d{0,8}$/i)
	.refine((v) => z.string().uuid().safeParse(v.split(":")[0]).success);
const refs = z.array(toolRef).max(transferToolLimit);
const selectionState = z.object({
	capture: z.string().uuid(),
	mode: z.enum(["move", "add"]),
	batch: z.string().uuid().optional(),
	selected: refs,
	query: z.string().max(80),
	page: z.number().int().min(0).max(100000),
	more: z.boolean().optional(),
	destination: z.string().max(200),
	cursor: z.number().int().nonnegative(),
	correction: z.string().max(photoSerialLength).optional(),
});
type State = z.infer<typeof selectionState>;
function start(mode: State["mode"]): State {
	return {
		capture: randomUUID(),
		mode,
		selected: [],
		query: "",
		page: 0,
		destination: "",
		cursor: 0,
	};
}
function parseState(value: unknown) {
	if (typeof value !== "string" || value.length > 5000) return;
	try {
		return selectionState.parse(JSON.parse(value));
	} catch {
		return;
	}
}
function text(value: unknown, max = 80) {
	return typeof value === "string" ? value.trim().slice(0, max) : "";
}
function ref(tool: Tool) {
	return tool.id + ":" + tool.revision;
}
function option(scope: Scope, tool: Tool) {
	return {
		id: ref(tool),
		title: clip(tool.name, 30),
		description: clip(
			[tool.model, tool.serialNumber, locationLabel(tool, scope.projects)]
				.filter(Boolean)
				.join(" · "),
			120,
		),
	};
}
async function selectedTools(scope: Scope, state: State) {
	if (!state.selected.length) return [];
	const tools = await readTransferTools(
		prisma,
		scope,
		state.selected.map((value) => value.split(":")[0]),
	);
	if (tools.some((t) => !state.selected.includes(ref(t))))
		throw new InventoryError(
			409,
			"Instrumenta dati mainīti. Atlasiet instrumentus vēlreiz.",
		);
	return tools;
}
function registration(
	scope: Scope,
	state: State,
	init: Form = {},
	message = scope.manager
		? "Pārbaudiet datus un saglabājiet instrumentu."
		: "Pārbaudiet datus. Instrumentu reģistrēs pēc vadītāja apstiprinājuma.",
) {
	const init_values = Object.fromEntries(
		[
			"name",
			"manufacturer",
			"model",
			"serial",
			"destination",
			"approver",
		].flatMap((k) =>
			typeof init[k] === "string" && init[k] ? [[k, init[k]]] : [],
		),
	);
	if (!scope.projects.some((p) => p.id === init_values.approver))
		delete init_values.approver;
	if (
		!transferDestinationOptions(scope).some(
			(d) => d.id === init_values.destination,
		)
	)
		delete init_values.destination;
	return {
		screen: "TOOL_REGISTER",
		data: {
			state: JSON.stringify(state),
			message,
			init_values,
			destinations: transferDestinationOptions(scope),
			projects: approvalOptions(scope),
			multiple: !scope.manager && scope.projects.length > 1,
		},
	};
}
async function submitRegistration(scope: Scope, state: State, data: Form) {
	const input = registrationFields.safeParse(data);
	const location = text(data.destination, 200);
	const target =
		transferDestinationOptions(scope).some((d) => d.id === location) &&
		resolveTarget(
			scope,
			location === "warehouse" || location === "repair"
				? location +
						":" +
						(scope.manager?.siteId ??
							(scope.projects.length === 1
								? scope.projects[0].id
								: text(data.approver, 150)))
				: location,
		);
	if (!input.success || !target)
		return registration(
			scope,
			state,
			data,
			scope.manager
				? "Norādiet nosaukumu, sērijas numuru un atrašanās vietu."
				: "Norādiet nosaukumu, sērijas numuru, atrašanās vietu un apstiprinošo objektu.",
		);
	try {
		const manager = scope.manager;
		if (manager) {
			// Only the label goes through OCR. Prepare the separate inventory photo before opening the transaction.
			const photo = manager.separateInstrumentPhoto
				? await readRegistrationPhoto(data.instrument_photo)
				: undefined;
			await prisma.$transaction(
				(db) => registerManagerTool(db, manager, target, input.data, photo),
				{ isolationLevel: "Serializable" },
			);
			return {
				screen: "TOOL_SUBMITTED",
				data: { message: `Instruments pievienots · ${input.data.name}` },
			};
		}
		const status = await prisma.$transaction(
			(db) => registerToolRequest(db, scope, target, input.data, state.capture),
			{ isolationLevel: "Serializable" },
		);
		return {
			screen: "TOOL_SUBMITTED",
			data: {
				message:
					"Instrumenta pievienošana · " +
					input.data.name +
					"\n" +
					transferStatusLabels[status] +
					".",
			},
		};
	} catch (error) {
		if (error instanceof InventoryError)
			return registration(scope, state, data, error.message);
		if (
			error instanceof Prisma.PrismaClientKnownRequestError &&
			error.code === "P2034"
		)
			return registration(
				scope,
				state,
				data,
				"Reģistrs mainījās. Pārbaudiet datus un iesniedziet vēlreiz.",
			);
		throw error;
	}
}

async function moveScreen(scope: Scope, state: State, note?: string) {
	const [rows, kept] = await Promise.all([
		searchTransferTools(prisma, scope, state.query, state.page),
		selectedTools(scope, state),
	]);
	const tools = rows.slice(0, toolDropdownLimit).map((t) => option(scope, t));
	const hasMore = rows.length > toolDropdownLimit;
	state.more = hasMore;
	const message = [
		note,
		state.batch
			? "Foto pievienoti."
			: "Izmantojiet foto, sarakstu vai abus. Līdz 10 instrumentiem.",
		!tools.length
			? "Instrumenti nav atrasti. Mainiet meklējumu."
			: hasMore || state.page
				? "Saraksta lapa " + (state.page + 1) + "."
				: "",
	]
		.filter(Boolean)
		.join("\n");
	return {
		screen: "TOOL_MOVE",
		data: {
			state: JSON.stringify(state),
			message,
			tools,
			has_tools: !!tools.length,
			selected: kept.map((t) => option(scope, t)),
			has_selected: !!kept.length,
			search_label: hasMore
				? "Meklēt / nākamā lapa"
				: state.page
					? "Meklēt / pirmā lapa"
					: "Meklēt",
			destinations: transferDestinationOptions(scope),
			init_values: {
				query: state.query,
				kept: state.selected,
				...(state.destination ? { destination: state.destination } : {}),
			},
		},
	};
}

function approval(scope: Scope, state: State, error?: string) {
	return {
		screen: "TOOL_APPROVER",
		data: {
			state: JSON.stringify(state),
			projects: approvalOptions(scope),
			message:
				error || "Izvēlieties objektu, kura vadītājs apstiprinās pārvietošanu.",
		},
	};
}
async function preview(scope: Scope, state: State, approver?: string) {
	const tools = await selectedTools(scope, state);
	if (!tools.length)
		throw new InventoryError(
			400,
			"Nav atlasītu instrumentu. Atgriezieties pie atlases.",
		);
	if (scope.manager)
		return previewManagerMove(scope, scope.manager, tools, state.destination);
	let destination = state.destination;
	if (destination === "warehouse" || destination === "repair") {
		const origins = new Set(tools.map((t) => t.locationSiteId).filter(Boolean));
		const project =
			scope.projects.length === 1
				? scope.projects[0]
				: origins.size === 1
					? scope.projects.find((p) => origins.has(p.id))
					: scope.projects.find((p) => p.id === approver);
		if (!project) return approval(scope, state);
		destination += ":" + project.id;
	} else if (!destination.startsWith("project:"))
		throw new InventoryError(
			400,
			"Izvēlieties objektu, noliktavu vai remontu.",
		);
	return renderTransferPreview(
		scope,
		tools.map(({ id, revision }) => ({ id, revision })),
		destination,
	);
}
function check(
	state: State,
	message: string,
	serial?: string,
	matches: ReturnType<typeof option>[] = [],
	canSkip = false,
) {
	const checking = serial !== undefined;
	return {
		screen: "TOOL_CHECK",
		data: {
			state: JSON.stringify(state),
			title: checking ? "Precizēt instrumentu" : "Foto apstrāde",
			message,
			checking,
			can_skip: canSkip,
			can_add: checking && !matches.length,
			can_pick: !!matches.length,
			matches,
			button: checking ? "Turpināt" : "Atjaunot",
			init_values: serial ? { serial } : {},
		},
	};
}
function label(reading: PhotoReading, serial?: string) {
	return { serial, manufacturer: reading.manufacturer, model: reading.model };
}

async function processPhotos(
	scope: Scope,
	state: State,
	readings: PhotoReading[],
	data: Form,
) {
	const done = readings.filter((r) => r.status !== "pending").length;
	if (done < readings.length)
		return check(
			state,
			"Apstrādāti " +
				done +
				" no " +
				readings.length +
				" foto. Pēc brīža nospiediet «Atjaunot».",
		);
	if (state.mode === "add") {
		const first = readings[0];
		return registration(
			scope,
			state,
			label(first, first.serials.length === 1 ? first.serials[0] : undefined),
		);
	}
	const seen = new Set<string>();
	const rows = readings
		.flatMap((reading, i) =>
			(reading.serials.length ? reading.serials : [""]).map((serial) => ({
				serial,
				reading,
				photo: i + 1,
			})),
		)
		.filter(({ serial }) => {
			const key = photoSerialKey(serial);
			if (!key) return true;
			if (seen.has(key)) return false;
			seen.add(key);
			return true;
		});
	const current = rows[state.cursor];
	if (data.choice === "add-unmatched" && current) {
		return registration(
			scope,
			start("add"),
			label(
				current.reading,
				text(data.serial) || state.correction || current.serial,
			),
			"Jauns instruments jāreģistrē atsevišķi. Pārējo instrumentu pārvietošanai vēlreiz atveriet izvēlni «Instrumenti».",
		);
	}
	if (
		data.choice === "skip-match" &&
		current &&
		(state.selected.length || state.cursor + 1 < rows.length)
	) {
		state.cursor++;
		delete state.correction;
	}
	if (
		data.choice === "resolve" &&
		typeof data.serial === "string" &&
		data.serial.trim()
	)
		state.correction = normalizePhotoSerial(text(data.serial));
	const remaining = rows.slice(state.cursor);
	const codes = remaining.map(({ serial }, i) =>
		i === 0 && state.correction ? state.correction : serial,
	);
	const matches = await matchTransferSerials(prisma, scope, codes);
	for (const [index, candidates] of matches.entries()) {
		const row = remaining[index];
		const chosen =
			candidates.length === 1
				? candidates[0]
				: index === 0
					? candidates.find((t) => ref(t) === data.match)
					: undefined;
		if (!chosen) {
			const options =
				candidates.length <= 20 ? candidates.map((t) => option(scope, t)) : [];
			const reason = !candidates.length
				? "Nav viennozīmīgas atbilstības. Ievadiet vai labojiet sērijas numuru."
				: options.length
					? "Vairākas atbilstības. Izvēlieties instrumentu."
					: "Pārāk daudz atbilstību. Izlaidiet šo numuru un atlasiet instrumentu manuāli.";
			return check(
				state,
				"Foto " + row.photo + " · " + reason,
				codes[index],
				options,
				state.selected.length > 0 || index < remaining.length - 1,
			);
		}
		if (!state.selected.includes(ref(chosen))) {
			if (state.selected.length >= transferToolLimit)
				return check(
					state,
					"Vienlaikus var atlasīt līdz 10 instrumentiem. Izlaidiet papildu instrumentu vai atgriezieties pie atlases.",
					codes[index],
					[option(scope, chosen)],
					true,
				);
			state.selected.push(ref(chosen));
		}
		state.cursor++;
		delete state.correction;
	}
	return preview(scope, state);
}

async function exchange(
	scope: Scope,
	screen: string,
	data: Form,
	state: State,
): Promise<FlowResult | null> {
	if (
		screen === "TOOL_REGISTER" &&
		data.choice === "register" &&
		state.mode === "add"
	)
		return submitRegistration(scope, state, data);
	if (
		screen === "TOOL_APPROVER" &&
		data.choice === "choose-approver" &&
		state.mode === "move"
	)
		return preview(scope, state, text(data.approver, 150));
	if (
		screen === "TOOL_CHECK" &&
		state.batch &&
		["resolve", "skip-match", "add-unmatched"].includes(String(data.choice))
	) {
		const batch = await readPhotoBatch(scope, state.batch);
		if (!batch) return null;
		const latest = await waitForPhotoBatch(scope, batch, Date.now() + 1200);
		return latest
			? processPhotos(scope, state, batchReadings(latest), data)
			: null;
	}
	const adding =
		screen === "TOOL_ADD" &&
		state.mode === "add" &&
		data.choice === "read-label";
	const moving =
		screen === "TOOL_MOVE" &&
		state.mode === "move" &&
		["continue-move", "append-tool", "filter-tools"].includes(
			String(data.choice),
		);
	if (!adding && !moving) return null;
	const deadline = Date.now() + 4000;
	let stored: Awaited<ReturnType<typeof savePhotoBatch>> | undefined;
	const photos = photoBatchInput.safeParse(data.photos);
	if (photos.success) {
		if (adding && photos.data.length !== 1) return null;
		stored = await savePhotoBatch(scope, state.capture, photos.data);
		state.batch = stored.id;
	} else if (data.photos && (!Array.isArray(data.photos) || data.photos.length))
		throw new InventoryError(400, "Pārbaudiet foto un mēģiniet vēlreiz.");
	if (moving) {
		const kept = refs.safeParse(data.kept ?? []);
		if (!kept.success) return null;
		state.selected = state.selected.filter((value) =>
			kept.data.includes(value),
		);
		const tool = toolRef.safeParse(data.tool);
		if (
			tool.success &&
			data.choice !== "filter-tools" &&
			!state.selected.includes(tool.data)
		) {
			if (state.selected.length === transferToolLimit)
				return moveScreen(
					scope,
					state,
					"Vienā pieprasījumā var atlasīt līdz 10 instrumentiem.",
				);
			state.selected.push(tool.data);
		}
		state.destination = text(data.destination, 200);
		if (data.choice === "filter-tools") {
			const query = text(data.query);
			state.page = query === state.query && state.more ? state.page + 1 : 0;
			state.query = query;
			return moveScreen(scope, state);
		}
		if (data.choice === "append-tool")
			return moveScreen(
				scope,
				state,
				tool.success ? undefined : "Izvēlieties instrumentu.",
			);
		if (!state.destination || (!state.selected.length && !state.batch))
			return moveScreen(
				scope,
				state,
				"Pievienojiet instrumentu un izvēlieties, kur to pārvietot.",
			);
	}
	if (!state.batch)
		return adding ? registration(scope, state) : preview(scope, state);
	const batch = stored ?? (await readPhotoBatch(scope, state.batch));
	if (!batch) return null;
	const latest = await waitForPhotoBatch(scope, batch, deadline);
	return latest
		? processPhotos(scope, state, batchReadings(latest), data)
		: null;
}

export async function exchangeInstruments(
	scope: Scope,
	screen: string,
	data: Form,
	{ registrationOnly = false } = {},
): Promise<FlowResult | null> {
	if (screen === "TOOL_MENU") {
		const adding = data.choice === "register-tool";
		if (registrationOnly && !adding) return null;
		const state = start(adding ? "add" : "move");
		if (adding && scope.manager?.separateInstrumentPhoto)
			return { screen: "TOOL_PHOTO", data: { state: JSON.stringify(state) } };
		return adding
			? {
					screen: "TOOL_ADD",
					data: {
						state: JSON.stringify(state),
						message:
							"Fotografējiet viena instrumenta etiķeti vai turpiniet bez foto, lai ievadītu datus manuāli.",
					},
				}
			: moveScreen(scope, state);
	}
	const state = parseState(data.state);
	if (!state || (registrationOnly && state.mode !== "add")) return null;
	if (registrationOnly && screen === "TOOL_CHECK" && data.choice !== "resolve")
		return null;
	try {
		return await exchange(scope, screen, data, state);
	} catch (error) {
		if (!(error instanceof InventoryError)) throw error;
		if (screen === "TOOL_ADD")
			return {
				screen,
				data: { state: JSON.stringify(state), message: error.message },
			};
		if (screen === "TOOL_CHECK")
			return check(state, error.message + " Atgriezieties pie atlases.");
		if (screen === "TOOL_APPROVER")
			return approval(scope, state, error.message);
		return moveScreen(scope, { ...state, selected: [] }, error.message);
	}
}
