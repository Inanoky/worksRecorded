import type { PDFDocumentLoadingTask, PDFDocumentProxy } from "pdfjs-dist";
import type { getVisualDrawings, getVisualPlanning } from "./actions";
import {
	type DrawingPageMeasurement,
	readDrawingPageMeasurement,
} from "./drawing-scale";
import type { VisualDrawing } from "./model";
import { visualWorkGeometry } from "./planning-copy";
import { renderPlanningImages } from "./planning-image";
import {
	PlanningImageCache,
	type PlanningImagePlan,
	planningImageCacheKey,
} from "./planning-image-cache";
import {
	applyVisualPlanProgressUpdate,
	summarizeVisualPlanProgress,
	type VisualPlanProgressEntry,
} from "./planning-model";
import { PlanningSaveQueue, planningItem } from "./planning-save-queue";
import {
	newerWhatsAppSiteContact,
	type PlanningWhatsAppSiteContact,
} from "./planning-whatsapp";
import type { PreparedPreview } from "./prepared-preview-model";
import type { PersistentProjectCache } from "./project-persistent-cache";
import type { LimeniProjectSnapshot } from "./project-snapshot-store";
import { patchProject } from "./project-sync";
import {
	type SectionBoundaryMap,
	SMERLA_SECTION_MAP_SITE_ID,
} from "./section-boundaries";
import { fetchSectionDrawing } from "./section-drawing-client";
import {
	readWhatsAppGroups,
	type WhatsAppGroupConnection,
} from "./whatsapp-groups-client";

export const VISUAL_CACHE_FRESH_MS = 60_000;
export const VISUAL_PLANNING_CACHE_INVALIDATED =
	"works-recorded:visual-planning-cache-invalidated";

export function invalidateVisualPlanningClientCache(siteId: string) {
	if (typeof window === "undefined") return;
	window.dispatchEvent(
		new CustomEvent(VISUAL_PLANNING_CACHE_INVALIDATED, {
			detail: { siteId },
		}),
	);
}

export type VisualDrawingIndex = Awaited<ReturnType<typeof getVisualDrawings>>;
export type VisualPlanningIndex = Awaited<ReturnType<typeof getVisualPlanning>>;

type CacheEntry<T> = {
	updatedAt: number;
	value: T;
};
type ResourceRequest<T> = {
	generation: number;
	promise: Promise<T>;
};
type DrawingRequest = ResourceRequest<VisualDrawing> & {
	controller: AbortController;
};
type PdfEntry = {
	controller: AbortController;
	promise: Promise<PDFDocumentProxy>;
	task?: PDFDocumentLoadingTask;
	references: number;
};
type LoadOptions = { force?: boolean };
type TilePriority = { background: boolean };

export class VisualClientCache {
	private suspended = false;
	private planningImages = new PlanningImageCache();
	private whatsAppGroups?: CacheEntry<WhatsAppGroupConnection>;
	private recentlySentSiteContact?: CacheEntry<PlanningWhatsAppSiteContact>;
	private whatsAppGroupRequest?: {
		controller: AbortController;
		promise: Promise<WhatsAppGroupConnection>;
	};

	rememberWhatsAppSiteContact(contact: PlanningWhatsAppSiteContact) {
		if (newerWhatsAppSiteContact(contact, this.recentlySentSiteContact?.value))
			this.recentlySentSiteContact = { value: contact, updatedAt: this.now() };
	}

	peekWhatsAppSiteContact(saved?: PlanningWhatsAppSiteContact | null) {
		const recent = this.recentlySentSiteContact;
		return recent &&
			this.isFresh(recent) &&
			newerWhatsAppSiteContact(recent.value, saved)
			? recent.value.value
			: (saved?.value ?? "");
	}

	peekWhatsAppGroups() {
		return this.whatsAppGroups?.value;
	}

	setWhatsAppGroups(value?: WhatsAppGroupConnection) {
		this.whatsAppGroupRequest?.controller.abort();
		this.whatsAppGroupRequest = undefined;
		this.whatsAppGroups = value ? { value, updatedAt: this.now() } : undefined;
	}

	loadWhatsAppGroups({ force = false }: LoadOptions = {}) {
		if (this.whatsAppGroupRequest) return this.whatsAppGroupRequest.promise;
		const cached = this.whatsAppGroups;
		if (
			!force &&
			cached &&
			this.now() - cached.updatedAt < VISUAL_CACHE_FRESH_MS
		)
			return Promise.resolve(cached.value);
		const controller = new AbortController();
		const promise = readWhatsAppGroups(this.siteId, {
			signal: controller.signal,
		})
			.then((value) => {
				controller.signal.throwIfAborted();
				this.whatsAppGroups = { value, updatedAt: this.now() };
				return value;
			})
			.finally(() => {
				if (this.whatsAppGroupRequest?.controller === controller)
					this.whatsAppGroupRequest = undefined;
			});
		this.whatsAppGroupRequest = { controller, promise };
		return promise;
	}

	planningImageKey(
		url: string,
		plan: PlanningImagePlan,
		color: string,
		section?: string,
	) {
		return planningImageCacheKey(
			this.preparedManifest(url)?.source ?? url,
			plan,
			color,
			section,
		);
	}
	peekPlanningImages(key: string) {
		return this.planningImages.peek(key);
	}
	loadPlanningImages(
		url: string,
		plan: PlanningImagePlan,
		color: string,
		section?: string,
	) {
		const key = this.planningImageKey(url, plan, color, section);
		return this.planningImages.load(
			url,
			key,
			async (signal) => {
				const sectionImage = section
					? fetchSectionDrawing(this.siteId, section, signal)
					: Promise.resolve(null);
				const lease = this.openPdf(url);
				try {
					const [images, drawing] = await Promise.all([
						lease.promise.then((pdf) => {
							signal.throwIfAborted();
							return renderPlanningImages(pdf, plan, color, signal);
						}),
						sectionImage,
					]);
					return drawing ? [...images, drawing] : images;
				} finally {
					lease.release();
				}
			},
			this.prepared.get(url)?.persistence,
		);
	}
	private managed = false;
	private seeding = false;
	private tileRequests = new Map<
		string,
		{ promise: Promise<Blob>; priority: TilePriority }
	>();
	private tileBlobs = new Map<string, Blob>();
	private tilesActive = 0;
	private tilesWaiting: Array<{ resolve: () => void; priority: TilePriority }> =
		[];
	private tileAbort = new AbortController();
	private prepared = new Map<
		string,
		{ manifest: PreparedPreview; persistence?: PersistentProjectCache }
	>();
	private preparedRequests = new Map<string, Promise<unknown>>();
	seedProject(
		snapshot: LimeniProjectSnapshot,
		persistence?: PersistentProjectCache,
	) {
		this.managed = true;
		this.seeding = true;
		const allowed = new Set(snapshot.drawings.map((item) => item.drawing.id));
		for (const id of this.drawings.keys())
			if (!allowed.has(id)) this.removeDrawing(id);
		this.rememberIndex(snapshot.index);
		for (const item of snapshot.drawings) {
			const url = `${this.endpoint(item.drawing.id)}?pdf=1`;
			if (
				this.prepared.get(url)?.manifest.source !== item.preview?.source &&
				this.prepared.has(url)
			)
				this.removeDrawing(item.drawing.id);
			this.rememberDrawing(item.drawing);
			this.rememberPlanning(item.drawing.id, item.planning);
			if (item.preview)
				this.prepared.set(`${this.endpoint(item.drawing.id)}?pdf=1`, {
					manifest: item.preview,
					persistence,
				});
		}
		this.seeding = false;
	}
	async loadDrawingTile(
		url: string,
		page: number,
		level: number,
		ordinal: number,
		{ background = false }: { background?: boolean } = {},
	): Promise<Blob> {
		const prepared = this.prepared.get(url);
		const tileUrl = prepared?.manifest.pages.find((item) => item.page === page)
			?.tiles?.levels[level]?.urls[ordinal];
		if (!prepared || !tileUrl) throw new Error("Tile unavailable");
		const key = `tile:v1:${prepared.manifest.source}:${page}:${level}:${ordinal}`;
		const cached = this.tileBlobs.get(key);
		if (cached) {
			this.tileBlobs.delete(key);
			this.tileBlobs.set(key, cached);
			return cached;
		}
		const pending = this.tileRequests.get(key);
		if (pending) {
			if (!background) pending.priority.background = false;
			return pending.promise;
		}
		const priority = { background };
		const signal = this.tileAbort.signal;
		const work = (async () => {
			if (this.tilesActive >= 6)
				await new Promise<void>((resolve) =>
					this.tilesWaiting.push({ resolve, priority }),
				);
			else this.tilesActive++;
			try {
				if (signal.aborted)
					throw new DOMException("Tile cancelled", "AbortError");
				let blob = await prepared.persistence?.read<Blob>(key);
				if (!blob || !blob.type.startsWith("image/")) {
					const response = await fetch(tileUrl, {
						cache: "no-store",
						signal,
						priority: priority.background ? "low" : "high",
					});
					if (!response.ok) throw new Error("Tile unavailable");
					blob = await response.blob();
					if (!blob.type.startsWith("image/") || blob.size > 4_000_000)
						throw new Error("Invalid tile");
					if (!signal.aborted) void prepared.persistence?.write(key, blob);
				}
				if (signal.aborted)
					throw new DOMException("Tile cancelled", "AbortError");
				this.tileBlobs.set(key, blob);
				while (this.tileBlobs.size > 64)
					this.tileBlobs.delete(this.tileBlobs.keys().next().value as string);
				return blob;
			} finally {
				const foreground = this.tilesWaiting.findIndex(
					({ priority }) => !priority.background,
				);
				const [next] = this.tilesWaiting.splice(Math.max(0, foreground), 1);
				if (next) next.resolve();
				else this.tilesActive--;
			}
		})();
		this.tileRequests.set(key, { promise: work, priority });
		try {
			return await work;
		} finally {
			if (this.tileRequests.get(key)?.promise === work)
				this.tileRequests.delete(key);
		}
	}
	preparedManifest(url: string) {
		return this.prepared.get(url)?.manifest;
	}
	preparedMeasurement(url: string, page: number) {
		const item = this.preparedManifest(url)?.pages.find(
			(item) => item.page === page,
		);
		return item
			? { width: item.width, height: item.height, scales: item.scales }
			: undefined;
	}
	async loadPreparedPreview(url: string, page: number) {
		const cached = this.peekPreview(url, page);
		if (cached) return cached;
		const key = `${url}:${page}`;
		const pending = this.preparedRequests.get(key);
		if (pending) {
			await pending;
			return this.peekPreview(url, page);
		}
		const prepared = this.prepared.get(url);
		const item = prepared?.manifest.pages.find((item) => item.page === page);
		if (!prepared || !item) throw new Error("Prepared page unavailable");
		const generation = this.previewGeneration;
		const work = (async () => {
			const blobKey = `preview:${prepared.manifest.source}:${page}`;
			let blob = await prepared.persistence?.read<Blob>(blobKey);
			let downloaded = false;
			const download = async () => {
				const response = await fetch(item.url, { cache: "no-store" });
				if (!response.ok) throw new Error("Preview unavailable");
				const blob = await response.blob();
				if (generation !== this.previewGeneration)
					throw new DOMException("Preview cancelled", "AbortError");
				if (!blob.type.startsWith("image/") || blob.size > 4_000_000)
					throw new Error("Invalid preview");
				downloaded = true;
				return blob;
			};
			let image: ImageBitmap;
			try {
				if (!blob) blob = await download();
				image = await createImageBitmap(blob);
			} catch {
				blob = await download();
				image = await createImageBitmap(blob);
			}
			try {
				if (
					image.width * image.height > 4_000_000 ||
					image.width < 1 ||
					image.height < 1
				)
					throw new Error("Invalid preview dimensions");
				if (generation !== this.previewGeneration)
					throw new DOMException("Preview cancelled", "AbortError");
				const canvas = document.createElement("canvas");
				canvas.width = image.width;
				canvas.height = image.height;
				const context = canvas.getContext("2d");
				if (!context) throw new Error("Canvas unavailable");
				context.drawImage(image, 0, 0);
				this.rememberPreview(url, page, canvas, item.width / item.height);
				if (downloaded) void prepared.persistence?.write(blobKey, blob);
				this.measurements.set(
					key,
					Promise.resolve({
						width: item.width,
						height: item.height,
						scales: item.scales,
					}),
				);
			} finally {
				image.close();
			}
		})();
		this.preparedRequests.set(key, work);
		try {
			await work;
			return this.peekPreview(url, page);
		} finally {
			if (this.preparedRequests.get(key) === work)
				this.preparedRequests.delete(key);
		}
	}
	private index: CacheEntry<VisualDrawingIndex> | null = null;
	private indexGeneration = 0;
	private indexRequest: ResourceRequest<VisualDrawingIndex> | null = null;
	private drawings = new Map<string, CacheEntry<VisualDrawing>>();
	private drawingGenerations = new Map<string, number>();
	private drawingRequests = new Map<string, DrawingRequest>();
	private planning = new Map<string, CacheEntry<VisualPlanningIndex>>();
	private planningGenerations = new Map<string, number>();
	private planningRequests = new Map<
		string,
		ResourceRequest<VisualPlanningIndex>
	>();
	private sectionBoundaries = new Map<
		string,
		CacheEntry<SectionBoundaryMap | null>
	>();
	private sectionBoundaryRequests = new Map<
		string,
		{ controller: AbortController; promise: Promise<SectionBoundaryMap | null> }
	>();
	private pdfs = new Map<string, PdfEntry>();
	private pdfBytes = new Map<string, Uint8Array>();
	private preparedDrawings = new Set<string>();
	private previewPixels = new Map<string, number>();
	private measurements = new Map<string, Promise<DrawingPageMeasurement>>();
	private planningSaves?: PlanningSaveQueue;
	private previewGeneration = 0;
	private previewRequests = new Map<
		string,
		{
			promise: Promise<{ canvas: HTMLCanvasElement; aspect: number }>;
			cancel: () => void;
		}
	>();
	private previews = new Map<
		string,
		{ canvas: HTMLCanvasElement; aspect: number; url: string }
	>();

	constructor(
		private readonly siteId: string,
		private readonly now: () => number = Date.now,
	) {}

	endpoint(id: string) {
		return `/api/sites/${encodeURIComponent(this.siteId)}/visual/${encodeURIComponent(id)}`;
	}

	peekIndex() {
		return this.index?.value;
	}

	rememberIndex(value: VisualDrawingIndex) {
		this.indexGeneration += 1;
		this.indexRequest = null;
		this.index = { value, updatedAt: this.now() };
	}

	async loadIndex(
		loader: () => Promise<VisualDrawingIndex>,
		options: LoadOptions = {},
	) {
		if (!options.force && this.index && this.isFresh(this.index))
			return this.index.value;
		if (this.indexRequest) return this.indexRequest.promise;
		const generation = this.indexGeneration;
		const request: ResourceRequest<VisualDrawingIndex> = {
			generation,
			promise: Promise.resolve()
				.then(loader)
				.then((value) => {
					if (
						this.indexRequest !== request ||
						this.indexGeneration !== generation
					) {
						if (this.index?.updatedAt) return this.index.value;
						throw new DOMException("Index request superseded", "AbortError");
					}
					this.index = { value, updatedAt: this.now() };
					return value;
				})
				.finally(() => {
					if (this.indexRequest === request) this.indexRequest = null;
				}),
		};
		this.indexRequest = request;
		return request.promise;
	}

	invalidateIndex() {
		this.indexGeneration += 1;
		this.indexRequest = null;
		if (this.index) this.index.updatedAt = 0;
	}

	peekDrawing(id: string) {
		return this.drawings.get(id)?.value;
	}

	rememberDrawing(drawing: VisualDrawing) {
		this.bumpDrawingGeneration(drawing.id);
		this.drawingRequests.get(drawing.id)?.controller.abort();
		this.drawingRequests.delete(drawing.id);
		this.storeDrawing(drawing);
		if (this.managed && !this.seeding)
			patchProject(this.siteId, (snapshot) => ({
				...snapshot,
				revision: undefined,
				drawings: snapshot.drawings.map((item) =>
					item.drawing.id === drawing.id ? { ...item, drawing } : item,
				),
			}));
	}

	async loadDrawing(
		id: string,
		options: LoadOptions = {},
	): Promise<VisualDrawing> {
		const cached = this.drawings.get(id);
		if (!options.force && cached && this.isFresh(cached)) {
			this.touchDrawing(id, cached);
			return cached.value;
		}
		const pending = this.drawingRequests.get(id);
		if (pending) return pending.promise;
		const controller = new AbortController();
		const generation = this.drawingGeneration(id);
		const request: DrawingRequest = {
			controller,
			generation,
			promise: Promise.resolve()
				.then(async () => {
					const response = await fetch(this.endpoint(id), {
						cache: "no-store",
						signal: controller.signal,
					});
					const drawing = (await response.json()) as VisualDrawing;
					if (!response.ok) throw new Error("Drawing unavailable");
					if (controller.signal.aborted)
						throw new DOMException("Drawing request cancelled", "AbortError");
					if (
						this.drawingRequests.get(id) === request &&
						this.drawingGeneration(id) === generation
					)
						this.storeDrawing(drawing);
					return this.peekDrawing(id) ?? drawing;
				})
				.finally(() => {
					if (this.drawingRequests.get(id) === request)
						this.drawingRequests.delete(id);
				}),
		};
		this.drawingRequests.set(id, request);
		return request.promise;
	}

	refreshDrawing(id: string) {
		return this.loadDrawing(id, { force: true });
	}

	peekPlanning(id: string) {
		const value = this.planning.get(id)?.value;
		return value ? this.projectPlanning(id, value) : undefined;
	}

	peekSectionBoundaries(id: string) {
		return this.sectionBoundaries.get(id)?.value;
	}

	rememberSectionBoundaries(id: string, value: SectionBoundaryMap | null) {
		this.cancelSectionBoundaryRequest(id);
		this.sectionBoundaries.set(id, { value, updatedAt: this.now() });
	}

	async loadSectionBoundaries(id: string, { force = false }: LoadOptions = {}) {
		const pending = this.sectionBoundaryRequests.get(id);
		if (pending) return pending.promise;
		const cached = this.sectionBoundaries.get(id);
		if (
			!force &&
			cached &&
			this.now() - cached.updatedAt < VISUAL_CACHE_FRESH_MS
		)
			return cached.value;
		const controller = new AbortController();
		const promise = (async () => {
			const response = await fetch(`${this.endpoint(id)}?boundaries=1`, {
				cache: "no-store",
				signal: controller.signal,
			});
			if (!response.ok) throw new Error("Section map unavailable");
			const value = (await response.json()) as SectionBoundaryMap | null;
			if (controller.signal.aborted) {
				const latest = this.sectionBoundaries.get(id);
				if (latest) return latest.value;
				throw new DOMException("Section map request cancelled", "AbortError");
			}
			this.sectionBoundaries.set(id, { value, updatedAt: this.now() });
			return value;
		})().finally(() => {
			if (this.sectionBoundaryRequests.get(id)?.controller === controller)
				this.sectionBoundaryRequests.delete(id);
		});
		this.sectionBoundaryRequests.set(id, { controller, promise });
		return promise;
	}

	private cancelSectionBoundaryRequest(id: string) {
		this.sectionBoundaryRequests.get(id)?.controller.abort();
		this.sectionBoundaryRequests.delete(id);
	}

	getPlanningSaveQueue(
		transport: ConstructorParameters<typeof PlanningSaveQueue>[0],
	) {
		this.planningSaves ??= new PlanningSaveQueue(
			transport,
			(id, plans) => this.mergePlanningPlans(id, plans),
			this.siteId,
		);
		return this.planningSaves;
	}

	mergePlanningPlan(id: string, plan: Parameters<typeof planningItem>[0]) {
		this.mergePlanningPlans(id, [plan]);
	}

	mergePlanningProgress(
		drawingId: string,
		planId: string,
		today: string,
		entries: VisualPlanProgressEntry[],
		actualStartDate: string | null,
	) {
		const planning = this.planning.get(drawingId)?.value;
		const manual = summarizeVisualPlanProgress(entries);
		if (!planning || !planning.plans.some((plan) => plan.id === planId)) return;
		this.rememberPlanning(drawingId, {
			...planning,
			today,
			plans: planning.plans.map((plan) =>
				plan.id === planId
					? {
							...plan,
							progress: applyVisualPlanProgressUpdate(
								plan,
								{ ...plan.progress, actualStartDate },
								today,
								manual,
							),
						}
					: plan,
			),
		});
	}

	private mergePlanningPlans(
		id: string,
		saved: Parameters<typeof planningItem>[0][],
	) {
		const current = this.planning.get(id)?.value;
		if (!current) return;
		const plans = new Map(current.plans.map((plan) => [plan.id, plan]));
		for (const plan of saved) {
			const previous = plans.get(plan.id);
			if (previous && previous.version > plan.version) continue;
			plans.set(plan.id, {
				...planningItem(plan, previous, current.today),
				whatsAppSends: previous?.whatsAppSends ?? [],
			});
		}
		this.rememberPlanning(id, { ...current, plans: [...plans.values()] });
	}

	private projectPlanning(id: string, value: VisualPlanningIndex) {
		const pending = this.planningSaves
			?.getSnapshot()
			.filter((item) => item.input.drawingId === id);
		if (!pending?.length) return value;
		const plans = [...value.plans];
		const project = (plan: Parameters<typeof planningItem>[0]) => {
			const index = plans.findIndex((entry) => entry.id === plan.id);
			const projected = {
				...planningItem(plan, plans[index], value.today),
				whatsAppSends: plans[index]?.whatsAppSends ?? [],
			};
			if (index >= 0) plans[index] = projected;
			else plans.push(projected);
		};
		for (const item of pending) {
			const { plan } = item;
			project(plan);
			for (const { clientId, work, unit } of item.input.additionalWorks ?? [])
				project({
					...plan,
					id: clientId,
					work,
					unit,
					geometry: visualWorkGeometry(item.input, clientId),
				});
			if (!plan.geometry.sharedZoneId) continue;
			for (const linked of plans.filter(
				(entry) =>
					entry.id !== plan.id &&
					entry.geometry.sharedZoneId === plan.geometry.sharedZoneId,
			)) {
				project({
					...linked,
					progress: undefined,
					quantity: plan.quantity,
					geometry: { ...linked.geometry, areas: plan.geometry.areas },
				});
			}
		}
		return { ...value, plans };
	}

	rememberPlanning(id: string, value: VisualPlanningIndex) {
		this.bumpPlanningGeneration(id);
		this.planningRequests.delete(id);
		this.planning.set(id, { value, updatedAt: this.now() });
		if (this.managed && !this.seeding)
			patchProject(this.siteId, (snapshot) => ({
				...snapshot,
				revision: undefined,
				drawings: snapshot.drawings.map((item) =>
					item.drawing.id === id ? { ...item, planning: value } : item,
				),
			}));
	}

	async loadPlanning(
		id: string,
		loader: () => Promise<VisualPlanningIndex>,
		options: LoadOptions = {},
	) {
		const cached = this.planning.get(id);
		if (!options.force && cached && this.isFresh(cached))
			return this.projectPlanning(id, cached.value);
		const pending = this.planningRequests.get(id);
		if (pending) return pending.promise;
		const generation = this.planningGeneration(id);
		const request: ResourceRequest<VisualPlanningIndex> = {
			generation,
			promise: Promise.resolve()
				.then(loader)
				.then((value) => {
					if (
						this.planningRequests.get(id) !== request ||
						this.planningGeneration(id) !== generation
					) {
						const current = this.planning.get(id);
						if (current?.updatedAt)
							return this.projectPlanning(id, current.value);
						throw new DOMException("Planning request superseded", "AbortError");
					}
					this.planning.set(id, { value, updatedAt: this.now() });
					return this.projectPlanning(id, value);
				})
				.finally(() => {
					if (this.planningRequests.get(id) === request)
						this.planningRequests.delete(id);
				}),
		};
		this.planningRequests.set(id, request);
		return request.promise;
	}

	refreshPlanning(id: string, loader: () => Promise<VisualPlanningIndex>) {
		return this.loadPlanning(id, loader, { force: true });
	}

	invalidatePlanning(id?: string) {
		if (id) {
			this.bumpPlanningGeneration(id);
			this.planningRequests.delete(id);
			const cached = this.planning.get(id);
			if (cached) cached.updatedAt = 0;
			return;
		}
		for (const drawingId of new Set([
			...this.planning.keys(),
			...this.planningRequests.keys(),
		]))
			this.invalidatePlanning(drawingId);
	}

	updateDrawings(update: (drawing: VisualDrawing) => VisualDrawing) {
		for (const [id, cached] of this.drawings)
			this.drawings.set(id, {
				value: update(cached.value),
				updatedAt: this.now(),
			});
		for (const request of this.drawingRequests.values())
			request.controller.abort();
		this.drawingRequests.clear();
	}

	openPdf(url: string) {
		const entry = this.pdfEntry(url);
		entry.references += 1;
		this.trimPdfs();
		let released = false;
		return {
			promise: entry.promise,
			release: () => {
				if (released) return;
				released = true;
				entry.references -= 1;
				if (this.suspended && !entry.references && this.pdfs.get(url) === entry)
					this.destroyPdf(url, entry);
				this.trimPdfs();
			},
		};
	}

	peekPreview(url: string, page: number) {
		const key = `${url}:${page}`;
		const preview = this.previews.get(key);
		if (preview) {
			this.previews.delete(key);
			this.previews.set(key, preview);
		}
		return preview;
	}

	loadPageMeasurement(url: string, page: number, pdf: PDFDocumentProxy) {
		const key = `${url}:${page}`;
		const existing = this.measurements.get(key);
		if (existing) return existing;
		const request = readDrawingPageMeasurement(pdf, page).catch(
			(error: unknown) => {
				if (this.measurements.get(key) === request)
					this.measurements.delete(key);
				throw error;
			},
		);
		this.measurements.set(key, request);
		return request;
	}

	rememberPreview(
		url: string,
		page: number,
		source: HTMLCanvasElement,
		aspect: number,
	) {
		const canvas = document.createElement("canvas");
		canvas.width = source.width;
		canvas.height = source.height;
		const context = canvas.getContext("2d");
		if (!context) return;
		context.drawImage(source, 0, 0);
		const key = `${url}:${page}`;
		const old = this.previews.get(key);
		if (old) {
			old.canvas.width = 0;
			old.canvas.height = 0;
		}
		this.previews.delete(key);
		this.previews.set(key, { canvas, aspect, url });
		let pixels = [...this.previews.values()].reduce(
			(sum, entry) => sum + entry.canvas.width * entry.canvas.height,
			0,
		);
		for (const [previewKey, preview] of this.previews) {
			if (pixels <= 16_000_000) break;
			if (this.pdfs.get(preview.url)?.references) continue;
			pixels -= preview.canvas.width * preview.canvas.height;
			preview.canvas.width = 0;
			preview.canvas.height = 0;
			this.previews.delete(previewKey);
		}
	}

	renderPreview(
		url: string,
		page: number,
		pdf: PDFDocumentProxy,
		maxPixels = this.previewPixels.get(url) ?? 4_000_000,
	) {
		const cached = this.peekPreview(url, page);
		if (cached) return Promise.resolve(cached);
		const key = `${url}:${page}`;
		const pending = this.previewRequests.get(key);
		if (pending) return pending.promise;
		const generation = this.previewGeneration;
		let render:
			| ReturnType<Awaited<ReturnType<PDFDocumentProxy["getPage"]>>["render"]>
			| undefined;
		let cancelled = false;
		const request = {
			cancel: () => {
				cancelled = true;
				render?.cancel();
			},
			promise: Promise.resolve()
				.then(async () => {
					const pdfPage = await pdf.getPage(page);
					if (cancelled)
						throw new DOMException("Preview cancelled", "AbortError");
					const base = pdfPage.getViewport({ scale: 1 });
					const width = Math.min(
						maxPixels <= 1_000_000 ? 1200 : 1800,
						Math.sqrt((maxPixels * base.width) / base.height),
						(4096 * base.width) / base.height,
					);
					const viewport = pdfPage.getViewport({ scale: width / base.width });
					const canvas = document.createElement("canvas");
					canvas.width = viewport.width;
					canvas.height = viewport.height;
					const context = canvas.getContext("2d");
					if (!context) throw new Error("Canvas unavailable");
					render = pdfPage.render({ canvas, canvasContext: context, viewport });
					await render.promise;
					if (cancelled || generation !== this.previewGeneration)
						throw new DOMException("Preview superseded", "AbortError");
					this.rememberPreview(url, page, canvas, base.width / base.height);
					return (
						this.peekPreview(url, page) ?? {
							canvas,
							aspect: base.width / base.height,
						}
					);
				})
				.finally(() => {
					if (this.previewRequests.get(key) === request)
						this.previewRequests.delete(key);
				}),
		};
		this.previewRequests.set(key, request);
		return request.promise;
	}

	async prepareProject(
		drawings: Array<{ id: string }>,
		loadPlanning: (id: string) => Promise<VisualPlanningIndex>,
		onProgress: (
			step: string,
			status: "pending" | "done" | "error",
			counts: { completed: number; total: number },
		) => void,
		cancelled: () => boolean = () => false,
	) {
		const ids = [...new Set(drawings.map((drawing) => drawing.id))];
		this.preparedDrawings = new Set(ids);
		const steps = ["visual-drawing", "visual-planning", "visual-preview"];
		const completed = new Map(steps.map((step) => [step, 0]));
		const failed = new Set<string>();
		const track = async (step: string, work: () => Promise<unknown>) => {
			try {
				await work();
			} catch {
				failed.add(step);
			} finally {
				const count = (completed.get(step) ?? 0) + 1;
				completed.set(step, count);
				if (!cancelled())
					onProgress(
						step,
						count === ids.length
							? failed.has(step)
								? "error"
								: "done"
							: "pending",
						{ completed: count, total: ids.length },
					);
			}
		};
		for (const step of steps)
			onProgress(step, ids.length ? "pending" : "done", {
				completed: 0,
				total: ids.length,
			});
		let next = 0;
		let rendering = 0;
		const waiting: Array<() => void> = [];
		const render = async (work: () => Promise<unknown>) => {
			if (rendering >= 2)
				await new Promise<void>((resolve) => waiting.push(resolve));
			else rendering++;
			try {
				await work();
			} finally {
				const resume = waiting.shift();
				if (resume) resume();
				else rendering--;
			}
		};
		const worker = async () => {
			while (next < ids.length && !cancelled()) {
				const id = ids[next++];
				await Promise.all([
					track("visual-drawing", () => this.loadDrawing(id)),
					this.preloadSectionBoundaries(id),
					track("visual-planning", () =>
						this.loadPlanning(id, () => loadPlanning(id)),
					),
					track("visual-preview", async () => {
						const url = `${this.endpoint(id)}?pdf=1`;
						const manifest = this.preparedManifest(url);
						if (manifest) {
							try {
								await Promise.all(
									manifest.pages.map((page) =>
										this.loadPreparedPreview(url, page.page),
									),
								);
								return;
							} catch {
								if (cancelled()) return;
							}
						}
						const lease = this.openPdf(url);
						try {
							const pdf = await lease.promise;
							const pixels = Math.min(
								1_000_000,
								Math.floor(12_000_000 / (ids.length * pdf.numPages)),
							);
							this.previewPixels.set(url, pixels);
							for (let page = 1; page <= pdf.numPages; page++) {
								if (cancelled()) return;
								await render(() =>
									Promise.all([
										this.renderPreview(url, page, pdf, pixels),
										this.loadPageMeasurement(url, page, pdf),
									]),
								);
							}
						} finally {
							lease.release();
						}
					}),
				]);
			}
		};
		await Promise.all(Array.from({ length: Math.min(ids.length, 3) }, worker));
	}

	async prefetch(
		id: string,
		loadPlanning?: () => Promise<VisualPlanningIndex>,
		onProgress?: (step: string, status: "done" | "error") => void,
	) {
		const url = `${this.endpoint(id)}?pdf=1`;
		const preparePreview = async () => {
			if (this.peekPreview(url, 1)) return;
			if (this.preparedManifest(url)) {
				try {
					if (await this.loadPreparedPreview(url, 1)) return;
				} catch {}
			}
			const lease = this.openPdf(url);
			try {
				await this.renderPreview(url, 1, await lease.promise, 1_000_000);
			} finally {
				lease.release();
			}
		};
		const track = async <T>(step: string, promise: Promise<T>) => {
			try {
				const value = await promise;
				onProgress?.(step, "done");
				return value;
			} catch (error) {
				onProgress?.(step, "error");
				throw error;
			}
		};
		const results = await Promise.allSettled([
			track("visual-drawing", this.loadDrawing(id)),
			track("visual-preview", preparePreview()),
			this.preloadSectionBoundaries(id),
			...(loadPlanning
				? [track("visual-planning", this.loadPlanning(id, loadPlanning))]
				: []),
		]);
		const failure = results.find((result) => result.status === "rejected");
		if (failure) throw failure.reason;
	}

	private async preloadSectionBoundaries(id: string) {
		if (this.siteId === SMERLA_SECTION_MAP_SITE_ID)
			await this.loadSectionBoundaries(id).catch(() => {});
	}

	removeDrawing(id: string) {
		this.previewGeneration += 1;
		for (const request of this.previewRequests.values()) request.cancel();
		this.previewRequests.clear();
		this.invalidateDrawing(id);
		this.bumpPlanningGeneration(id);
		this.planning.delete(id);
		this.planningRequests.delete(id);
		this.sectionBoundaries.delete(id);
		this.cancelSectionBoundaryRequest(id);
		const url = `${this.endpoint(id)}?pdf=1`;
		this.prepared.delete(url);
		for (const key of this.preparedRequests.keys())
			if (key.startsWith(`${url}:`)) this.preparedRequests.delete(key);
		this.pdfBytes.delete(url);
		this.previewPixels.delete(url);
		this.preparedDrawings.delete(id);
		for (const key of this.measurements.keys())
			if (key.startsWith(`${url}:`)) this.measurements.delete(key);
		for (const [key, preview] of this.previews) {
			if (!key.startsWith(`${url}:`)) continue;
			preview.canvas.width = 0;
			preview.canvas.height = 0;
			this.previews.delete(key);
		}
		const entry = this.pdfs.get(url);
		if (entry) this.destroyPdf(url, entry);
	}

	invalidateDrawing(id: string) {
		this.bumpDrawingGeneration(id);
		this.drawings.delete(id);
		this.drawingRequests.get(id)?.controller.abort();
		this.drawingRequests.delete(id);
	}

	suspend() {
		this.suspended = true;
		this.tileAbort.abort();
		this.tileAbort = new AbortController();
		this.tileRequests.clear();
		this.tileBlobs.clear();
		this.previewGeneration += 1;
		for (const request of this.previewRequests.values()) request.cancel();
		this.previewRequests.clear();
		for (const preview of this.previews.values()) {
			preview.canvas.width = 0;
			preview.canvas.height = 0;
		}
		this.previews.clear();
		for (const [url, entry] of this.pdfs)
			if (!entry.references) this.destroyPdf(url, entry);
	}
	resume() {
		this.suspended = false;
	}

	clear() {
		this.planningImages.clear();
		this.recentlySentSiteContact = undefined;
		this.setWhatsAppGroups();
		this.tileAbort.abort();
		this.tileAbort = new AbortController();
		this.tileBlobs.clear();
		this.tileRequests.clear();
		this.prepared.clear();
		this.preparedRequests.clear();
		this.previewGeneration += 1;
		for (const request of this.previewRequests.values()) request.cancel();
		this.previewRequests.clear();
		for (const preview of this.previews.values()) {
			preview.canvas.width = 0;
			preview.canvas.height = 0;
		}
		this.previews.clear();
		this.pdfBytes.clear();
		this.previewPixels.clear();
		this.measurements.clear();
		this.preparedDrawings.clear();
		this.index = null;
		this.indexGeneration += 1;
		this.indexRequest = null;
		this.drawings.clear();
		for (const request of this.drawingRequests.values())
			request.controller.abort();
		this.drawingRequests.clear();
		this.planning.clear();
		this.planningRequests.clear();
		this.sectionBoundaries.clear();
		for (const { controller } of this.sectionBoundaryRequests.values())
			controller.abort();
		this.sectionBoundaryRequests.clear();
		this.drawingGenerations.clear();
		this.planningGenerations.clear();
		for (const [url, entry] of this.pdfs) this.destroyPdf(url, entry);
	}

	private isFresh<T>(entry: CacheEntry<T> | null | undefined) {
		return (
			!!entry &&
			((this.managed && entry.updatedAt > 0) ||
				this.now() - entry.updatedAt < VISUAL_CACHE_FRESH_MS)
		);
	}

	private drawingGeneration(id: string) {
		return this.drawingGenerations.get(id) ?? 0;
	}

	private bumpDrawingGeneration(id: string) {
		this.drawingGenerations.set(id, this.drawingGeneration(id) + 1);
	}

	private planningGeneration(id: string) {
		return this.planningGenerations.get(id) ?? 0;
	}

	private bumpPlanningGeneration(id: string) {
		this.planningGenerations.set(id, this.planningGeneration(id) + 1);
	}

	private storeDrawing(drawing: VisualDrawing) {
		this.drawings.delete(drawing.id);
		this.drawings.set(drawing.id, {
			value: drawing,
			updatedAt: this.now(),
		});
		for (const id of this.drawings.keys()) {
			if (this.drawings.size <= Math.max(20, this.preparedDrawings.size)) break;
			if (!this.preparedDrawings.has(id)) this.drawings.delete(id);
		}
	}

	private touchDrawing(id: string, entry: CacheEntry<VisualDrawing>) {
		this.drawings.delete(id);
		this.drawings.set(id, entry);
	}

	private pdfEntry(url: string) {
		const existing = this.pdfs.get(url);
		if (existing) {
			this.pdfs.delete(url);
			this.pdfs.set(url, existing);
			return existing;
		}
		const controller = new AbortController();
		const entry: PdfEntry = {
			controller,
			references: 0,
			promise: Promise.resolve()
				.then(async () => {
					const [bytes, pdfjs, worker] = await Promise.all([
						this.pdfBytes.get(url) ??
							fetch(url, { signal: controller.signal }).then(
								async (response) => {
									if (!response.ok) throw new Error("PDF unavailable");
									const bytes = new Uint8Array(await response.arrayBuffer());
									if (!controller.signal.aborted) this.pdfBytes.set(url, bytes);
									return bytes;
								},
							),
						import("pdfjs-dist"),
						import("./pdf-worker-url"),
					]);
					if (controller.signal.aborted)
						throw new DOMException("PDF request cancelled", "AbortError");
					pdfjs.GlobalWorkerOptions.workerSrc = worker.pdfWorkerUrl;
					entry.task = pdfjs.getDocument({ data: bytes.slice() });
					return entry.task.promise;
				})
				.catch((error: unknown) => {
					if (this.pdfs.get(url) === entry) {
						this.pdfBytes.delete(url);
						this.destroyPdf(url, entry);
					}
					throw error;
				}),
		};
		this.pdfs.set(url, entry);
		return entry;
	}

	private trimPdfs() {
		for (const [url, entry] of this.pdfs) {
			if (this.pdfs.size <= Math.max(3, this.preparedDrawings.size)) break;
			if (
				[...this.preparedDrawings].some(
					(id) => `${this.endpoint(id)}?pdf=1` === url,
				)
			)
				continue;
			if (entry.references === 0) this.destroyPdf(url, entry);
		}
	}

	private destroyPdf(url: string, entry: PdfEntry) {
		this.pdfs.delete(url);
		entry.controller.abort();
		if (entry.task) void Promise.resolve(entry.task.destroy()).catch(() => {});
	}
}
