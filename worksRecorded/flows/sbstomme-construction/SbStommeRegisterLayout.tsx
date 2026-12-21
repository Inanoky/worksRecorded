"use client";

import { Download } from "lucide-react";
import { usePathname, useSearchParams } from "next/navigation";
import { type ReactNode, useContext, useId } from "react";
import { FimaProjectNavigationLink } from "@/components/fima/FimaProjectNavigationLink";
import {
  useWorkspaceNavigation,
  WorkspaceNavigationContext,
} from "@/components/projects/WorkspaceNavigation";
import { projectIdFromHref } from "@/components/projects/workspace-store";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils/utils";
import { inspectionWeek } from "./inspection-fields";
import type { ManagerRole } from "./permissions";
import {
  deviationFilters,
  deviationQuery,
  inspectionFilters,
  inspectionQuery,
  type RegisterView,
  registerHref,
} from "./register-query";

const titles = { deviations: "Neatbilstības", inspections: "Pieņemšanas kontrole" };
const loadingLabels = {
  deviations: "Ielādē neatbilstības…",
  inspections: "Ielādē pieņemšanas kontroli…",
};

type RegisterProps = {
  siteId: string;
  projectName?: string;
  role?: ManagerRole;
  view: RegisterView;
};

export function SbStommeRegisterFrame({
  view,
  projectName,
  headerAction,
  children,
}: {
  view: RegisterView;
  projectName?: string;
  headerAction?: ReactNode;
  children: ReactNode;
}) {
  return (
    <main className="mx-auto w-full max-w-5xl space-y-5 px-4 py-6 sm:px-6 sm:py-8">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          {projectName && (
            <p className="text-sm text-muted-foreground">{projectName}</p>
          )}
          <h1 className="mt-1 text-2xl font-semibold tracking-tight sm:text-3xl">
            {titles[view]}
          </h1>
        </div>
        {headerAction}
      </header>
      {children}
    </main>
  );
}

export function SbStommeRegisterFilters({
  siteId,
  view,
  status,
  week,
  count,
}: {
  siteId: string;
  view: RegisterView;
  status: string;
  week?: string;
  count?: number;
}) {
  const filters = view === "deviations" ? deviationFilters : inspectionFilters;
  return (
    <nav
      aria-label={
        view === "deviations" ? "Neatbilstību statuss" : "Pārbaudes statuss"
      }
      className="flex flex-wrap items-center gap-2"
    >
      {filters.map(({ key, label }) =>
        siteId ? (
          <Button
            key={key}
            size="sm"
            variant={key === status ? "default" : "outline"}
            asChild
          >
            <FimaProjectNavigationLink
              href={registerHref(siteId, view, key, 1, week)}
              aria-current={key === status ? "page" : undefined}
            >
              {label}
            </FimaProjectNavigationLink>
          </Button>
        ) : (
          <Button
            key={key}
            size="sm"
            variant={key === status ? "default" : "outline"}
            disabled
          >
            {label}
          </Button>
        ),
      )}
      {count === undefined ? (
        <span
          aria-hidden="true"
          className="ml-auto h-4 w-16 rounded bg-muted motion-safe:animate-pulse"
        />
      ) : (
        <span className="ml-auto text-sm tabular-nums text-muted-foreground">
          Kopā {count}
        </span>
      )}
    </nav>
  );
}

export function SbStommeInspectionWeekFilter({
  siteId,
  status,
  week,
  showExport,
}: {
  siteId: string;
  status: string;
  week: string;
  showExport?: boolean;
}) {
  const workspace = useWorkspaceNavigation();
  const weekInputId = useId();
  const { start, end } = inspectionWeek(week);
  const dateLabel = (date: Date) =>
    new Intl.DateTimeFormat("lv-LV", {
      dateStyle: "medium",
      timeZone: "UTC",
    }).format(date);
  const href = `/dashboard/sites/${siteId}/inspections`;
  return (
    <div className="flex flex-wrap items-end justify-between gap-3 rounded-xl border bg-card p-3">
      <form
        action={href}
        className="flex flex-wrap items-end gap-2"
        onSubmit={(event) => {
          const selected = new FormData(event.currentTarget).get("week");
          const nextWeek = inspectionQuery({ week: selected }).week;
          const target = registerHref(
            siteId,
            "inspections",
            status,
            1,
            nextWeek,
          );
          if (workspace?.navigate(target)) event.preventDefault();
        }}
      >
        <input type="hidden" name="status" value={status} />
        <label htmlFor={weekInputId} className="grid gap-1 text-sm">
          Pārskata nedēļa
          <Input
            key={week}
            id={weekInputId}
            name="week"
            type="date"
            defaultValue={week}
            disabled={!siteId}
          />
        </label>
        <Button type="submit" variant="outline" size="sm" disabled={!siteId}>
          Rādīt nedēļu
        </Button>
      </form>
      <p className="text-sm text-muted-foreground">
        {dateLabel(start)} – {dateLabel(new Date(end.getTime() - 86400000))}
      </p>
      {showExport && (
        <Button asChild size="sm" variant="outline">
          <a
            href={`/api/sites/${siteId}/inspections/export?week=${week}`}
            download
          >
            <Download aria-hidden="true" /> Apstiprinātās XLSX
          </a>
        </Button>
      )}
    </div>
  );
}

export function SbStommeRegisterLoading({
  siteId,
  view,
  projectName,
  role,
  failed = false,
  onRetry,
}: RegisterProps & {
  failed?: boolean;
  onRetry?: () => void;
}) {
  const search = useSearchParams();
  const input = {
    status: search?.get("status"),
    week: search?.get("week"),
    page: search?.get("page"),
  };
  const query =
    view === "inspections" ? inspectionQuery(input) : deviationQuery(input);
  const week = "week" in query ? query.week : undefined;
  const showHeaderAction =
    view === "deviations" ? role === "project_manager" : Boolean(role);
  return (
    <SbStommeRegisterFrame
      view={view}
      projectName={projectName}
      headerAction={
        showHeaderAction && (
          <div
            aria-hidden="true"
            className="h-9 w-full rounded-md bg-muted motion-safe:animate-pulse sm:w-40"
          />
        )
      }
    >
      {week && (
        <SbStommeInspectionWeekFilter
          siteId={siteId}
          status={query.status}
          week={week}
          showExport={Boolean(siteId && role)}
        />
      )}
      <SbStommeRegisterFilters
        siteId={siteId}
        view={view}
        status={query.status}
        week={week}
      />
      {failed ? (
        <div className="flex flex-wrap items-center gap-3 rounded-xl border p-4 text-sm">
          <p role="alert">
            {view === "deviations"
              ? "Neizdevās ielādēt neatbilstības."
              : "Neizdevās ielādēt pieņemšanas kontroli."}
          </p>
          <Button type="button" size="sm" variant="outline" onClick={onRetry}>
            Mēģināt vēlreiz
          </Button>
        </div>
      ) : (
        <>
          <output className="sr-only" aria-label={loadingLabels[view]}>
            {loadingLabels[view]}
          </output>
          <div
            aria-hidden="true"
            className="divide-y overflow-hidden rounded-xl border bg-card motion-safe:animate-pulse"
          >
            {[1, 2, 3, 4].map((row) => (
              <div
                key={row}
                className={cn(
                  "grid grid-cols-[auto_1fr_auto] items-center gap-x-3 gap-y-1 px-4 py-3",
                  view === "deviations"
                    ? "sm:grid-cols-[5.5rem_7.5rem_1fr_6.5rem_auto]"
                    : "sm:grid-cols-[5.5rem_7.5rem_1fr_9rem_auto]",
                )}
              >
                <span className="h-4 w-12 rounded bg-muted" />
                <span className="h-3 w-24 rounded bg-muted" />
                <span className="col-span-2 row-start-2 h-3 w-4/5 rounded bg-muted sm:col-auto sm:row-auto" />
                <span
                  className={cn(
                    "h-5 rounded-full bg-muted sm:w-full",
                    view === "deviations" ? "w-16" : "w-28",
                  )}
                />
                <span className="ml-auto h-3 w-3 rounded bg-muted" />
              </div>
            ))}
          </div>
        </>
      )}
    </SbStommeRegisterFrame>
  );
}

export function SbStommeRegisterRouteLoading({ view }: { view: RegisterView }) {
  const pathname = usePathname();
  const siteId = projectIdFromHref(pathname ?? "") ?? "";
  const workspace = useWorkspaceNavigation();
  const descriptor = workspace?.store
    .getSnapshot()
    .find((entry) => entry.descriptor.siteId === siteId)?.descriptor;
  return (
    <SbStommeRegisterLoading
      view={view}
      siteId={siteId}
      projectName={descriptor?.name}
      role={descriptor?.sbStommeRole}
    />
  );
}

export function SbStommeRegisterWorkspaceFallback({
  children,
  ...props
}: RegisterProps & { children: ReactNode }) {
  const workspace = useContext(WorkspaceNavigationContext);
  return workspace ? <SbStommeRegisterLoading {...props} /> : children;
}
