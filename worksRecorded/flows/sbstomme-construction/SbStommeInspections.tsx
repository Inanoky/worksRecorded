"use client";

import { ChevronDown, ClipboardCheck } from "lucide-react";
import { useSearchParams } from "next/navigation";
import { useCallback, useEffect } from "react";
import { FimaProjectNavigationLink } from "@/components/fima/FimaProjectNavigationLink";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  getSbStommeInspectionPage,
  reviewSbStommeInspection,
  setSbStommeInspectionWorkers,
} from "@/server/actions/sbstomme-inspections";
import {
  inspectionNumber,
  inspectionProblemNames,
  inspectionProblemOptions,
  inspectionToday,
} from "./inspection-fields";
import type { ManagerRole } from "./permissions";
import { inspectionQuery, registerHref } from "./register-query";
import {
  useSbStommeProjectCache,
  useSbStommeProjectData,
} from "./SbStommeProjectCache";
import {
  SbStommeInspectionWeekFilter,
  SbStommeRegisterFilters,
  SbStommeRegisterFrame,
  SbStommeRegisterLoading,
} from "./SbStommeRegisterLayout";
import { SbStommeReportPhotos } from "./SbStommeReportPhotos";

const notices = {
  approved: "Kontrole apstiprināta.",
  saved: "Izmaiņas saglabātas. Kontrole gaida apstiprinājumu.",
  invalid:
    "Pārbaudi piegādātāju, datumu un rezultātu. Bez defektiem izvēlies tikai vienu atbilstošo atbildi.",
  "photo-required": "Lai saglabātu defektu, vispirms pievieno foto.",
  "photo-limit": "Kontrolei var pievienot līdz sešiem foto.",
  "photo-invalid": "Pievieno JPG, PNG vai WebP attēlu līdz 3 MB.",
  "photo-saved": "Foto pievienots. Kontrole gaida apstiprinājumu.",
  conflict: "Ieraksts ir mainīts. Pārbaudi jaunākos datus un mēģini vēlreiz.",
} as const;
const dateString = (date: Date) => date.toISOString().slice(0, 10);
const dateLabel = (date: Date) =>
  new Intl.DateTimeFormat("lv-LV", {
    dateStyle: "medium",
    timeZone: "UTC",
  }).format(date);

type Props = { siteId: string; role?: ManagerRole; projectName?: string };

export function SbStommeInspections(props: Props) {
  const search = useSearchParams();
  const query = inspectionQuery({
    status: search?.get("status"),
    week: search?.get("week"),
    page: search?.get("page"),
  });
  const notice = search?.get("notice");
  return (
    <InspectionsRegister
      key={`${props.siteId}:${props.role ?? "read"}:${query.week}:${query.status}:${query.page}`}
      {...props}
      query={query}
      notice={
        notice && Object.hasOwn(notices, notice)
          ? notices[notice as keyof typeof notices]
          : undefined
      }
    />
  );
}

function InspectionsRegister({
  siteId,
  role,
  projectName,
  notice,
  query: { week, status, page: requestedPage },
}: Props & { query: ReturnType<typeof inspectionQuery>; notice?: string }) {
  const { inspections } = useSbStommeProjectCache();
  const load = useCallback(
    () =>
      getSbStommeInspectionPage(siteId, { week, status, page: requestedPage }),
    [siteId, week, status, requestedPage],
  );
  const { data, failed, reload } = useSbStommeProjectData(inspections, {
    siteId,
    role,
    viewKey: `${week}:${status}:${requestedPage}`,
    load,
  });
  useEffect(() => {
    if (!data || !window.location.hash) return;
    document
      .getElementById(window.location.hash.slice(1))
      ?.scrollIntoView?.({ block: "start" });
  }, [data]);
  if (!data)
    return (
      <SbStommeRegisterLoading
        view="inspections"
        siteId={siteId}
        role={role}
        projectName={projectName}
        failed={failed}
        onRetry={reload}
      />
    );
  const { workers, reports, count, page, lastPage } = data;
  const manager = Boolean(data.role);
  const assigned = workers.filter((worker) => worker.canSubmitInspection);
  const filterHref = (filter: string, pageNumber: number) =>
    registerHref(siteId, "inspections", filter, pageNumber, week);

  return (
    <SbStommeRegisterFrame
      view="inspections"
      projectName={data.projectName}
      headerAction={
        manager ? (
          <details className="w-full rounded-lg border bg-card px-3 py-2 sm:w-auto">
            <summary className="cursor-pointer text-sm font-medium">
              Norīkotie darbinieki ({assigned.length}/2)
            </summary>
            {workers.length ? (
              <form
                key={assigned.map(({ workerId }) => workerId).join(":")}
                action={async (input) => {
                  await setSbStommeInspectionWorkers(siteId, input);
                  reload();
                }}
                className="mt-3 grid gap-3 sm:min-w-72"
              >
                {[0, 1].map((index) => (
                  <label key={index} className="grid gap-1 text-sm">
                    {index + 1}. darbinieks
                    <select
                      name="inspector"
                      defaultValue={assigned[index]?.workerId ?? ""}
                      className="h-9 rounded-md border bg-background px-2 text-sm"
                    >
                      <option value="">Nav norīkots</option>
                      {workers.flatMap(({ workerId, worker }) =>
                        workerId && worker?.hasPhone
                          ? [
                              <option key={workerId} value={workerId}>
                                {[worker.name, worker.surname]
                                  .filter(Boolean)
                                  .join(" ") || "Darbinieks"}
                              </option>,
                            ]
                          : [],
                      )}
                    </select>
                  </label>
                ))}
                <Button type="submit" size="sm">
                  Saglabāt norīkojumu
                </Button>
              </form>
            ) : (
              <p className="mt-2 text-sm text-muted-foreground">
                Vispirms apstiprini darbiniekus projekta komandā.
              </p>
            )}
          </details>
        ) : null
      }
    >
      <SbStommeInspectionWeekFilter
        siteId={siteId}
        status={status}
        week={week}
        showExport={manager}
      />
      {notice && (
        <output className="block rounded-lg border bg-muted/40 px-3 py-2 text-sm">
          {notice}
        </output>
      )}
      <SbStommeRegisterFilters
        siteId={siteId}
        view="inspections"
        status={status}
        week={week}
        count={count}
      />
      {reports.length ? (
        <div className="divide-y overflow-hidden rounded-xl border bg-card">
          {reports.map((report) => (
            <details
              id={report.id}
              key={report.id}
              className="group scroll-mt-24"
            >
              <summary className="grid cursor-pointer list-none grid-cols-[auto_1fr_auto] items-center gap-x-3 gap-y-1 px-4 py-3 hover:bg-muted/50 sm:grid-cols-[5.5rem_7.5rem_1fr_auto_auto] [&::-webkit-details-marker]:hidden">
                <span className="font-mono text-sm font-semibold tabular-nums">
                  {inspectionNumber(report.number)}
                </span>
                <time
                  dateTime={dateString(report.inspectionDate)}
                  className="text-sm text-muted-foreground"
                >
                  {dateLabel(report.inspectionDate)}
                </time>
                <span className="col-span-2 row-start-2 min-w-0 truncate text-sm font-medium sm:col-auto sm:row-auto">
                  {report.supplier}
                </span>
                <Badge
                  variant="outline"
                  className={
                    report.approvedAt
                      ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-800 dark:text-emerald-300"
                      : "border-amber-500/30 bg-amber-500/10 text-amber-900 dark:text-amber-300"
                  }
                >
                  {report.approvedAt ? "Apstiprināta" : "Gaida apstiprinājumu"}
                </Badge>
                <ChevronDown
                  aria-hidden="true"
                  className="ml-auto size-4 text-muted-foreground motion-safe:transition-transform group-open:rotate-180"
                />
              </summary>
              <div className="space-y-4 border-t bg-muted/20 p-4">
                <dl className="grid gap-3 text-sm sm:grid-cols-2">
                  <div>
                    <dt className="text-muted-foreground">Sastādītājs</dt>
                    <dd className="font-medium">{report.submittedBy}</dd>
                  </div>
                  <div>
                    <dt className="text-muted-foreground">Rezultāts</dt>
                    <dd className="font-medium">
                      {inspectionProblemNames(report.problems)}
                    </dd>
                  </div>
                </dl>
                {report.description && (
                  <p className="whitespace-pre-wrap break-words text-sm">
                    {report.description}
                  </p>
                )}
                {report.photos.length > 0 && (
                  <SbStommeReportPhotos
                    photos={report.photos}
                    title="Pārbaudes foto"
                    author={report.submittedBy}
                  />
                )}
                {manager && (
                  <>
                    {report.photos.length < 6 && (
                      <form
                        method="post"
                        encType="multipart/form-data"
                        action={`/api/sites/${siteId}/inspections/${report.id}/photos`}
                        className="flex flex-wrap items-end gap-2"
                      >
                        <label
                          htmlFor={`inspection-photo-${report.id}`}
                          className="grid gap-1 text-sm"
                        >
                          Pievienot foto (līdz 3 MB)
                          <Input
                            id={`inspection-photo-${report.id}`}
                            type="file"
                            name="photo"
                            accept="image/jpeg,image/png,image/webp"
                            required
                            className="max-w-xs"
                          />
                        </label>
                        <Button type="submit" size="sm" variant="outline">
                          Augšupielādēt
                        </Button>
                      </form>
                    )}
                    <form
                      key={report.updatedAt.toISOString()}
                      action={async (input) => {
                        try {
                          await reviewSbStommeInspection(
                            siteId,
                            report.id,
                            report.updatedAt.toISOString(),
                            week,
                            input,
                          );
                        } finally {
                          reload();
                        }
                      }}
                      className="grid gap-3"
                    >
                      <div className="grid gap-3 sm:grid-cols-2">
                        <label
                          htmlFor={`inspection-supplier-${report.id}`}
                          className="grid gap-1 text-sm"
                        >
                          Piegādātājs
                          <Input
                            id={`inspection-supplier-${report.id}`}
                            name="supplier"
                            defaultValue={report.supplier}
                            maxLength={100}
                            required
                          />
                        </label>
                        <label
                          htmlFor={`inspection-date-${report.id}`}
                          className="grid gap-1 text-sm"
                        >
                          Pārbaudes datums
                          <Input
                            id={`inspection-date-${report.id}`}
                            name="inspection_date"
                            type="date"
                            max={inspectionToday()}
                            defaultValue={dateString(report.inspectionDate)}
                            required
                          />
                        </label>
                      </div>
                      <fieldset className="grid gap-2 rounded-lg border p-3 sm:grid-cols-2">
                        <legend className="px-1 text-sm font-medium">
                          Pārbaudes rezultāts
                        </legend>
                        {inspectionProblemOptions().map(({ id, title }) => (
                          <label
                            key={id}
                            className="flex items-center gap-2 text-sm"
                          >
                            <input
                              type="checkbox"
                              name="problems"
                              value={id}
                              defaultChecked={
                                id === "none"
                                  ? report.problems.length === 0
                                  : report.problems.includes(id)
                              }
                            />
                            {title}
                          </label>
                        ))}
                      </fieldset>
                      <label
                        htmlFor={`inspection-description-${report.id}`}
                        className="grid gap-1 text-sm"
                      >
                        Apraksts
                        <Textarea
                          id={`inspection-description-${report.id}`}
                          name="description"
                          defaultValue={report.description}
                          maxLength={1000}
                        />
                      </label>
                      <div className="flex flex-wrap gap-2">
                        <Button
                          type="submit"
                          name="intent"
                          value="save"
                          variant="outline"
                          size="sm"
                        >
                          Saglabāt pārskatīšanai
                        </Button>
                        <Button
                          type="submit"
                          name="intent"
                          value="approve"
                          size="sm"
                        >
                          Saglabāt un apstiprināt
                        </Button>
                      </div>
                    </form>
                  </>
                )}
              </div>
            </details>
          ))}
        </div>
      ) : (
        <div className="rounded-xl border border-dashed px-4 py-12 text-center">
          <ClipboardCheck
            aria-hidden="true"
            className="mx-auto mb-2 size-6 text-muted-foreground"
          />
          <p className="text-sm font-medium">
            Šajā nedēļā nav atbilstošu pārbaužu.
          </p>
        </div>
      )}
      {lastPage > 1 && (
        <nav
          aria-label="Pārbaužu lapas"
          className="flex items-center justify-between gap-2 text-sm"
        >
          {page > 1 ? (
            <Button asChild size="sm" variant="outline">
              <FimaProjectNavigationLink href={filterHref(status, page - 1)}>
                Iepriekšējā
              </FimaProjectNavigationLink>
            </Button>
          ) : (
            <span />
          )}
          <span>
            {page} no {lastPage}
          </span>
          {page < lastPage ? (
            <Button asChild size="sm" variant="outline">
              <FimaProjectNavigationLink href={filterHref(status, page + 1)}>
                Nākamā
              </FimaProjectNavigationLink>
            </Button>
          ) : (
            <span />
          )}
        </nav>
      )}
    </SbStommeRegisterFrame>
  );
}
