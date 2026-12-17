"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef } from "react";
import { getSbStommeDeviationRevision } from "@/server/actions/sbstomme-deviations";

export function SbStommeDeviationRefresh({
  siteId,
  revision,
}: {
  siteId: string;
  revision: string;
}) {
  const router = useRouter();
  const displayedRevision = useRef(revision);
  useEffect(() => {
    displayedRevision.current = revision;
  }, [revision]);

  useEffect(() => {
    let active = true;
    let checking = false;
    const check = async () => {
      if (
        checking ||
        document.visibilityState === "hidden" ||
        navigator.onLine === false
      )
        return;
      const current = displayedRevision.current;
      checking = true;
      try {
        const latest = await getSbStommeDeviationRevision(siteId);
        if (
          active &&
          current === displayedRevision.current &&
          latest !== current
        )
          router.refresh();
      } catch {
        return;
      } finally {
        checking = false;
      }
    };
    const restore = (event: PageTransitionEvent) => {
      if (event.persisted) void check();
    };

    void check();
    document.addEventListener("visibilitychange", check);
    window.addEventListener("pageshow", restore);
    return () => {
      active = false;
      document.removeEventListener("visibilitychange", check);
      window.removeEventListener("pageshow", restore);
    };
  }, [siteId, router]);

  return null;
}
