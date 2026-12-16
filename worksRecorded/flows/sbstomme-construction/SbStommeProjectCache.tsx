"use client";

import {
  createContext,
  type ReactNode,
  useContext,
  useEffect,
  useState,
} from "react";
import type { getDefaultConstructionForma2Results } from "@/flows/default-construction/backend/forma2-analytics-actions";
import { FORMA2_CHANGED } from "@/flows/default-construction/frontend/forma2-client-refresh";
import { DIARY_RECORD_UPDATED } from "@/flows/default-construction/lib/diary-record-updated-event";
import type { getSbStommeDiary } from "@/server/actions/sbstomme-diary";
import type { ManagerRole } from "./permissions";

const freshFor = 30_000;
const retainFor = 5 * 60_000;
const projectLimit = 5;

export type SbStommeForma2Payload = {
  data: Awaited<ReturnType<typeof getDefaultConstructionForma2Results>>;
  organizationLanguage: string;
  readOnly: boolean;
  canDeleteImport: boolean;
};

function createProjectCache<T>() {
  type Entry = {
    role?: ManagerRole;
    value?: T;
    savedAt: number;
    stale: boolean;
    request?: Promise<T | undefined>;
  };
  const entries = new Map<string, Entry>();
  const invalidation = new Set<(siteId: string) => void>();
  const find = (siteId: string, role?: ManagerRole) => {
    const entry = entries.get(siteId);
    return entry?.role === role ? entry : undefined;
  };

  return {
    read(siteId: string, role?: ManagerRole) {
      const entry = find(siteId, role);
      if (entry && Date.now() - entry.savedAt < retainFor) return entry.value;
    },
    load(
      siteId: string,
      role: ManagerRole | undefined,
      fetchValue: () => Promise<T>,
    ) {
      const entry: Entry = find(siteId, role) ?? {
        role,
        savedAt: 0,
        stale: true,
      };
      entries.delete(siteId);
      entries.set(siteId, entry);
      if (entries.size > projectLimit) {
        const oldest = entries.keys().next().value;
        if (oldest !== undefined) entries.delete(oldest);
      }

      if (!entry.stale && Date.now() - entry.savedAt < freshFor)
        return Promise.resolve(entry.value);
      if (entry.request) return entry.request;

      const publish = () =>
        entries.get(siteId) === entry && entry.request === request;
      const request: Promise<T | undefined> = Promise.resolve()
        .then(fetchValue)
        .then((value) => {
          if (!publish()) return undefined;
          entry.value = value;
          entry.savedAt = Date.now();
          entry.stale = false;
          return value;
        })
        .catch((error: unknown) => {
          if (!publish()) return undefined;
          entries.delete(siteId);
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
      const entry = entries.get(siteId);
      if (entry) {
        entry.stale = true;
        entry.request = undefined;
      }
      for (const listener of invalidation) listener(siteId);
    },
    patch(
      siteId: string,
      role: ManagerRole | undefined,
      update: (value: T) => T,
    ) {
      const entry = find(siteId, role);
      if (entry?.value === undefined) return;
      entry.request = undefined;
      entry.value = update(entry.value);
      return entry.value;
    },
  };
}

function createProjectCaches() {
  return {
    diary: createProjectCache<Awaited<ReturnType<typeof getSbStommeDiary>>>(),
    forma2: createProjectCache<SbStommeForma2Payload>(),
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
      cache.forma2.invalidate(siteId);
    };
    window.addEventListener(FORMA2_CHANGED, changed);
    window.addEventListener(DIARY_RECORD_UPDATED, changed);
    return () => {
      window.removeEventListener(FORMA2_CHANGED, changed);
      window.removeEventListener(DIARY_RECORD_UPDATED, changed);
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
    enabled = true,
  }: {
    siteId: string;
    role?: ManagerRole;
    load: () => Promise<T>;
    enabled?: boolean;
  },
) {
  const [data, setData] = useState(() =>
    enabled ? cache.read(siteId, role) : undefined,
  );
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!enabled) return;
    let active = true;
    const refresh = () => {
      setFailed(false);
      void cache.load(siteId, role, load).then(
        (value) => {
          if (active && value !== undefined) setData(value);
        },
        () => {
          if (!active) return;
          setData(undefined);
          setFailed(true);
        },
      );
    };
    const unsubscribe = cache.subscribe((changedSiteId) => {
      if (changedSiteId === siteId) refresh();
    });
    const check = () => {
      if (document.visibilityState !== "hidden") refresh();
    };
    refresh();
    window.addEventListener("focus", check);
    document.addEventListener("visibilitychange", check);
    return () => {
      active = false;
      unsubscribe();
      window.removeEventListener("focus", check);
      document.removeEventListener("visibilitychange", check);
    };
  }, [cache, enabled, load, role, siteId]);

  return {
    data,
    failed,
    reload: () => cache.invalidate(siteId),
    patch(update: (value: T) => T) {
      const value = cache.patch(siteId, role, update);
      if (value !== undefined) setData(value);
    },
  };
}
