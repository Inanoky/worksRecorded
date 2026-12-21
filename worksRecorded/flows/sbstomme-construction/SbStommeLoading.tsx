"use client";

import { usePathname } from "next/navigation";
import { type ReactNode, useContext } from "react";
import { WorkspaceNavigationContext } from "@/components/projects/WorkspaceNavigation";
import { projectIdFromHref } from "@/components/projects/workspace-store";

type View = "diary" | "forma2";

export function SbStommeLoading({
  view,
  projectName,
  contentOnly = false,
}: {
  view: View;
  projectName?: string;
  contentOnly?: boolean;
}) {
  const isDiary = view === "diary";
  const label = isDiary ? "Ielādē darbu žurnālu" : "Ielādē Forma 2";
  const content = (
    <div className="space-y-4" data-sbstomme-loading={view}>
      <output className="sr-only" aria-label={label}>
        {label}
      </output>
      <div aria-hidden="true" className="space-y-4 motion-safe:animate-pulse">
        <div className="flex gap-2">
          <div className="h-9 w-28 rounded-md border bg-muted/40" />
          <div className="h-9 w-32 rounded-md border bg-muted/40" />
        </div>
        <div className="divide-y overflow-hidden rounded-lg border bg-card">
          {["first", "second", "third", "fourth"].map((row, index) => (
            <div
              key={row}
              className="grid h-14 grid-cols-[1fr_auto] items-center gap-6 px-4 sm:grid-cols-[1fr_6rem_6rem]"
            >
              <div
                className={`h-3 rounded bg-muted ${index % 2 ? "w-1/2" : "w-3/4"}`}
              />
              <div className="h-3 w-14 rounded bg-muted" />
              <div className="hidden h-3 w-10 rounded bg-muted sm:block" />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
  if (contentOnly) return content;
  return (
    <section className="mx-auto w-full max-w-7xl space-y-6 p-4 sm:px-7 sm:py-7">
      <header className="border-b border-teal-900/20 pb-5 dark:border-teal-400/25">
        {projectName && (
          <p className="mb-1.5 text-xs font-semibold tracking-wide text-teal-800 dark:text-teal-300">
            {projectName}
          </p>
        )}
        <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">
          {isDiary ? "Darbu žurnāls" : "Forma 2"}
        </h1>
      </header>
      {content}
    </section>
  );
}

export function SbStommeWorkspaceFallback({
  view,
  projectName,
  children,
}: {
  view: View;
  projectName: string;
  children: ReactNode;
}) {
  const workspace = useContext(WorkspaceNavigationContext);
  return workspace ? (
    <SbStommeLoading view={view} projectName={projectName} />
  ) : (
    children
  );
}

export function SbStommeRouteLoading({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const workspace = useContext(WorkspaceNavigationContext);
  const siteId = projectIdFromHref(pathname);
  if (!siteId || !workspace?.sbStommeProjectIds?.includes(siteId))
    return children;
  if (pathname.endsWith("/analytics"))
    return <SbStommeLoading view="forma2" />;
  if (pathname.endsWith("/siteDiary"))
    return <SbStommeLoading view="diary" />;
  return children;
}
