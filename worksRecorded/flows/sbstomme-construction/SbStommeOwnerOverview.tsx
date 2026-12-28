import { ArrowRight, FileSpreadsheet } from "lucide-react";
import { FimaProjectNavigationLink as Link } from "@/components/fima/FimaProjectNavigationLink";
import { Button } from "@/components/ui/button";
import { formatDiaryDate, formatDuration } from "./diary-format";
import type { SbStommeOwnerProject } from "./owner-data";

const number = new Intl.NumberFormat("lv-LV");

export function SbStommeOwnerOverview({
  projects,
}: {
  projects: SbStommeOwnerProject[];
}) {
  const approvedMinutes = projects.reduce<number | null>(
    (total, project) =>
      project.approvedMinutes === null
        ? total
        : (total ?? 0) + project.approvedMinutes,
    null,
  );
  const pendingCount = projects.reduce(
    (total, project) => total + project.pendingCount,
    0,
  );

  return (
    <section className="mx-auto w-full max-w-7xl space-y-6 px-1 py-3 sm:px-4 sm:py-5">
      <header className="border-b border-teal-900/20 pb-5 dark:border-teal-400/25">
        <p className="mb-1.5 text-xs font-semibold tracking-wide text-teal-800 dark:text-teal-300">
          SB Stomme
        </p>
        <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">
          Kopsavilkums
        </h1>
      </header>

      {projects.length === 0 ? (
        <p className="rounded-lg border border-dashed px-4 py-8 text-sm text-muted-foreground">
          Organizācijā vēl nav projektu.
        </p>
      ) : (
        <>
          <dl className="grid grid-cols-2 gap-4 sm:grid-cols-3">
            <OverviewMetric
              label="Projekti"
              value={number.format(projects.length)}
            />
            <OverviewMetric
              label="Apstiprinātais darba laiks"
              value={formatDuration(approvedMinutes)}
            />
            <OverviewMetric
              label="Ieraksti gaida apstiprinājumu"
              value={number.format(pendingCount)}
            />
          </dl>
          <ul
            aria-label="SB Stomme projekti"
            className="divide-y rounded-lg border bg-card"
          >
            {projects.map((project) => (
              <li
                key={project.id}
                className="grid min-w-0 gap-4 px-4 py-5 sm:grid-cols-2 sm:px-5 xl:grid-cols-[minmax(0,1.05fr)_minmax(0,1fr)_auto_auto] xl:items-center xl:gap-6"
              >
                <ProjectProgressRow project={project} />
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}

function OverviewMetric({ label, value }: { label: string; value: string }) {
  return (
    <div className="border-l-2 border-teal-700/40 pl-3 dark:border-teal-300/50">
      <dt className="text-xs font-medium text-muted-foreground sm:text-sm">
        {label}
      </dt>
      <dd className="mt-1 text-xl font-semibold tracking-tight tabular-nums sm:text-2xl">
        {value}
      </dd>
    </div>
  );
}

function ProjectProgressRow({ project }: { project: SbStommeOwnerProject }) {
  const { approvedMinutes, pendingCount, latestEntryDate, entryCount } =
    project;
  const base = `/dashboard/sites/${project.id}`;

  return (
    <>
      <div className="min-w-0">
        <h2 className="break-words text-base font-semibold leading-snug">
          {project.name}
        </h2>
        <p className="mt-1 text-xs text-muted-foreground">
          {latestEntryDate ? (
            <>
              Pēdējais ieraksts{" "}
              <time dateTime={latestEntryDate}>
                {formatDiaryDate(latestEntryDate)}
              </time>
            </>
          ) : entryCount ? (
            "Žurnālā ir ieraksti bez datuma"
          ) : (
            "Žurnālā vēl nav ierakstu"
          )}
        </p>
      </div>

      <Forma2Progress project={project} />

      <dl className="flex flex-wrap gap-x-4 gap-y-2">
        <div>
          <dt className="text-xs text-muted-foreground">
            Apstiprinātais laiks
          </dt>
          <dd className="mt-1 whitespace-nowrap text-sm font-medium tabular-nums">
            {formatDuration(approvedMinutes)}
          </dd>
        </div>
        <div>
          <dt className="text-xs text-muted-foreground">
            Gaida apstiprinājumu
          </dt>
          <dd className="mt-1 text-sm font-medium tabular-nums">
            {number.format(pendingCount)}
          </dd>
        </div>
      </dl>

      <div className="flex flex-wrap gap-2 xl:justify-end">
        <Button asChild size="sm" variant="outline">
          <Link href={`${base}/siteDiary`} prefetch={false}>
            Paveiktie darbi<span className="sr-only"> · {project.name}</span>
            <ArrowRight aria-hidden="true" />
          </Link>
        </Button>
        <Button asChild size="sm" variant="outline">
          <Link href={`${base}/analytics`} prefetch={false}>
            <FileSpreadsheet aria-hidden="true" />
            Atskaites<span className="sr-only"> · {project.name}</span>
          </Link>
        </Button>
      </div>
    </>
  );
}

function Forma2Progress({ project }: { project: SbStommeOwnerProject }) {
  const { plannedPositions, startedPositions, finishedPositions } = project;

  if (!plannedPositions) {
    return (
      <p className="text-xs text-muted-foreground">
        Nav plānoto Forma 2 apjomu
      </p>
    );
  }

  return (
    <div>
      <p className="text-xs font-medium">Forma 2 · Apstiprinātā izpilde</p>
      <div
        aria-hidden="true"
        className="my-2 flex h-1.5 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800"
      >
        <div
          className="bg-teal-700 dark:bg-teal-300"
          style={{ width: `${(finishedPositions / plannedPositions) * 100}%` }}
        />
        <div
          className="bg-teal-300 dark:bg-teal-700"
          style={{ width: `${(startedPositions / plannedPositions) * 100}%` }}
        />
      </div>
      <p className="text-xs text-muted-foreground tabular-nums">
        <span className="font-medium text-foreground">
          {number.format(finishedPositions)} no{" "}
          {number.format(plannedPositions)} pabeigtas
        </span>
        {" · "}
        {number.format(startedPositions)} iesāktas
      </p>
    </div>
  );
}
