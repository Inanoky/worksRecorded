"use client";

import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useState,
} from "react";
import type { getDefaultConstructionForma2Results } from "@/flows/default-construction/backend/forma2-analytics-actions";
import { useWorkspaceVisible } from "@/components/projects/WorkspaceActivity";
import { FORMA2_CHANGED } from "@/flows/default-construction/frontend/forma2-client-refresh";
import { DIARY_RECORD_UPDATED } from "@/flows/default-construction/lib/diary-record-updated-event";
import type { GalleryPage } from "@/lib/photos/gallery-page";
import { DIARY_PHOTO_DELETED } from "@/lib/photos/photo-deleted-event";
import type {
  getSbStommeDiary,
  getSbStommeDiaryEditor,
} from "@/server/actions/sbstomme-diary";
import type { getSbStommeInspectionPage } from "@/server/actions/sbstomme-inspections";
import type { ReportPerson } from "./internal-report-query";
import type { ManagerRole } from "./permissions";
import type { PhotoWeekGroup } from "./photo-week-groups";
import type { WorkDiaryAnalysisSnapshot } from "./work-diary-analysis";

const freshFor = 30_000;
const retainFor = 5 * 60_000;
const projectLimit = 5;

export type SbStommeForma2Payload = {
  data: Awaited<ReturnType<typeof getDefaultConstructionForma2Results>>;
  organizationLanguage: string;
  readOnly: boolean;
  canDeleteImport: boolean;
  canManageAdditionalWorks: boolean;
  canManageNonconformities: boolean;
};

function createProjectCache<T>(limit = projectLimit) {
  type Entry = {
    siteId: string;
    role?: ManagerRole;
    value?: T;
    savedAt: number;
    stale: boolean;
    request?: Promise<T | undefined>;
  };
  const entries = new Map<string, Entry>();
  const invalidation = new Set<(siteId: string) => void>();
  const entryKey = (siteId: string, viewKey = "") =>
    JSON.stringify([siteId, viewKey]);
  const find = (siteId: string, role?: ManagerRole, viewKey?: string) => {
    const entry = entries.get(entryKey(siteId, viewKey));
    return entry?.role === role ? entry : undefined;
  };
  const isFresh = (entry: Entry) =>
    !entry.stale && Date.now() - entry.savedAt < freshFor;
  const touch = (key: string, entry: Entry) => {
    entries.delete(key);
    entries.set(key, entry);
    if (entries.size > limit) {
      const oldest = entries.keys().next().value;
      if (oldest !== undefined) entries.delete(oldest);
    }
  };

  return {
    read(siteId: string, role?: ManagerRole, viewKey?: string) {
      const entry = find(siteId, role, viewKey);
      if (entry && Date.now() - entry.savedAt < retainFor) return entry.value;
    },
    readFresh(siteId: string, role?: ManagerRole, viewKey?: string) {
      const entry = find(siteId, role, viewKey);
      if (entry && isFresh(entry)) return entry.value;
    },
    store(
      siteId: string,
      role: ManagerRole | undefined,
      value: T,
      viewKey?: string,
      preserveFresh = false,
    ) {
      const previous = find(siteId, role, viewKey);
      if (preserveFresh && previous && (previous.request || isFresh(previous)))
        return;
      touch(entryKey(siteId, viewKey), {
        siteId,
        role,
        value,
        savedAt: Date.now(),
        stale: false,
      });
    },
    load(
      siteId: string,
      role: ManagerRole | undefined,
      fetchValue: (previous?: T) => Promise<T | null>,
      force = false,
      viewKey?: string,
    ) {
      const key = entryKey(siteId, viewKey);
      const entry: Entry = find(siteId, role, viewKey) ?? {
        siteId,
        role,
        savedAt: 0,
        stale: true,
      };
      touch(key, entry);

      if (entry.request) return entry.request;
      if (!force && isFresh(entry)) return Promise.resolve(entry.value);

      const publish = () =>
        entries.get(key) === entry && entry.request === request;
      const request: Promise<T | undefined> = Promise.resolve()
        .then(() => fetchValue(entry.stale ? undefined : entry.value))
        .then((value) => {
          if (!publish()) return undefined;
          if (value === null) return entry.value;
          entry.value = value;
          entry.savedAt = Date.now();
          entry.stale = false;
          return value;
        })
        .catch((error: unknown) => {
          if (!publish()) return undefined;
          entries.delete(key);
          throw error;
        })
        .finally(() => {
          if (entry.request === request) entry.request = undefined;
        });
      entry.request = request;
      return request;
    },
    subscribe(listener: (siteId: string) => void) {
      invalidation.add(listener);
      return () => {
        invalidation.delete(listener);
      };
    },
    invalidate(siteId: string) {
      for (const entry of entries.values()) {
        if (entry.siteId === siteId) {
          entry.stale = true;
          entry.request = undefined;
        }
      }
      for (const listener of invalidation) listener(siteId);
    },
    clear(siteId: string, notify = true) {
      for (const [key, entry] of entries) {
        if (entry.siteId === siteId) entries.delete(key);
      }
      if (notify) for (const listener of invalidation) listener(siteId);
    },
    patch(
      siteId: string,
      role: ManagerRole | undefined,
      update: (value: T) => T,
      viewKey?: string,
    ) {
      const entry = find(siteId, role, viewKey);
      if (entry?.value === undefined) return;
      entry.request = undefined;
      entry.value = update(entry.value);
      return entry.value;
    },
  };
}

function createGalleryCache() {
  const pages = createProjectCache<GalleryPage>(projectLimit * 8);
  const summaries = createProjectCache<PhotoWeekGroup[]>();
  return {
    pages,
    summaries,
    invalidate(siteId: string, notify = true) {
      summaries.clear(siteId, false);
      pages.clear(siteId, notify);
    },
  };
}

export type SbStommeGalleryCache = ReturnType<typeof createGalleryCache>;

function createProjectCaches() {
  const diaryCreateOptions =
    createProjectCache<
      Omit<
        Awaited<ReturnType<typeof getSbStommeDiaryEditor>>,
        "entry" | "requestId" | "today"
      >
    >();
  const diary =
    createProjectCache<Awaited<ReturnType<typeof getSbStommeDiary>>>();
  const forma2 = createProjectCache<SbStommeForma2Payload>();
  const reportPeople = createProjectCache<ReportPerson[]>();
  diary.subscribe(diaryCreateOptions.invalidate);
  forma2.subscribe(diaryCreateOptions.invalidate);
  reportPeople.subscribe(diaryCreateOptions.invalidate);
  return {
    diary,
    diaryCreateOptions,
    workAnalysis: createProjectCache<WorkDiaryAnalysisSnapshot>(),
    forma2,
    reportPeople,
    gallery: createGalleryCache(),
    inspections: createProjectCache<
      Awaited<ReturnType<typeof getSbStommeInspectionPage>>
    >(projectLimit * 5),
  };
}

const ProjectCaches = createContext<ReturnType<
  typeof createProjectCaches
> | null>(null);

export function SbStommeProjectCacheProvider({
  children,
}: {
  children: ReactNode;
}) {
  const [cache] = useState(createProjectCaches);
  useEffect(() => {
    const changed = (event: Event) => {
      const siteId = (event as CustomEvent<{ siteId?: string }>).detail?.siteId;
      if (!siteId) return;
      cache.diary.invalidate(siteId);
      cache.workAnalysis.invalidate(siteId);
      cache.forma2.invalidate(siteId);
      if (event.type === DIARY_RECORD_UPDATED) {
        cache.reportPeople.invalidate(siteId);
        cache.gallery.invalidate(siteId);
      }
    };
    const photoDeleted = (event: Event) => {
      const siteId = (event as CustomEvent<{ siteId?: string }>).detail?.siteId;
      if (siteId) cache.gallery.invalidate(siteId);
    };
    window.addEventListener(FORMA2_CHANGED, changed);
    window.addEventListener(DIARY_RECORD_UPDATED, changed);
    window.addEventListener(DIARY_PHOTO_DELETED, photoDeleted);
    return () => {
      window.removeEventListener(FORMA2_CHANGED, changed);
      window.removeEventListener(DIARY_RECORD_UPDATED, changed);
      window.removeEventListener(DIARY_PHOTO_DELETED, photoDeleted);
    };
  }, [cache]);
  return (
    <ProjectCaches.Provider value={cache}>{children}</ProjectCaches.Provider>
  );
}

export function useSbStommeProjectCache() {
  const scoped = useContext(ProjectCaches);
  const [local] = useState(createProjectCaches);
  return scoped ?? local;
}

export function useSbStommeProjectData<T>(
  cache: ReturnType<typeof createProjectCache<T>>,
  {
    siteId,
    role,
    load,
    poll,
    viewKey,
    revalidateOnOpen,
    enabled = true,
  }: {
    siteId: string;
    role?: ManagerRole;
    load: () => Promise<T>;
    poll?: (previous: T) => Promise<T | null>;
    viewKey?: string;
    revalidateOnOpen?: (previous: T) => Promise<T | null>;
    enabled?: boolean;
  },
) {
  const [data, setData] = useState(() =>
    enabled ? cache.read(siteId, role, viewKey) : undefined,
  );
  const [failed, setFailed] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const visible = useWorkspaceVisible();
  const reload = useCallback(() => cache.invalidate(siteId), [cache, siteId]);

  useEffect(() => {
    if (!enabled || !visible) return;
    let active = true;
    let pending: Promise<T | undefined> | undefined;
    const refresh = (
      fetchValue: (previous?: T) => Promise<T | null> = load,
      force = false,
    ) => {
      const request = cache.load(siteId, role, fetchValue, force, viewKey);
      if (request === pending) return;
      pending = request;
      setFailed(false);
      setRefreshing(true);
      void request
        .then(
          (value) => {
            if (active && pending === request && value !== undefined)
              setData(value);
          },
          () => {
            if (!active || pending !== request) return;
            setData(undefined);
            setFailed(true);
          },
        )
        .finally(() => {
          if (!active || pending !== request) return;
          pending = undefined;
          setRefreshing(false);
        });
    };
    const unsubscribe = cache.subscribe((changedSiteId) => {
      if (changedSiteId === siteId) refresh();
    });
    const check = () => {
      if (document.visibilityState === "hidden") return;
      if (revalidateOnOpen) {
        refresh(
          (previous) =>
            previous !== undefined ? revalidateOnOpen(previous) : load(),
          true,
        );
      } else refresh();
    };
    const restore = (event: PageTransitionEvent) => {
      if (event.persisted && revalidateOnOpen) check();
    };
    if (revalidateOnOpen) check();
    else refresh();
    window.addEventListener("focus", check);
    window.addEventListener("online", check);
    document.addEventListener("visibilitychange", check);
    if (revalidateOnOpen) window.addEventListener("pageshow", restore);
    const timer = poll
      ? window.setInterval(() => {
          if (document.visibilityState === "hidden" || !navigator.onLine)
            return;
          refresh(
            (previous) => (previous === undefined ? load() : poll(previous)),
            true,
          );
        }, freshFor)
      : undefined;
    return () => {
      active = false;
      unsubscribe();
      window.removeEventListener("focus", check);
      window.removeEventListener("online", check);
      document.removeEventListener("visibilitychange", check);
      window.removeEventListener("pageshow", restore);
      window.clearInterval(timer);
    };
  }, [cache, enabled, load, poll, revalidateOnOpen, role, siteId, viewKey, visible]);

  return {
    data,
    failed,
    refreshing,
    reload,
    patch(update: (value: T) => T) {
      const value = cache.patch(siteId, role, update, viewKey);
      if (value !== undefined) setData(value);
    },
  };
}
