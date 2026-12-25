"use client";

import { ChevronDown, ChevronRight, ImageOff } from "lucide-react";
import Image from "next/image";
import type React from "react";
import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Button } from "@/components/ui/button";

// --- shadcn/ui Components ---
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
	Pagination,
	PaginationContent,
	PaginationEllipsis,
	PaginationItem,
	PaginationLink,
	PaginationNext,
	PaginationPrevious,
} from "@/components/ui/pagination";
import { Skeleton } from "@/components/ui/skeleton";
import { useDiaryImagePreload } from "@/flows/default-construction/frontend/useDiaryImagePreload";
import type { ManagerRole } from "@/flows/sbstomme-construction/permissions";
import type { PhotoWeekGroup } from "@/flows/sbstomme-construction/photo-week-groups";
import {
	type SbStommeGalleryCache,
	useSbStommeProjectCache,
} from "@/flows/sbstomme-construction/SbStommeProjectCache";
import {
	normalizeOrganizationLanguage,
	type OrganizationLanguage,
} from "@/lib/dashboard-i18n";
import { deletePhotoById } from "@/lib/photos/delete-photo-client";
import {
	fetchGalleryPage,
	type GalleryPage,
	type GalleryQuery,
	GalleryRequestError,
	galleryPageKey,
	type GalleryPhoto as Photo,
} from "@/lib/photos/gallery-page";
import { photoSubmitterLabel } from "@/lib/photos/photo-submitter-label";
import { cn } from "@/lib/utils/utils";

// ----------------------------

// --- TYPES and CONSTANTS ---

const PHOTOS_PER_PAGE = 30;
const INITIAL_ZOOM = 1;
const MAX_ZOOM = 4;
const ZOOM_STEP = 0.2;
const firstPage: GalleryQuery = { groupByWeek: false, week: null, page: 1 };

function formatPhotoDate(value: Photo["Date"]) {
	if (!value) return "N/A";
	const date = value instanceof Date ? value : new Date(value);
	if (Number.isNaN(date.getTime())) return "N/A";
	return date.toLocaleDateString("lv-LV");
}

// Helper style function for modal navigation buttons (anchored to the full backdrop)
const navButtonStyle = (side: "left" | "right"): React.CSSProperties => ({
	position: "absolute",
	[side === "left" ? "left" : "right"]: "10px",
	top: "50%",
	transform: "translateY(-50%)",
	backgroundColor: "rgba(0, 0, 0, 0.5)",
	color: "white",
	border: "none",
	padding: "10px",
	cursor: "pointer",
	fontSize: "2rem",
	height: "auto",
	minWidth: "50px",
	zIndex: 1010,
	borderRadius: "4px",
});

const FULL_GALLERY_SKELETON_KEYS = Array.from(
	{ length: 12 },
	(_, index) => `full-gallery-skeleton-${index + 1}`,
);

function GalleryPagination({
	currentPage,
	goToPage,
	totalPages,
}: {
	currentPage: number;
	goToPage: (page: number) => void;
	totalPages: number;
}) {
	if (totalPages <= 1) return null;

	const pageNumbers: number[] = [];
	const maxPagesToShow = 5;
	let startPage = Math.max(1, currentPage - Math.floor(maxPagesToShow / 2));
	const endPage = Math.min(totalPages, startPage + maxPagesToShow - 1);

	if (endPage - startPage + 1 < maxPagesToShow) {
		startPage = Math.max(1, endPage - maxPagesToShow + 1);
	}

	for (let i = startPage; i <= endPage; i++) {
		pageNumbers.push(i);
	}

	return (
		<Pagination>
			<PaginationContent>
				<PaginationItem>
					<PaginationPrevious
						onClick={() => goToPage(currentPage - 1)}
						aria-disabled={currentPage === 1}
						className={
							currentPage === 1 ? "pointer-events-none opacity-50" : undefined
						}
					/>
				</PaginationItem>

				{startPage > 1 && (
					<PaginationItem>
						<PaginationLink onClick={() => goToPage(1)}>1</PaginationLink>
					</PaginationItem>
				)}
				{startPage > 2 && (
					<PaginationItem>
						<PaginationEllipsis />
					</PaginationItem>
				)}
				{pageNumbers.map((page) => (
					<PaginationItem key={page}>
						<PaginationLink
							onClick={() => goToPage(page)}
							isActive={page === currentPage}
						>
							{page}
						</PaginationLink>
					</PaginationItem>
				))}
				{endPage < totalPages - 1 && (
					<PaginationItem>
						<PaginationEllipsis />
					</PaginationItem>
				)}
				{endPage < totalPages && (
					<PaginationItem>
						<PaginationLink onClick={() => goToPage(totalPages)}>
							{totalPages}
						</PaginationLink>
					</PaginationItem>
				)}

				<PaginationItem>
					<PaginationNext
						onClick={() => goToPage(currentPage + 1)}
						aria-disabled={currentPage === totalPages}
						className={
							currentPage === totalPages
								? "pointer-events-none opacity-50"
								: undefined
						}
					/>
				</PaginationItem>
			</PaginationContent>
		</Pagination>
	);
}

function GalleryWeekGroups({
	weeks,
	activeWeek,
	language,
	onSelect,
	children,
}: {
	weeks: PhotoWeekGroup[];
	activeWeek: string | null;
	language: OrganizationLanguage;
	onSelect: (start: string) => void;
	children: React.ReactNode;
}) {
	if (!weeks.length) return <CardContent>{children}</CardContent>;
	return (
		<CardContent className="space-y-2">
			{weeks.map((week) => {
				const open = week.start === activeWeek;
				const title =
					language === "lv"
						? `${week.year}. gada ${week.week}. nedēļa`
						: `Week ${week.week}, ${week.year}`;
				const countLabel =
					language === "lv"
						? `${week.count} foto`
						: `${week.count} ${week.count === 1 ? "photo" : "photos"}`;
				return (
					<section key={week.start} className="rounded-lg border">
						<h3>
							<button
								type="button"
								aria-expanded={open}
								className="flex w-full items-center gap-2 rounded-lg px-3 py-3 text-left text-sm font-medium hover:bg-muted/50 focus-visible:outline-2 focus-visible:outline-offset-2"
								onClick={() => onSelect(week.start)}
							>
								{open ? (
									<ChevronDown className="size-4 shrink-0" aria-hidden="true" />
								) : (
									<ChevronRight
										className="size-4 shrink-0"
										aria-hidden="true"
									/>
								)}
								<span>{title}</span>
								<span className="ml-auto shrink-0 tabular-nums text-muted-foreground">
									{countLabel}
								</span>
							</button>
						</h3>
						{open && <div className="px-3 pb-3">{children}</div>}
					</section>
				);
			})}
		</CardContent>
	);
}

// --- Main Component: Exported Default Function ---
type FullPhotoGalleryProps = {
	siteId: string;
	preloadAll?: boolean;
	allowWeekGrouping?: boolean;
	active?: boolean;
	galleryCache?: SbStommeGalleryCache;
	galleryRole?: ManagerRole;
	organizationLanguage?: string | null;
	onMediaChanged?: () => void | Promise<void>;
};

export default function FullPhotoGallery(props: FullPhotoGalleryProps) {
	return (
		<SitePhotoGallery
			key={`${props.siteId}:${Boolean(props.allowWeekGrouping)}:${props.galleryRole ?? ""}`}
			{...props}
		/>
	);
}

function SitePhotoGallery({
	siteId,
	preloadAll = false,
	allowWeekGrouping = false,
	active = true,
	galleryCache,
	galleryRole,
	organizationLanguage,
	onMediaChanged,
}: FullPhotoGalleryProps) {
	const language = normalizeOrganizationLanguage(organizationLanguage);
	const projectCache = useSbStommeProjectCache();
	const cache = allowWeekGrouping
		? (galleryCache ?? projectCache.gallery)
		: undefined;
	const initialPage = cache?.pages.read(
		siteId,
		galleryRole,
		galleryPageKey(firstPage),
	);
	// --- State ---
	const [photos, setPhotos] = useState<Photo[]>(
		() => initialPage?.photos ?? [],
	);
	const [loading, setLoading] = useState(() => !initialPage);
	const [refreshing, setRefreshing] = useState(false);
	const appliedPage = useRef<{ key: string; data: GalleryPage } | null>(
		initialPage ? { key: galleryPageKey(firstPage), data: initialPage } : null,
	);
	const [deleting, setDeleting] = useState(false);
	const deletingRef = useRef(false);
	const [error, setError] = useState<string | null>(null);
	const [selectedPhotoIds, setSelectedPhotoIds] = useState<Set<string>>(
		new Set(),
	);

	// Pagination
	const [currentPage, setCurrentPage] = useState(1);
	const [totalPhotos, setTotalPhotos] = useState(
		() => initialPage?.totalCount ?? 0,
	);
	const [groupByWeek, setGroupByWeek] = useState(false);
	const [requestedWeek, setRequestedWeek] = useState<string | null>(null);
	const [activeWeek, setActiveWeek] = useState<string | null>(null);
	const [weekCollapsed, setWeekCollapsed] = useState(false);
	const [weeks, setWeeks] = useState<PhotoWeekGroup[]>(
		() => cache?.summaries.read(siteId, galleryRole) ?? [],
	);
	const lastFlatPage = useRef(1);
	const lastWeeklyView = useRef({
		week: null as string | null,
		page: 1,
		collapsed: false,
	});

	// Modal
	const [selectedPhotoIndex, setSelectedPhotoIndex] = useState<number | null>(
		null,
	);
	const viewerOpen = active && selectedPhotoIndex !== null;
	const viewerOpenRef = useRef(viewerOpen);
	viewerOpenRef.current = viewerOpen;
	const [viewerLoadingUrl, setViewerLoadingUrl] = useState<string | null>(null);
	const [viewerFailedUrl, setViewerFailedUrl] = useState<string | null>(null);
	const [viewerAttempt, setViewerAttempt] = useState(0);
	const thumbnailSources = useRef(new Map<string, string>());
	const [originalThumbnailIds, setOriginalThumbnailIds] = useState<Set<string>>(
		new Set(),
	);
	const requestRef = useRef<AbortController | null>(null);
	const viewerRef = useRef<HTMLDivElement>(null);
	const closeButtonRef = useRef<HTMLButtonElement>(null);
	const backdropPress = useRef(false);
	const [loadedThumbnailIds, setLoadedThumbnailIds] = useState<Set<string>>(
		new Set(),
	);
	const [failedThumbnailIds, setFailedThumbnailIds] = useState<Set<string>>(
		new Set(),
	);

	// Zoom and Pan
	const [zoomLevel, setZoomLevel] = useState(INITIAL_ZOOM);
	const [panX, setPanX] = useState(0);
	const [panY, setPanY] = useState(0);
	const [isPanning, setIsPanning] = useState(false);
	const [startPan, setStartPan] = useState({ x: 0, y: 0 });
	const pointers = useRef(new Map<number, { x: number; y: number }>());
	const pinchDistance = useRef<number | null>(null);

	const imageRef = useRef<HTMLImageElement>(null);
	const loadedFullSizeUrlsRef = useRef<Set<string>>(new Set());
	const preloadRequestsRef = useRef<Map<string, Promise<boolean>>>(new Map());
	const weekPhotoCount =
		weeks.find((week) => week.start === activeWeek)?.count ?? 0;
	const totalPages = Math.ceil(
		(groupByWeek ? weekPhotoCount : totalPhotos) / PHOTOS_PER_PAGE,
	);
	const visiblePage = groupByWeek
		? Math.min(currentPage, Math.max(1, totalPages))
		: currentPage;
	const displayedWeek = weekCollapsed
		? null
		: loading && requestedWeek
			? requestedWeek
			: activeWeek;
	const pageVisible = !groupByWeek || displayedWeek !== null;
	const preloadPage = preloadAll && !allowWeekGrouping;
	const { images: preloadedImages, loading: imagesLoading } =
		useDiaryImagePreload(
			photos.map((photo) => photo.fileUrl),
			siteId,
			active && preloadPage && !loading,
		);

	const preloadFullSizePhoto = useCallback(
		(url: string) => {
			if (!url) return Promise.resolve(false);
			if (preloadedImages.has(url) || loadedFullSizeUrlsRef.current.has(url))
				return Promise.resolve(true);

			const existingRequest = preloadRequestsRef.current.get(url);
			if (existingRequest) return existingRequest;

			const request = new Promise<boolean>((resolve) => {
				const image = new window.Image();
				const finish = (loaded: boolean) => {
					if (loaded) loadedFullSizeUrlsRef.current.add(url);
					preloadRequestsRef.current.delete(url);
					resolve(loaded);
				};

				image.onload = () => {
					if (typeof image.decode !== "function") {
						finish(true);
						return;
					}

					void image
						.decode()
						.catch(() => undefined)
						.then(() => finish(true));
				};
				image.onerror = () => finish(false);
				image.src = url;
			});

			preloadRequestsRef.current.set(url, request);
			return request;
		},
		[preloadedImages],
	);

	const showPhotoAt = useCallback(
		(index: number) => {
			const photo = photos[index];
			if (!photo) return;
			const alreadyLoaded =
				preloadedImages.has(photo.fileUrl) ||
				loadedFullSizeUrlsRef.current.has(photo.fileUrl);

			setViewerLoadingUrl(alreadyLoaded ? null : photo.fileUrl);
			setViewerFailedUrl(null);
			setSelectedPhotoIndex(index);
		},
		[photos, preloadedImages],
	);

	const closeViewer = useCallback(() => {
		setViewerLoadingUrl(null);
		setViewerFailedUrl(null);
		setSelectedPhotoIndex(null);
	}, []);

	const applyPage = useCallback(
		(data: GalleryPage, key: string, grouped: boolean) => {
			const previous = appliedPage.current;
			const unchanged =
				previous?.data.photos.length === data.photos.length &&
				previous.data.photos.every(
					(photo, index) =>
						photo.id === data.photos[index].id &&
						photo.fileUrl === data.photos[index].fileUrl,
				);
			if (previous?.key !== key || !unchanged) {
				closeViewer();
				setSelectedPhotoIds(new Set());
				const previousUrls = new Map(
					previous?.data.photos.map((photo) => [photo.id, photo.fileUrl]),
				);
				const retainedIds = new Set(
					data.photos
						.filter((photo) => previousUrls.get(photo.id) === photo.fileUrl)
						.map((photo) => photo.id),
				);
				const keepIds = (current: Set<string>) =>
					new Set([...current].filter((id) => retainedIds.has(id)));
				setLoadedThumbnailIds(keepIds);
				setOriginalThumbnailIds(keepIds);
				setFailedThumbnailIds(new Set());
				const retainedUrls = new Set(data.photos.map((photo) => photo.fileUrl));
				for (const url of thumbnailSources.current.keys())
					if (!retainedUrls.has(url)) thumbnailSources.current.delete(url);
				for (const url of loadedFullSizeUrlsRef.current)
					if (!retainedUrls.has(url)) loadedFullSizeUrlsRef.current.delete(url);
			}
			appliedPage.current = { key, data };
			setPhotos(data.photos);
			setTotalPhotos(data.totalCount);
			if (grouped) {
				const summary =
					cache?.summaries.read(siteId, galleryRole) ?? data.weeks ?? [];
				setWeeks(summary);
				setTotalPhotos(summary.reduce((sum, week) => sum + week.count, 0));
				setActiveWeek(data.activeWeek ?? null);
			}
			setLoading(false);
			setError(null);
		},
		[cache, closeViewer, galleryRole, siteId],
	);

	const fetchPhotos = useCallback(
		async (force = false) => {
			if (!siteId || !active) return;
			requestRef.current?.abort();
			const controller = new AbortController();
			requestRef.current = controller;
			const query = { groupByWeek, week: requestedWeek, page: currentPage };
			const key = galleryPageKey(query);
			const cached = cache?.pages.read(siteId, galleryRole, key);
			const summaryFresh =
				!groupByWeek || !!cache?.summaries.readFresh(siteId, galleryRole);
			const forceRead = force || Boolean(cache && !summaryFresh);
			if (cached && !force) applyPage(cached, key, groupByWeek);
			else if (!cached) setLoading(true);
			setError(null);
			setRefreshing(
				forceRead || !cache?.pages.readFresh(siteId, galleryRole, key),
			);

			try {
				let received: Awaited<ReturnType<typeof fetchGalleryPage>> | undefined;
				const load = async () => {
					const knownWeeks = forceRead
						? undefined
						: cache?.summaries.readFresh(siteId, galleryRole);
					received = await fetchGalleryPage(
						siteId,
						query,
						cache ? new AbortController().signal : controller.signal,
						knownWeeks,
					);
					return received.data;
				};
				const result = cache
					? await cache.pages.load(siteId, galleryRole, load, forceRead, key)
					: await load();
				if (
					result &&
					cache &&
					cache.pages.read(siteId, galleryRole, key) !== result
				)
					return;
				if (result && cache) {
					if (received?.data.weeks) {
						const summary = received.data.weeks;
						if (received.summaryBase)
							cache.summaries.patch(siteId, galleryRole, (current) =>
								current === received?.summaryBase ? summary : current,
							);
						else cache.summaries.store(siteId, galleryRole, summary);
					}
					if (received && groupByWeek && result.activeWeek) {
						const canonicalKey = galleryPageKey({
							groupByWeek: true,
							week: result.activeWeek,
							page: result.page ?? currentPage,
						});
						if (canonicalKey !== key)
							cache.pages.store(
								siteId,
								galleryRole,
								result,
								canonicalKey,
								true,
							);
					}
				}
				if (!controller.signal.aborted && result)
					applyPage(result, key, groupByWeek);
			} catch (err) {
				if (
					err instanceof GalleryRequestError &&
					[401, 403, 404].includes(err.status)
				) {
					cache?.invalidate(siteId, false);
					if (controller.signal.aborted) return;
					appliedPage.current = null;
					setPhotos([]);
					setWeeks([]);
					setTotalPhotos(0);
					closeViewer();
				}
				if (controller.signal.aborted) return;
				setError("Error loading photos. Please try again.");
				console.error(err);
			} finally {
				if (!controller.signal.aborted) {
					setLoading(false);
					setRefreshing(false);
				}
			}
		},
		[
			active,
			applyPage,
			cache,
			closeViewer,
			currentPage,
			galleryRole,
			groupByWeek,
			requestedWeek,
			siteId,
		],
	);

	// --- Effects ---

	// 1. Lock Body Scroll / Reset Zoom on Modal Change
	useEffect(() => {
		if (!viewerOpen) return;
		const previousOverflow = document.body.style.overflow;
		const previousFocus = document.activeElement;
		document.body.style.overflow = "hidden";
		closeButtonRef.current?.focus();
		return () => {
			document.body.style.overflow = previousOverflow;
			if (previousFocus instanceof HTMLElement && previousFocus.isConnected)
				previousFocus.focus();
		};
	}, [viewerOpen]);

	useEffect(() => {
		if (selectedPhotoIndex !== null) {
			// Reset zoom/pan when modal opens
			setZoomLevel(INITIAL_ZOOM);
			setPanX(0);
			setPanY(0);
			setIsPanning(false);
			pointers.current.clear();
			pinchDistance.current = null;
		}
	}, [selectedPhotoIndex]);

	// 2. Data Fetching Logic (Triggers on siteId OR currentPage change)
	useEffect(() => {
		if (!active) {
			closeViewer();
			return;
		}
		void fetchPhotos();
		const unsubscribe = cache?.pages.subscribe((changedSiteId) => {
			if (changedSiteId === siteId && !deletingRef.current)
				void fetchPhotos(true);
		});
		const check = () => {
			if (document.visibilityState !== "hidden" && !viewerOpenRef.current)
				void fetchPhotos();
		};
		if (cache) {
			window.addEventListener("focus", check);
			document.addEventListener("visibilitychange", check);
		}
		return () => {
			requestRef.current?.abort();
			unsubscribe?.();
			window.removeEventListener("focus", check);
			document.removeEventListener("visibilitychange", check);
		};
	}, [active, cache, closeViewer, fetchPhotos, siteId]);

	useEffect(() => {
		if (
			allowWeekGrouping ||
			!active ||
			selectedPhotoIndex === null ||
			photos.length < 2 ||
			viewerLoadingUrl ||
			viewerFailedUrl
		)
			return;

		const neighborIndexes = new Set([
			(selectedPhotoIndex - 1 + photos.length) % photos.length,
			(selectedPhotoIndex + 1) % photos.length,
		]);
		neighborIndexes.forEach((index) => {
			void preloadFullSizePhoto(photos[index]?.fileUrl ?? "");
		});
	}, [
		active,
		allowWeekGrouping,
		photos,
		preloadFullSizePhoto,
		selectedPhotoIndex,
		viewerLoadingUrl,
		viewerFailedUrl,
	]);

	useEffect(() => {
		return () => {
			preloadRequestsRef.current.clear();
		};
	}, []);

	// 3. Navigation Handlers for Expanded View
	const navigate = useCallback(
		(direction: "prev" | "next") => {
			if (selectedPhotoIndex === null) return;

			// Reset zoom/pan before changing photo
			setZoomLevel(INITIAL_ZOOM);
			setPanX(0);
			setPanY(0);
			setViewerFailedUrl(null);

			setSelectedPhotoIndex((currentIndex) => {
				if (currentIndex === null || photos.length === 0) return currentIndex;
				const nextIndex =
					direction === "next"
						? (currentIndex + 1) % photos.length
						: (currentIndex - 1 + photos.length) % photos.length;
				const nextPhoto = photos[nextIndex];
				setViewerLoadingUrl(
					nextPhoto &&
						!preloadedImages.has(nextPhoto.fileUrl) &&
						!loadedFullSizeUrlsRef.current.has(nextPhoto.fileUrl)
						? nextPhoto.fileUrl
						: null,
				);
				return nextIndex;
			});
		},
		[photos, preloadedImages, selectedPhotoIndex],
	);

	const prepareQuery = useCallback(
		(query: GalleryQuery) => {
			requestRef.current?.abort();
			closeViewer();
			setSelectedPhotoIds(new Set());
			setError(null);
			setRefreshing(false);
			const key = galleryPageKey(query);
			const cached = cache?.pages.read(siteId, galleryRole, key);
			if (cached) applyPage(cached, key, query.groupByWeek);
			else setLoading(true);
		},
		[applyPage, cache, closeViewer, galleryRole, siteId],
	);

	const goToPage = useCallback(
		(page: number) => {
			const safeTotalPages = Math.max(1, totalPages);
			const next = Math.max(1, Math.min(safeTotalPages, page));
			if (next === visiblePage) return;
			const week = groupByWeek ? (activeWeek ?? requestedWeek) : null;
			prepareQuery({ groupByWeek, week, page: next });
			setRequestedWeek(week);
			setCurrentPage(next);
		},
		[
			activeWeek,
			groupByWeek,
			prepareQuery,
			requestedWeek,
			totalPages,
			visiblePage,
		],
	);

	function toggleWeekGrouping() {
		if (groupByWeek) {
			lastWeeklyView.current = {
				week: activeWeek ?? requestedWeek,
				page: visiblePage,
				collapsed: weekCollapsed,
			};
			prepareQuery({
				groupByWeek: false,
				week: null,
				page: lastFlatPage.current,
			});
			setGroupByWeek(false);
			setRequestedWeek(null);
			setCurrentPage(lastFlatPage.current);
			setWeekCollapsed(false);
			return;
		}
		lastFlatPage.current = visiblePage;
		const remembered = lastWeeklyView.current;
		const rememberedAvailable =
			remembered.week &&
			(!weeks.length || weeks.some((week) => week.start === remembered.week));
		const week = rememberedAvailable
			? remembered.week
			: (weeks[0]?.start ?? null);
		const page = rememberedAvailable ? remembered.page : 1;
		setActiveWeek(null);
		prepareQuery({ groupByWeek: true, week, page });
		setGroupByWeek(true);
		setRequestedWeek(week);
		setCurrentPage(page);
		setWeekCollapsed(Boolean(rememberedAvailable && remembered.collapsed));
	}

	function selectWeek(start: string) {
		if (displayedWeek === start) {
			setWeekCollapsed(true);
			setSelectedPhotoIds(new Set());
			return;
		}
		setWeekCollapsed(false);
		if (
			(!loading && activeWeek === start) ||
			(loading && requestedWeek === start)
		)
			return;
		prepareQuery({ groupByWeek: true, week: start, page: 1 });
		setRequestedWeek(start);
		setCurrentPage(1);
	}

	// 4. Keyboard Navigation
	useEffect(() => {
		if (!active) return;
		const handleKeyDown = (event: KeyboardEvent) => {
			if (selectedPhotoIndex !== null) {
				if (event.key === "ArrowRight") {
					navigate("next");
				} else if (event.key === "ArrowLeft") {
					navigate("prev");
				} else if (event.key === "Escape") {
					closeViewer();
				}
			}
		};
		window.addEventListener("keydown", handleKeyDown);
		return () => window.removeEventListener("keydown", handleKeyDown);
	}, [active, closeViewer, selectedPhotoIndex, navigate]);

	// 5. Zoom and Pan Handlers

	const handleZoom = useCallback(
		(event: WheelEvent) => {
			event.preventDefault();
			let newZoomLevel = zoomLevel;
			if (event.deltaY < 0) {
				newZoomLevel = Math.min(MAX_ZOOM, zoomLevel + ZOOM_STEP);
			} else {
				newZoomLevel = Math.max(INITIAL_ZOOM, zoomLevel - ZOOM_STEP);
			}

			setZoomLevel(newZoomLevel);

			if (newZoomLevel === INITIAL_ZOOM) {
				setPanX(0);
				setPanY(0);
			}
		},
		[zoomLevel],
	);

	useEffect(() => {
		const element = viewerRef.current;
		if (!element || !viewerOpen) return;
		element.addEventListener("wheel", handleZoom, { passive: false });
		return () => element.removeEventListener("wheel", handleZoom);
	}, [handleZoom, viewerOpen]);

	const startPanHandler = useCallback(
		(event: React.PointerEvent) => {
			if (zoomLevel > INITIAL_ZOOM) {
				setIsPanning(true);
				setStartPan({
					x: event.clientX - panX,
					y: event.clientY - panY,
				});
				event.preventDefault();
			}
		},
		[zoomLevel, panX, panY],
	);

	const stopPanHandler = useCallback(() => {
		setIsPanning(false);
	}, []);

	const movePanHandler = useCallback(
		(event: React.PointerEvent) => {
			if (!isPanning || zoomLevel === INITIAL_ZOOM) return;

			let newPanX = event.clientX - startPan.x;
			let newPanY = event.clientY - startPan.y;

			if (imageRef.current) {
				const image = imageRef.current;
				const width = image.offsetWidth;
				const height = image.offsetHeight;

				const boundaryX = (width * zoomLevel - width) / 2;
				const boundaryY = (height * zoomLevel - height) / 2;

				newPanX = Math.max(-boundaryX, Math.min(boundaryX, newPanX));
				newPanY = Math.max(-boundaryY, Math.min(boundaryY, newPanY));
			}

			setPanX(newPanX);
			setPanY(newPanY);
		},
		[isPanning, startPan, zoomLevel],
	);

	const togglePhotoSelection = useCallback((photoId: string) => {
		setSelectedPhotoIds((current) => {
			const next = new Set(current);
			if (next.has(photoId)) {
				next.delete(photoId);
			} else {
				next.add(photoId);
			}
			return next;
		});
	}, []);

	const deletePhotos = useCallback(
		async (photoIds: string[]) => {
			const ids = Array.from(new Set(photoIds)).filter(Boolean);
			if (!ids.length || deletingRef.current) return;

			const confirmed = window.confirm(
				ids.length > 1
					? `Delete ${ids.length} selected photos?`
					: "Delete this photo?",
			);
			if (!confirmed) return;

			try {
				deletingRef.current = true;
				setDeleting(true);
				const results = await Promise.allSettled(
					ids.map((id) => deletePhotoById(id, siteId)),
				);
				cache?.invalidate(siteId, false);
				await onMediaChanged?.();
				if (results.some((result) => result.status === "rejected")) {
					await fetchPhotos(true);
					throw new Error("Some photos could not be deleted");
				}

				setPhotos((current) => {
					const deleteSet = new Set(ids);
					const next = current.filter((photo) => !deleteSet.has(photo.id));
					setSelectedPhotoIndex((index) => {
						if (index == null) return null;
						if (!next.length) return null;
						return Math.min(index, next.length - 1);
					});
					return next;
				});
				setSelectedPhotoIds((current) => {
					const next = new Set(current);
					ids.forEach((id) => {
						next.delete(id);
					});
					return next;
				});
				setTotalPhotos((current) => Math.max(0, current - ids.length));

				const remainingOnPage = photos.filter(
					(photo) => !ids.includes(photo.id),
				).length;
				if (groupByWeek) {
					await fetchPhotos(true);
				} else if (remainingOnPage === 0 && currentPage > 1) {
					prepareQuery({
						groupByWeek: false,
						week: null,
						page: currentPage - 1,
					});
					setCurrentPage((page) => Math.max(1, page - 1));
				} else {
					await fetchPhotos(true);
				}
			} catch (err) {
				console.error("Failed to delete photos", err);
				setError("Could not delete photos. Please try again.");
			} finally {
				deletingRef.current = false;
				setDeleting(false);
			}
		},
		[
			cache,
			currentPage,
			fetchPhotos,
			groupByWeek,
			photos,
			prepareQuery,
			onMediaChanged,
			siteId,
		],
	);

	const selectAllCurrentPage = useCallback(() => {
		setSelectedPhotoIds(new Set(photos.map((photo) => photo.id)));
	}, [photos]);

	const clearSelection = useCallback(() => {
		setSelectedPhotoIds(new Set());
	}, []);

	// --- Render Status ---
	const retainedPage =
		cache &&
		appliedPage.current?.key ===
			galleryPageKey({ groupByWeek, week: requestedWeek, page: currentPage });
	if (error && !retainedPage)
		return (
			<div role="alert" className="space-y-2 p-4">
				<p className="text-red-500">{error}</p>
				<div className="flex flex-wrap gap-2">
					<Button onClick={() => void fetchPhotos(true)}>Retry</Button>
					{groupByWeek && (
						<Button variant="outline" onClick={toggleWeekGrouping}>
							{language === "lv" ? "Rādīt visus foto" : "Show all photos"}
						</Button>
					)}
				</div>
			</div>
		);

	const currentPhoto =
		selectedPhotoIndex !== null ? (photos[selectedPhotoIndex] ?? null) : null;
	const currentSubmitter = photoSubmitterLabel(
		currentPhoto?.submittedBy,
		language,
	);
	const currentPhotoIsLoading =
		currentPhoto !== null && viewerLoadingUrl === currentPhoto.fileUrl;
	const viewerIsTransitioning = currentPhotoIsLoading;
	const selectedPhotoNumber =
		selectedPhotoIndex === null ? 0 : selectedPhotoIndex + 1;

	// --- Main Render ---
	return (
		<>
			<Card className="w-full">
				<CardHeader>
					<div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
						<CardTitle>
							Project Photo Gallery ({totalPhotos} Total Photos)
						</CardTitle>
						{allowWeekGrouping || photos.length > 0 ? (
							<div className="flex flex-wrap gap-2">
								{allowWeekGrouping && (
									<Button
										type="button"
										variant={groupByWeek ? "secondary" : "outline"}
										size="sm"
										aria-pressed={groupByWeek}
										disabled={deleting}
										title={
											language === "lv"
												? "Pēc foto pievienošanas datuma"
												: "By photo addition date"
										}
										onClick={toggleWeekGrouping}
									>
										{language === "lv" ? "Grupēt pa nedēļām" : "Group by week"}
									</Button>
								)}
								{photos.length > 0 && pageVisible && !loading && (
									<Button
										type="button"
										variant="outline"
										size="sm"
										disabled={deleting}
										onClick={selectAllCurrentPage}
									>
										Select page
									</Button>
								)}
								{selectedPhotoIds.size > 0 && pageVisible && !loading ? (
									<>
										<Button
											type="button"
											variant="outline"
											size="sm"
											disabled={deleting}
											onClick={clearSelection}
										>
											Clear
										</Button>
										<Button
											type="button"
											variant="destructive"
											size="sm"
											disabled={deleting}
											onClick={() => deletePhotos(Array.from(selectedPhotoIds))}
										>
											Delete selected ({selectedPhotoIds.size})
										</Button>
									</>
								) : null}
							</div>
						) : null}
					</div>
					{refreshing && !loading && (
						<output className="text-xs text-muted-foreground">
							{language === "lv" ? "Atjauno foto…" : "Refreshing photos…"}
						</output>
					)}
					{error && retainedPage && (
						<div
							role="alert"
							className="flex flex-wrap items-center gap-2 text-sm text-destructive"
						>
							<span>{error}</span>
							<Button
								variant="outline"
								size="sm"
								onClick={() => void fetchPhotos(true)}
							>
								Retry
							</Button>
						</div>
					)}
				</CardHeader>
				<GalleryWeekGroups
					weeks={groupByWeek ? weeks : []}
					activeWeek={displayedWeek}
					language={language}
					onSelect={selectWeek}
				>
					{loading || imagesLoading ? (
						<div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
							{FULL_GALLERY_SKELETON_KEYS.map((skeletonKey) => (
								<Skeleton
									key={skeletonKey}
									className="aspect-[4/3] rounded-md"
									data-testid="full-gallery-skeleton"
								/>
							))}
						</div>
					) : photos.length === 0 ? (
						<div className="flex justify-center items-center h-40">
							<p>No photos found for this site.</p>
						</div>
					) : (
						<>
							{/* Pagination Controls (Above Grid) */}
							<div className="mb-4 flex justify-center">
								<GalleryPagination
									currentPage={visiblePage}
									goToPage={goToPage}
									totalPages={totalPages}
								/>
							</div>

							{/* Gallery Grid */}
							<div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
								{photos.map((photo, index) => {
									const selected = selectedPhotoIds.has(photo.id);
									const thumbnailLoaded =
										preloadedImages.has(photo.fileUrl) ||
										loadedThumbnailIds.has(photo.id);
									const thumbnailFailed =
										failedThumbnailIds.has(photo.id) || !photo.fileUrl;
									const submitter = photoSubmitterLabel(
										photo.submittedBy,
										language,
									);
									return (
										<div
											key={photo.id}
											className={cn(
												"relative aspect-[4/3] cursor-pointer overflow-hidden rounded-md transition-all hover:opacity-75",
												selected && "ring-2 ring-green-600",
											)}
										>
											<button
												type="button"
												className="relative block h-full w-full"
												aria-label={photo.Comment || `Site Photo ${index + 1}`}
												onClick={() => showPhotoAt(index)}
											>
												{!thumbnailLoaded && !thumbnailFailed ? (
													<Skeleton
														className="absolute inset-0 rounded-none"
														data-testid="full-gallery-thumbnail-skeleton"
													/>
												) : null}
												{thumbnailFailed ? (
													<div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-muted/40 px-2 text-center text-xs text-muted-foreground">
														<ImageOff className="h-5 w-5" aria-hidden="true" />
														<span>Photo unavailable</span>
													</div>
												) : null}
												{photo.fileUrl ? (
													<Image
														src={photo.fileUrl}
														alt={photo.Comment || `Site Photo ${index + 1}`}
														fill
														sizes="(min-width: 1024px) 16vw, (min-width: 640px) 33vw, 50vw"
														unoptimized={
															preloadPage || originalThumbnailIds.has(photo.id)
														}
														loading={preloadPage ? "eager" : "lazy"}
														className={cn(
															"object-cover",
															!thumbnailLoaded && "opacity-0",
														)}
														title={photo.Comment || `Click to expand`}
														onLoad={(event) => {
															thumbnailSources.current.set(
																photo.fileUrl,
																event.currentTarget.currentSrc ||
																	event.currentTarget.src,
															);
															setLoadedThumbnailIds((current) => {
																const next = new Set(current);
																next.add(photo.id);
																return next;
															});
														}}
														onError={() => {
															if (
																!preloadPage &&
																!originalThumbnailIds.has(photo.id)
															) {
																setOriginalThumbnailIds(
																	(current) => new Set([...current, photo.id]),
																);
																return;
															}
															setFailedThumbnailIds((current) => {
																const next = new Set(current);
																next.add(photo.id);
																return next;
															});
														}}
													/>
												) : null}
											</button>
											{submitter ? (
												<p className="pointer-events-none absolute inset-x-0 bottom-0 break-words bg-black/70 px-2 py-1 text-xs font-medium text-white">
													{submitter}
												</p>
											) : null}
											<button
												type="button"
												onClick={(event) => {
													event.stopPropagation();
													togglePhotoSelection(photo.id);
												}}
												className="absolute left-2 top-2 z-10 rounded bg-black/65 px-2 py-1 text-xs font-medium text-white"
											>
												{selected ? "Selected" : "Select"}
											</button>
										</div>
									);
								})}
							</div>

							{/* Pagination Controls (Below Grid) */}
							<div className="mt-4 flex justify-center">
								<GalleryPagination
									currentPage={visiblePage}
									goToPage={goToPage}
									totalPages={totalPages}
								/>
							</div>
						</>
					)}
				</GalleryWeekGroups>
			</Card>

			{/* Expanded View Modal with Zoom/Pan */}
			{active &&
				currentPhoto &&
				createPortal(
					<div
						ref={viewerRef}
						className="photo-modal-backdrop"
						role="dialog"
						aria-modal="true"
						aria-label="Photo viewer"
						onPointerDown={(event) => {
							backdropPress.current = event.target === event.currentTarget;
							if ((event.target as HTMLElement).closest("button")) return;
							if (event.pointerType === "mouse" && event.button !== 0) return;
							event.currentTarget.setPointerCapture?.(event.pointerId);
							pointers.current.set(event.pointerId, {
								x: event.clientX,
								y: event.clientY,
							});
							startPanHandler(event);
						}}
						onPointerMove={(event) => {
							if (!pointers.current.has(event.pointerId)) return;
							pointers.current.set(event.pointerId, {
								x: event.clientX,
								y: event.clientY,
							});
							if (pointers.current.size === 2) {
								const [first, second] = Array.from(pointers.current.values());
								const distance = Math.hypot(
									first.x - second.x,
									first.y - second.y,
								);
								if (pinchDistance.current) {
									const ratio = distance / pinchDistance.current;
									setZoomLevel((value) =>
										Math.max(INITIAL_ZOOM, Math.min(MAX_ZOOM, value * ratio)),
									);
								}
								pinchDistance.current = distance;
								stopPanHandler();
							} else movePanHandler(event);
						}}
						onPointerUp={(event) => {
							pointers.current.delete(event.pointerId);
							pinchDistance.current = null;
							stopPanHandler();
						}}
						onPointerCancel={() => {
							pointers.current.clear();
							pinchDistance.current = null;
							stopPanHandler();
						}}
						onDragStart={(event) => event.preventDefault()}
						onClick={(event) => {
							if (event.target === event.currentTarget && backdropPress.current)
								closeViewer();
						}}
						onKeyDown={(event) => {
							if (event.key !== "Tab") return;
							const buttons =
								event.currentTarget.querySelectorAll<HTMLButtonElement>(
									"button:not(:disabled)",
								);
							const first = buttons[0];
							const last = buttons[buttons.length - 1];
							if (event.shiftKey && document.activeElement === first) {
								event.preventDefault();
								last?.focus();
							} else if (!event.shiftKey && document.activeElement === last) {
								event.preventDefault();
								first?.focus();
							}
						}}
						style={{
							position: "fixed",
							top: 0,
							left: 0,
							width: "100vw",
							height: "100vh",
							backgroundColor: "rgba(0, 0, 0, 0.9)",
							zIndex: 1000,
							display: "flex",
							justifyContent: "center",
							alignItems: "center",
							flexDirection: "column",
							touchAction: "none",
						}}
					>
						<section
							className="photo-modal-content"
							aria-label="Expanded photo"
							style={{
								maxWidth: "90%",
								maxHeight: "90%",
								width: "90vw",
								height: "80vh",
								position: "relative",
								display: "flex",
								alignItems: "center",
								justifyContent: "center",
								cursor:
									zoomLevel > INITIAL_ZOOM
										? isPanning
											? "grabbing"
											: "grab"
										: "default",
								overflow: "hidden",
							}}
						>
							{currentPhotoIsLoading &&
							thumbnailSources.current.has(currentPhoto.fileUrl) ? (
								<Image
									src={
										thumbnailSources.current.get(currentPhoto.fileUrl) ??
										currentPhoto.fileUrl
									}
									alt=""
									aria-hidden="true"
									fill
									unoptimized
									className="object-contain"
								/>
							) : null}
							{viewerIsTransitioning ? (
								<output
									className="pointer-events-none absolute inset-0 z-10 flex flex-col items-center justify-center gap-3 bg-black/20 text-white"
									aria-live="polite"
								>
									<div className="h-10 w-10 animate-spin rounded-full border-4 border-white/30 border-t-white" />
									<span className="text-sm">Ielādē foto...</span>
								</output>
							) : null}
							{viewerFailedUrl === currentPhoto.fileUrl ? (
								<div
									role="alert"
									className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-3 bg-black/70 text-white"
								>
									<p>Could not load photo. Please try again.</p>
									<Button
										onClick={() => {
											setViewerFailedUrl(null);
											setViewerLoadingUrl(currentPhoto.fileUrl);
											setViewerAttempt((value) => value + 1);
										}}
									>
										Retry
									</Button>
								</div>
							) : null}
							<Image
								key={`${currentPhoto.id}:${viewerAttempt}`}
								ref={imageRef}
								src={currentPhoto.fileUrl}
								alt={currentPhoto.Comment || "Expanded Site Photo"}
								fill
								sizes="90vw"
								unoptimized
								loading="eager"
								onLoad={() => {
									loadedFullSizeUrlsRef.current.add(currentPhoto.fileUrl);
									setViewerLoadingUrl((current) =>
										current === currentPhoto.fileUrl ? null : current,
									);
								}}
								onError={() => {
									loadedFullSizeUrlsRef.current.delete(currentPhoto.fileUrl);
									setViewerFailedUrl(currentPhoto.fileUrl);
									setViewerLoadingUrl((current) =>
										current === currentPhoto.fileUrl ? null : current,
									);
								}}
								style={{
									objectFit: "contain",
									opacity: currentPhotoIsLoading ? 0 : 1,
									transform: `scale(${zoomLevel}) translate(${panX / zoomLevel}px, ${panY / zoomLevel}px)`,
									transition: isPanning
										? "none"
										: "transform 0.1s ease, opacity 0.15s ease",
									userSelect: "none",
									transformOrigin: "center center",
								}}
							/>

							{/* Modal Close Button */}
							<Button
								ref={closeButtonRef}
								onClick={closeViewer}
								variant="secondary"
								aria-label="Close photo viewer"
								className="absolute top-4 right-4 z-20 rounded-full h-8 w-8 text-xl p-0 bg-black/50 text-white hover:bg-black/70"
							>
								&times;
							</Button>
							<Button
								onClick={() => deletePhotos([currentPhoto.id])}
								disabled={deleting}
								variant="destructive"
								className="absolute top-4 right-16 z-20 h-8"
							>
								Delete
							</Button>

							{/* Reset Zoom Button */}
							<div className="absolute bottom-4 right-4 z-20 flex items-center gap-2">
								<Button
									aria-label="Zoom out"
									disabled={zoomLevel <= INITIAL_ZOOM}
									onClick={() => {
										setZoomLevel((value) =>
											Math.max(INITIAL_ZOOM, value - 0.5),
										);
										setPanX(0);
										setPanY(0);
									}}
								>
									−
								</Button>
								<output className="text-white">
									{Math.round(zoomLevel * 100)}%
								</output>
								<Button
									aria-label="Zoom in"
									disabled={zoomLevel >= MAX_ZOOM}
									onClick={() =>
										setZoomLevel((value) => Math.min(MAX_ZOOM, value + 0.5))
									}
								>
									+
								</Button>
							</div>
							{zoomLevel > INITIAL_ZOOM && (
								<Button
									onClick={() => {
										setZoomLevel(INITIAL_ZOOM);
										setPanX(0);
										setPanY(0);
									}}
									variant="secondary"
									className="absolute bottom-4 left-4 z-20 bg-black/50 text-white hover:bg-black/70"
								>
									Zoom Out (1x)
								</Button>
							)}
						</section>

						{/* Navigation Buttons (Anchored to Backdrop for fixed position) */}
						{photos.length > 1 && (
							<>
								<button
									type="button"
									onClick={() => navigate("prev")}
									aria-label="Previous photo"
									style={navButtonStyle("left")}
								>
									&lt;
								</button>
								<button
									type="button"
									onClick={() => navigate("next")}
									aria-label="Next photo"
									style={navButtonStyle("right")}
								>
									&gt;
								</button>
							</>
						)}

						{/* Photo Info Display */}
						<div
							className="mt-4 p-2 bg-black/50 rounded-lg"
							style={{ color: "white", textAlign: "center" }}
						>
							<p className="font-semibold">{currentPhoto.Comment}</p>
							{currentSubmitter ? (
								<p className="text-sm font-medium">{currentSubmitter}</p>
							) : null}
							<p className="text-sm">
								Taken: {formatPhotoDate(currentPhoto.Date)} at{" "}
								{currentPhoto.Location || "N/A"}
							</p>
							<p className="text-xs mt-1">
								Photo {selectedPhotoNumber} of {photos.length} (Page{" "}
								{visiblePage} of {totalPages})
							</p>
						</div>
					</div>,
					document.body,
				)}
		</>
	);
}
