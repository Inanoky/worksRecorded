"use client";

import { ChevronDown, ClipboardList } from "lucide-react";
import { useSearchParams } from "next/navigation";
import { useCallback } from "react";
import { FimaProjectNavigationLink } from "@/components/fima/FimaProjectNavigationLink";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  getSbStommeDeviationPage,
  getSbStommeDeviationRevision,
  resolveSbStommeDeviation,
  updateSbStommeDeviationSettings,
} from "@/server/actions/sbstomme-deviations";
import { deviationNumber, deviationTimeZone } from "./deviation-copy";
import type { ManagerRole } from "./permissions";
import { deviationQuery, registerHref } from "./register-query";
import {
  useSbStommeProjectCache,
  useSbStommeProjectData,
} from "./SbStommeProjectCache";
import {
  SbStommeRegisterFilters,
  SbStommeRegisterFrame,
  SbStommeRegisterLoading,
} from "./SbStommeRegisterLayout";
import { SbStommeReportPhotos } from "./SbStommeReportPhotos";

type Props = { siteId: string; role?: ManagerRole; projectName?: string };

export function SbStommeDeviations(props: Props) {
  const search = useSearchParams();
  const query = deviationQuery({
    status: search?.get("status"),
    page: search?.get("page"),
  });
  return (
    <DeviationsRegister
      key={`${props.siteId}:${props.role ?? "read"}:${query.status}:${query.page}`}
      {...props}
      query={query}
    />
  );
}

function DeviationsRegister({
  siteId,
  role,
  projectName,
  query: { status, page: requestedPage },
}: Props & { query: ReturnType<typeof deviationQuery> }) {
  const { deviations } = useSbStommeProjectCache();
  const viewKey = `${status}:${requestedPage}`;
  const load = useCallback(
    () => getSbStommeDeviationPage(siteId, { status, page: requestedPage }),
    [siteId, status, requestedPage],
  );
  const revalidateOnOpen = useCallback(
    async (previous: Awaited<ReturnType<typeof getSbStommeDeviationPage>>) => {
      if (!deviations.read(siteId, role, viewKey)) return load();
      const revision = await getSbStommeDeviationRevision(siteId);
      return revision === previous.revision ? null : load();
    },
    [deviations, load, role, siteId, viewKey],
  );
  const { data, failed, reload } = useSbStommeProjectData(deviations, {
    siteId,
    role,
    viewKey,
    load,
    revalidateOnOpen,
  });
  if (!data)
    return (
      <SbStommeRegisterLoading
        view="deviations"
        siteId={siteId}
        role={role}
        projectName={projectName}
        failed={failed}
        onRetry={reload}
      />
    );
  const { count, page, lastPage, site, reports } = data;
  const formatDate = (date: Date) =>
    new Intl.DateTimeFormat("lv-LV", {
      dateStyle: "medium",
      timeZone: deviationTimeZone,
    }).format(date);

  return (
    <SbStommeRegisterFrame
      view="deviations"
      projectName={data.projectName}
      headerAction={
        data.role === "project_manager" ? (
          <details className="w-full rounded-lg border bg-card px-3 py-2 sm:w-auto">
            <summary className="cursor-pointer text-sm font-medium">
              Ziņojuma iestatījumi
            </summary>
            <form
              key={JSON.stringify(site)}
              action={async (input) => {
                await updateSbStommeDeviationSettings(siteId, input);
                reload();
              }}
              className="mt-3 grid gap-3 sm:min-w-72"
            >
              <label
                htmlFor={`deviation-address-${siteId}`}
                className="grid gap-1 text-sm"
              >
                Projekta adrese
                <Input
                  id={`deviation-address-${siteId}`}
                  name="address"
                  maxLength={250}
                  defaultValue={site?.sbStommeDeviationAddress ?? ""}
                />
              </label>
              <label className="grid gap-1 text-sm">
                Izmaksu valūta
                <select
                  className="h-9 rounded-md border bg-background px-2 text-sm"
                  name="currency"
                  defaultValue={site?.sbStommeDeviationCurrency ?? "SEK"}
                >
                  <option value="SEK">SEK</option>
                  <option value="EUR">EUR</option>
                </select>
              </label>
              <Button type="submit" size="sm">
                Saglabāt iestatījumus
              </Button>
            </form>
          </details>
        ) : null
      }
    >
      <SbStommeRegisterFilters
        siteId={siteId}
        view="deviations"
        count={count}
        status={status}
      />
      {reports.length ? (
        <div className="divide-y overflow-hidden rounded-xl border bg-card">
          {reports.map((report) => (
            <details key={report.id} className="group">
              <summary className="grid cursor-pointer list-none grid-cols-[auto_1fr_auto] items-center gap-x-3 gap-y-1 px-4 py-3 hover:bg-muted/50 sm:grid-cols-[5.5rem_7.5rem_1fr_6.5rem_auto] [&::-webkit-details-marker]:hidden">
                <span className="font-mono text-sm font-semibold tabular-nums">
                  {deviationNumber(report.number)}
                </span>
                <time
                  dateTime={report.createdAt.toISOString()}
                  className="text-sm text-muted-foreground"
                >
                  {formatDate(report.createdAt)}
                </time>
                <span className="col-span-2 row-start-2 min-w-0 truncate text-sm font-medium sm:col-auto sm:row-auto">
                  {report.description}
                </span>
                <Badge
                  variant="outline"
                  className={
                    report.resolvedAt
                      ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-800 dark:text-emerald-300"
                      : "border-amber-500/30 bg-amber-500/10 text-amber-900 dark:text-amber-300"
                  }
                >
                  {report.resolvedAt ? "Atrisināts" : "Atvērts"}
                </Badge>
                <ChevronDown
                  aria-hidden="true"
                  className="ml-auto size-4 text-muted-foreground transition-transform group-open:rotate-180 motion-reduce:transition-none"
                />
              </summary>
              <div className="space-y-4 border-t bg-muted/20 p-4">
                <dl className="grid gap-3 text-sm sm:grid-cols-2">
                  <div>
                    <dt className="text-muted-foreground">Sastādītājs</dt>
                    <dd className="font-medium">{report.reportedBy}</dd>
                  </div>
                  <div>
                    <dt className="text-muted-foreground">Projekta adrese</dt>
                    <dd className="font-medium">
                      {report.projectAddress ?? "Nav norādīta"}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-muted-foreground">
                      Aptuvenās izmaksas
                    </dt>
                    <dd className="font-medium">
                      {report.estimatedCost === null
                        ? "Tiks precizētas"
                        : new Intl.NumberFormat("lv-LV", {
                            style: "currency",
                            currency: report.currency,
                          }).format(report.estimatedCost)}
                    </dd>
                  </div>
                  {report.resolvedAt && (
                    <div>
                      <dt className="text-muted-foreground">
                        Atrisināšanas datums
                      </dt>
                      <dd className="font-medium">
                        {formatDate(report.resolvedAt)}
                      </dd>
                    </div>
                  )}
                </dl>
                <section>
                  <h2 className="text-sm font-semibold">Problēmas apraksts</h2>
                  <p className="mt-1 whitespace-pre-wrap break-words text-sm">
                    {report.description}
                  </p>
                </section>
                <section>
                  <h2 className="text-sm font-semibold">
                    Iespējamais risinājums
                  </h2>
                  <p className="mt-1 whitespace-pre-wrap break-words text-sm">
                    {report.proposedFix}
                  </p>
                </section>
                {report.photos.length > 0 && (
                  <SbStommeReportPhotos
                    photos={report.photos}
                    title="Novirzes foto"
                    author={report.reportedBy}
                  />
                )}
                {!report.resolvedAt && data.role && (
                  <form
                    action={async () => {
                      await resolveSbStommeDeviation(siteId, report.id);
                      reload();
                    }}
                  >
                    <Button type="submit" size="sm">
                      Atzīmēt kā atrisinātu
                    </Button>
                  </form>
                )}
              </div>
            </details>
          ))}
        </div>
      ) : (
        <div className="rounded-xl border border-dashed px-4 py-12 text-center">
          <ClipboardList
            aria-hidden="true"
            className="mx-auto mb-2 size-6 text-muted-foreground"
          />
          <p className="text-sm font-medium">
            {status === "all"
              ? "Projektam vēl nav novirzes ziņojumu"
              : "Nav ziņojumu ar šo statusu"}
          </p>
          {status === "all" && (
            <p className="mt-1 text-sm text-muted-foreground">
              Darbinieks var iesniegt ziņojumu WhatsApp izvēlnē.
            </p>
          )}
        </div>
      )}
      {lastPage > 1 && (
        <nav
          aria-label="Noviržu lapas"
          className="flex items-center justify-between gap-2 text-sm"
        >
          {page > 1 ? (
            <Button variant="outline" size="sm" asChild>
              <FimaProjectNavigationLink
                href={registerHref(siteId, "deviations", status, page - 1)}
              >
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
            <Button variant="outline" size="sm" asChild>
              <FimaProjectNavigationLink
                href={registerHref(siteId, "deviations", status, page + 1)}
              >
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
