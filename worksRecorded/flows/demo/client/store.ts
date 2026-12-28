import baseConfig from "@/components/sitediary/configs/defaultConfigLV_27042026.json";
import { buildDefaultConstructionDiaryConfig } from "@/flows/default-construction/lib/diary-config";
import {
	buildForma2AnalyticsView,
	extractForma2PositionsFromRows,
	type Forma2MaterialRule,
	suggestForma2Position,
} from "@/flows/default-construction/lib/forma2-analytics";
import { resolveVisualWorkLayer } from "@/flows/default-construction/visual/layer-settings";
import type { VisualDrawing } from "@/flows/default-construction/visual/model";
import { compareVisualPlanProgress } from "@/flows/default-construction/visual/planning-model";
import type { FimaActSetting } from "@/lib/fima/act-register";
import {
	DEMO_ORGANIZATION_ID,
	DEMO_PROJECT_NAME,
	DEMO_SITE_ID,
} from "../constants";
import { windowPositions } from "../windows";
import {
	type AccountingCommand,
	applyAccounting,
	checkPaidInvoices,
	type Ledger,
} from "./accounting";
import { type ApprovalState, initialApprovals } from "./approvals";
import { readDemoBisLink } from "./bis-links";
import fixture from "./fixture.json";
import { schedule, tasksOf } from "./schedule";
import voiceMessages from "./voice-messages.json";
import warehouseInvoice from "./warehouse-sample.json";

type LocalRecord = Record<string, any>;
export type LocalData = {
	snapshot: LocalRecord;
	workers: LocalRecord[];
	timelogs: LocalRecord[];
	photos: LocalRecord[];
	documents: LocalRecord[];
	beginRows: LocalRecord[];
	dailyPlans?: LocalRecord[];
	feedback?: LocalRecord;
	warehouseFeedback?: LocalRecord;
	materialRules?: Forma2MaterialRule[];
	warehouseInvoiceImported?: boolean;
	approvals: ApprovalState;
	accounting?: Ledger;
	actSettings?: Record<string, FimaActSetting>;
	planLinks?: Record<string, string[]>;
};
const storageKey = "worksrecorded:ozolu:client:v4";
const PHOTOS_PER_PAGE = 30;
const LABOR_HOURLY_RATE = 12.5;
const slabDrawing: VisualDrawing = {
	id: "643350a5-718b-4290-bc91-af9bd9dd7318",
	name: "BK-04 · 4. stāva pārseguma plāns.pdf",
	createdAt: "2026-11-08T17:05:12.516Z",
	state: {
		version: 1,
		location: "4. stāvs",
		status: "complete",
		pageCount: 1,
		pageScales: { "1": 100 },
		processed: 0,
		evidence: [],
		marks: [],
		unlocated: [],
		error: null,
		lockedAt: null,
		attempts: [],
	},
};
const listeners = new Set<() => void>();
const sampleVoiceByRecord: Readonly<Record<string, string>> = voiceMessages;
let data = hydrate({
	...structuredClone(fixture),
	approvals: initialApprovals(),
});
let restored = false;
const diaries = new Map<string, any>();
function hydrate(value: LocalData) {
	value.approvals ??= initialApprovals();
	const budget = value.snapshot.forma2.data;
	budget.siteName = DEMO_PROJECT_NAME;
	if (
		budget.document?.id === fixture.snapshot.forma2.data.document.id &&
		!budget.clientCosts.positions.some(
			(p: LocalRecord) => p.categoryCode === "5",
		)
	) {
		const positions = windowPositions.map(({ position }) => ({ ...position }));
		budget.clientCosts.positions.push(...positions);
		budget.document.fileName = "Ozolu dzīvojamā nama tāme.xlsx";
		budget.document.sheetName = "Būvdarbi";
		budget.document.positionCount = budget.clientCosts.positions.length;
		budget.resultRows = buildForma2AnalyticsView({
			...budget.clientCosts,
			includeSuggestions: false,
		}).resultRows;
		for (const { name, unit } of positions) {
			value.snapshot.config.Works.DropDownOptions[name] = name;
			for (const { planning } of value.snapshot.drawings) {
				planning.workOptions.push({ work: name, unit });
			}
		}
	}
	for (const source of value.snapshot.forma2.data.clientCosts.sources) {
		if (source.invoiceUrl === "/demo/ozolu-parauga-rekins.pdf")
			source.invoiceUrl = warehouseInvoice.fileUrl;
	}
	if (!value.documents.some((document) => document.id === slabDrawing.id)) {
		const { id, name, createdAt, state } = slabDrawing;
		const { location, status } = state;
		const { drawings, index } = value.snapshot;
		const planning =
			drawings[0]?.planning ?? fixture.snapshot.drawings[0].planning;
		index.locations = [
			location,
			...index.locations.filter((item: string) => item !== location),
		];
		index.drawings.unshift({ id, name, createdAt, location, status });
		drawings.push({
			drawing: structuredClone(slabDrawing),
			planning: { ...structuredClone(planning), location, plans: [] },
		});
		value.documents.push({ id, url: "/demo/ozolu-bk-04.pdf" });
	}
	for (const row of value.snapshot.diary.rows) {
		const sample = sampleVoiceByRecord[row.id];
		if (!row.originalAudioUrl && sample) row.originalAudioUrl = sample;
	}
	for (const item of value.snapshot.drawings) {
		for (const contact of item.planning.contacts) {
			if (contact.id === "ozolu-contact") contact.id = "member:ozolu-user";
		}
	}
	for (const row of [
		...value.snapshot.diary.rows,
		...value.timelogs,
		...value.photos,
	]) {
		for (const key of [
			"Date",
			"Date_Custom_1",
			"Date_Custom_2",
			"createdAt",
			"startTime",
			"endTime",
			"date",
		]) {
			if (typeof row[key] === "string" && row[key])
				row[key] = new Date(row[key]);
		}
	}
	return value;
}
export function getData() {
	return data;
}
export function getTimeRows() {
	return data.timelogs.map((row) => {
		const worker = data.workers.find((worker) => worker.id === row.workerId);
		const time = (value: string | null) =>
			value
				? new Date(value).toLocaleTimeString("lv-LV", {
						timeZone: "Europe/Riga",
						hour: "2-digit",
						minute: "2-digit",
						second: "2-digit",
						hour12: false,
					})
				: "";
		return {
			id: row.id,
			date: new Date(row.date)
				.toLocaleDateString("lv-LV", {
					day: "2-digit",
					month: "2-digit",
					year: "numeric",
				})
				.replace(/\.$/, ""),
			clockIn: time(row.clockIn),
			clockOut: time(row.clockOut),
			timeWorked:
				row.clockIn && row.clockOut
					? Math.round(
							(new Date(row.clockOut).getTime() -
								new Date(row.clockIn).getTime()) /
								36000,
						) / 100
					: 0,
			location: row.wocation ?? "",
			works: row.works ?? "",
			workerName: [worker?.name, worker?.surname].filter(Boolean).join(" "),
			workerRole: worker?.role ?? "",
		};
	});
}
export function subscribe(listener: () => void) {
	listeners.add(listener);
	return () => {
		listeners.delete(listener);
	};
}
export function restoreData() {
	if (restored || typeof window === "undefined") return;
	restored = true;
	let saved: string | null;
	try {
		saved = localStorage.getItem(storageKey);
	} catch {
		return;
	}
	if (saved) {
		try {
			const parsed = JSON.parse(saved);
			if (parsed.snapshot?.settings?.siteId === DEMO_SITE_ID)
				data = hydrate(parsed);
		} catch {
			localStorage.removeItem(storageKey);
		}
	}
	notify();
}
function notify() {
	diaries.clear();
	for (const listener of listeners) listener();
}
export function saveLocal(change: (draft: LocalData) => void) {
	const next = structuredClone(data);
	change(next);
	next.snapshot.version = `local:${crypto.randomUUID()}`;
	synchronize(next);
	checkPaidInvoices(data, next);
	return persist(next);
}
export function saveActSetting(key: string, setting: FimaActSetting) {
	persist({ ...data, actSettings: { ...data.actSettings, [key]: setting } });
}
export function saveAccounting(command: AccountingCommand) {
	persist({ ...data, accounting: applyAccounting(data, command) });
}
export function saveApprovals(change: (state: ApprovalState) => void) {
	const approvals = structuredClone(data.approvals);
	change(approvals);
	persist({ ...data, approvals });
	return { success: true };
}
function persist(next: LocalData) {
	const encoded = JSON.stringify(next);
	localStorage.setItem(storageKey, encoded);
	data = next;
	notify();
	return data;
}
function synchronize(next: LocalData) {
	if (next.planLinks) schedule(tasksOf(next), next.planLinks);
	const rows = next.snapshot.diary.rows as LocalRecord[];
	const costs = next.snapshot.forma2.data.clientCosts;
	costs.sources = costs.sources.filter(
		(source: LocalRecord) =>
			source.type !== "work" || rows.some((row) => row.id === source.id),
	);
	for (const row of rows) {
		const source = costs.sources.find(
			(item: LocalRecord) => item.type === "work" && item.id === row.id,
		);
		const workers =
			row.WorkersInvolved == null || row.WorkersInvolved === ""
				? NaN
				: Number(row.WorkersInvolved);
		const duration =
			row.TimeInvolved == null || row.TimeInvolved === ""
				? NaN
				: Number(row.TimeInvolved);
		const hours =
			Number.isFinite(workers) && Number.isFinite(duration)
				? workers * duration
				: null;
		const actualCost = hours === null ? null : hours * LABOR_HOURLY_RATE;
		if (row.beginSalaryAllocation)
			row.beginSalaryAllocation.totalCents =
				actualCost === null ? null : Math.round(actualCost * 100);
		const fields = {
			label: row.Works,
			secondaryLabel: row.Location,
			date: new Date(row.Date).toISOString(),
			quantity: Number(row.Amounts) || null,
			reportedQuantity: Number(row.Amounts) || null,
			unit: row.Units,
			hours,
			actualCost,
			hourlyRate: LABOR_HOURLY_RATE,
		};
		if (source) Object.assign(source, fields);
		else {
			const position = costs.positions.find(
				(position: LocalRecord) => position.name === row.Works,
			);
			costs.sources.push({
				id: row.id,
				type: "work",
				selectedPositionId: position?.id ?? null,
				...fields,
			});
			if (position)
				costs.allocations.push({
					method: "manual",
					sourceId: row.id,
					sourceType: "work",
					positionId: position.id,
				});
		}
	}
	next.snapshot.forma2.data.resultRows = buildForma2AnalyticsView({
		...costs,
		includeSuggestions: false,
	}).resultRows;
	const actuals = rows.map((row) => ({
		id: row.id,
		date: new Date(row.Date).toISOString().slice(0, 10),
		work: row.Works,
		location: row.Location,
		unit: row.Units,
		quantity: Number(row.Amounts) || null,
	}));
	for (const item of next.snapshot.drawings) {
		item.drawing.state.evidence = item.drawing.state.evidence.filter(
			(evidence: LocalRecord) =>
				rows.some((row) => row.id === evidence.recordId),
		);
		const evidenceIds = new Set(
			item.drawing.state.evidence.map((evidence: LocalRecord) => evidence.id),
		);
		item.drawing.state.marks = item.drawing.state.marks.filter(
			(mark: LocalRecord) => evidenceIds.has(mark.evidenceId),
		);
		for (const evidence of item.drawing.state.evidence) {
			const row = rows.find((row) => row.id === evidence.recordId);
			if (!row) continue;
			Object.assign(evidence, {
				work: row.Works,
				location: row.Location,
				description: row.Comments,
				date: new Date(row.Date).toISOString(),
				amount: Number(row.Amounts) || null,
				unit: row.Units,
			});
			for (const mark of item.drawing.state.marks.filter(
				(mark: LocalRecord) => mark.evidenceId === evidence.id,
			))
				mark.layer = resolveVisualWorkLayer(
					row.Works,
					next.snapshot.index.layerConfiguration.settings,
				);
		}
		item.planning.plans = item.planning.plans.map((plan: LocalRecord) => ({
			...plan,
			progress: compareVisualPlanProgress(
				plan as any,
				actuals as any,
				new Date().toISOString().slice(0, 10),
			),
		}));
	}
}
export function getDiarySnapshot(bis: boolean, bisScope: string | null = null) {
	const scope = bis ? null : bisScope;
	const key = bis ? "bis" : `diary:${scope ?? ""}`;
	if (diaries.has(key)) return diaries.get(key);
	const workUnits = new Map<string, string>(
		data.snapshot.forma2.data.clientCosts.positions
			.filter((position: LocalRecord) => position.kind === "work")
			.map((position: LocalRecord) => [position.name, position.unit]),
	);
	for (const row of data.snapshot.diary.rows) {
		if (!workUnits.has(row.Works)) workUnits.set(row.Works, row.Units ?? "");
	}
	const config = bis
		? data.snapshot.config
		: buildDefaultConstructionDiaryConfig({
				organizationId: DEMO_ORGANIZATION_ID,
				siteDiaryRecordsMap: {
					...structuredClone(baseConfig),
					Location: {
						...baseConfig.Location,
						DropDownOptions: data.snapshot.config.Location.DropDownOptions,
					},
					Works: {
						...baseConfig.Works,
						DropDownOptions: data.snapshot.config.Works.DropDownOptions,
					},
					Units: {
						...baseConfig.Units,
						DropDownOptions: data.snapshot.config.Units.DropDownOptions,
					},
					otherSettings: {
						...data.snapshot.config.otherSettings,
						fimaCollaboration: false,
						preferConfigDisplayNames: false,
						beginSalaryAllocation: undefined,
						defaultConstructionProductivity: {
							version: 4,
							works: Array.from(workUnits, ([work, unit]) => ({
								work,
								unit,
								laborNormHoursPerUnit: null,
								hourlyCost: LABOR_HOURLY_RATE,
								costCalculationMode: "hourly",
							})),
						},
					},
				},
			});
	const rawRows = data.snapshot.diary.rows as LocalRecord[];
	let diary = data.snapshot.diary;
	if (scope || rawRows.some((row) => row.demoBisLinked)) {
		diary = {
			...diary,
			rows: rawRows.map((row) => {
				const link = readDemoBisLink(row, scope);
				return link || row.demoBisLinked
					? {
							...row,
							BISId: link?.BISId ?? null,
							bisStatus: link?.bisStatus ?? null,
						}
					: row;
			}),
		};
	}
	const snapshot = {
		...data.snapshot,
		config,
		diary,
		version: `${data.snapshot.version}:${key}`,
	};
	diaries.set(key, snapshot);
	return snapshot;
}

export function getWorkPositionCodes(value: LocalData) {
	const costs = value.snapshot.forma2.data.clientCosts;
	const codes = new Map<string, string>(
		costs.positions.map((position: LocalRecord) => [
			position.id,
			position.code,
		]),
	);
	const byRecord = new Map<string, string>();
	for (const allocation of costs.allocations) {
		const code = codes.get(allocation.positionId);
		if (allocation.sourceType === "work" && code) {
			byRecord.set(allocation.sourceId, code);
		}
	}
	return byRecord;
}
export function localDrawingUrl(id: string) {
	return data.documents.find((document) => document.id === id)?.url ?? "";
}
export function readFileDataUrl(file: File): Promise<string> {
	return new Promise((resolve, reject) => {
		const reader = new FileReader();
		reader.onload = () => resolve(String(reader.result));
		reader.onerror = () => reject(reader.error);
		reader.readAsDataURL(file);
	});
}
export async function localFetch(
	input: RequestInfo | URL,
	init?: RequestInit,
): Promise<Response> {
	const url = new URL(
		input instanceof Request ? input.url : String(input),
		typeof window === "undefined" ? "http://localhost" : window.location.origin,
	);
	const prefix = `/api/sites/${DEMO_SITE_ID}`;
	const json = (value: unknown) =>
		new Response(JSON.stringify(value), {
			headers: { "content-type": "application/json" },
		});
	if (
		url.pathname === "/api/warehouse/invoices/import" &&
		init?.method === "POST"
	) {
		const { importWarehouseSample } = await import("./warehouse");
		const body = JSON.parse(String(init.body ?? "{}"));
		return json(importWarehouseSample(body?.receipt));
	}
	if (url.pathname.startsWith(prefix)) {
		const route = url.pathname.slice(prefix.length);
		if (route === "/bis-diary") {
			const { demoBisPhotos, loadDemoBisOptions, syncDemoBisRecords } =
				await import("./bis");
			if (init?.method === "POST")
				return json({ records: await syncDemoBisRecords() });
			if (url.searchParams.get("kind") === "attachments")
				return json({ data: demoBisPhotos() });
			return loadDemoBisOptions(url.search, init?.signal);
		}
		if (route === "/photos") {
			const requestedPage = Number(url.searchParams.get("page"));
			const page =
				Number.isSafeInteger(requestedPage) && requestedPage > 0
					? requestedPage
					: 1;
			const start = (page - 1) * PHOTOS_PER_PAGE;
			const photos = data.photos
				.filter((photo) => photo.fileUrl)
				.sort((left, right) => +new Date(right.Date) - +new Date(left.Date));
			return json({
				photos: photos.slice(start, start + PHOTOS_PER_PAGE),
				totalCount: photos.length,
			});
		}
		if (route === "/limeni-project" || route === "/limeni-workspace")
			return json(
				route === "/limeni-workspace" ? data.snapshot.settings : data.snapshot,
			);
		if (route === "/visual") return json(data.snapshot.index);
		const drawingId = route.split("/")[2];
		const item = data.snapshot.drawings.find(
			(item: LocalRecord) => item.drawing.id === drawingId,
		);
		if (item && url.searchParams.has("pdf")) {
			const drawingUrl = localDrawingUrl(drawingId);
			return drawingUrl
				? globalThis.fetch(drawingUrl)
				: new Response(null, { status: 404 });
		}
		if (item && route.endsWith("/planning")) return json(item.planning);
		if (item) return json(item.drawing);
		if (route === "/forma2/results") return json(data.snapshot.forma2);
		if (route === "/forma2/extract" && init?.body instanceof FormData) {
			const file = init.body.get("file");
			if (!(file instanceof Blob))
				return new Response("Missing file", { status: 400 });
			const XLSX = await import("xlsx");
			const workbook = XLSX.read(await file.arrayBuffer(), { type: "array" });
			return json({
				sheets: workbook.SheetNames.map((sheetName) =>
					extractForma2PositionsFromRows(
						XLSX.utils.sheet_to_json(workbook.Sheets[sheetName], { header: 1 }),
						sheetName,
					),
				),
			});
		}
		if (route === "/forma2/auto-assign") {
			let assigned = 0;
			saveLocal((draft) => {
				const costs = draft.snapshot.forma2.data.clientCosts;
				for (const source of costs.sources) {
					if (
						costs.allocations.some(
							(item: LocalRecord) => item.sourceId === source.id,
						)
					)
						continue;
					const match = suggestForma2Position(source, costs.positions);
					if (!match || match.confidence < 0.8) continue;
					costs.allocations.push({
						sourceId: source.id,
						sourceType: source.type,
						positionId: match.positionId,
						method: "automatic",
						confidence: match.confidence,
					});
					assigned++;
				}
			});
			return json({ assigned });
		}
	}
	if (url.pathname.startsWith("/api/")) {
		const { invokeLocalAction } = await import("./actions");
		if (url.pathname.includes("diary"))
			return json(
				await invokeLocalAction(
					"",
					url.pathname.includes("filters")
						? "getSiteDiaryFilters"
						: "getLimeniDiarySnapshot",
					[],
				),
			);
		if (url.pathname.includes("schema"))
			return json({
				locations: data.snapshot.index.locations,
				works: data.snapshot.drawings[0].planning.workOptions.map(
					(item: LocalRecord) => item.work,
				),
			});
		return new Response(
			JSON.stringify({
				error:
					"Šī darbība izmanto servera pakalpojumu. Ozolu dati tiek glabāti šajā pārlūkā.",
			}),
			{ status: 501, headers: { "content-type": "application/json" } },
		);
	}
	if (
		url.origin !== window.location.origin &&
		!["blob:", "data:"].includes(url.protocol)
	)
		throw new Error("Ozolu projektam tiek izmantoti tikai lokāli materiāli.");
	return globalThis.fetch(input, init);
}
if (typeof window !== "undefined") {
	window.addEventListener("works-recorded:project-patch", (event) => {
		const detail = (event as CustomEvent).detail;
		if (detail?.siteId === DEMO_SITE_ID && typeof detail.apply === "function")
			saveLocal((draft) => {
				draft.snapshot = detail.apply(draft.snapshot);
			});
	});
	window.addEventListener("storage", (event) => {
		if (event.key === storageKey && event.newValue) {
			data = hydrate(JSON.parse(event.newValue));
			notify();
		}
	});
}
