import type { PhotoWeekGroup } from "@/flows/sbstomme-construction/photo-week-groups";

export type GalleryPhoto = {
  id: string;
  fileUrl: string;
  Date: Date | string | null;
  Comment: string | null;
  Location: string | null;
  submittedBy?: string | null;
};

export type GalleryPage = {
  photos: GalleryPhoto[];
  totalCount: number;
  weeks?: PhotoWeekGroup[];
  activeWeek?: string | null;
  page?: number;
};

export type GalleryQuery = {
  groupByWeek: boolean;
  week: string | null;
  page: number;
};

type WeekPage = {
  photos: GalleryPhoto[];
  weekCount: number;
  activeWeek: string | null;
  page: number;
};

export function galleryPageKey(query: GalleryQuery) {
  return JSON.stringify([query.groupByWeek, query.week, query.page]);
}

export class GalleryRequestError extends Error {
  constructor(readonly status: number) {
    super("Failed to load photos");
  }
}

export async function fetchGalleryPage(
  siteId: string,
  query: GalleryQuery,
  signal: AbortSignal,
  knownWeeks?: PhotoWeekGroup[],
): Promise<{ data: GalleryPage; summaryBase?: PhotoWeekGroup[] }> {
  const params = new URLSearchParams({ page: String(query.page) });
  if (query.groupByWeek) {
    params.set("groupBy", "week");
    if (query.week) params.set("week", query.week);
    if (knownWeeks?.some((week) => week.start === query.week))
      params.set("includeWeeks", "0");
  }
  const request = async () => {
    const response = await fetch(
      `/api/sites/${encodeURIComponent(siteId)}/photos?${params}`,
      { signal },
    );
    if (!response.ok) throw new GalleryRequestError(response.status);
    return (await response.json()) as GalleryPage | WeekPage;
  };

  const result = await request();
  if (!("weekCount" in result)) return { data: result };
  if (result.weekCount > 0 && result.activeWeek === query.week && knownWeeks) {
    const weeks = knownWeeks.map((week) =>
      week.start === result.activeWeek
        ? { ...week, count: result.weekCount }
        : week,
    );
    return {
      data: {
        photos: result.photos,
        activeWeek: result.activeWeek,
        page: result.page,
        weeks,
        totalCount: weeks.reduce((sum, week) => sum + week.count, 0),
      },
      summaryBase: knownWeeks,
    };
  }

  params.delete("includeWeeks");
  const overview = await request();
  if ("weekCount" in overview) throw new Error("Missing gallery week summary");
  return { data: overview };
}
