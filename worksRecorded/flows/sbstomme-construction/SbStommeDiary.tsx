"use client";

import { useSbClient, useSbSection } from "./SbWorkspaceData";

import { ChevronDown, Plus, RefreshCw } from "lucide-react";
import { lazy, type ReactNode, Suspense, useCallback, useMemo, useState } from "react";
import { FimaProjectNavigationLink } from "@/components/fima/FimaProjectNavigationLink";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  approveSbStommeDiaryEntry,
  getSbStommeDiary,
  pollSbStommeDiary,
} from "@/server/actions/sbstomme-diary";
import {
  type DiaryEntry,
  type DiaryPeriod,
  type DiarySnapshot,
  type DiaryTask,
  entriesInPeriod,
  sumEntryMinutes,
  summarizeDiaryTasks,
} from "./diary-analysis";
import { formatAmount, formatDuration } from "./diary-format";
import type { ManagerRole } from "./permissions";
import { SbStommeAccess } from "./SbStommeAccess";
import { SbStommeDiaryEditor } from "./SbStommeDiaryEditor";
import {
  type DiaryEntryActions,
  SbStommeDiaryEntries,
} from "./SbStommeDiaryEntries";
import { SbStommeLoading } from "./SbStommeLoading";
import {
  useSbStommeProjectCache,
  useSbStommeProjectData,
} from "./SbStommeProjectCache";

type View = "tasks" | "entries" | "team";
type TaskSummary = ReturnType<typeof summarizeDiaryTasks>[number];
type Props = {
  siteId: string;
  projectName?: string;
  role?: ManagerRole;
  initialView?: "tasks" | "entries";
  previewSnapshot?: DiarySnapshot;
};

const views = [
  { id: "tasks", title: "Pa darbiem" },
  { id: "entries", title: "Ieraksti" },
  { id: "team", title: "Komanda" },
] as const;
const allDates: DiaryPeriod = { from: "", through: "" };
const fieldClass =
  "h-9 min-w-0 rounded-md border bg-background px-2.5 text-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-700";
const AdditionalWorkEditor = lazy(() =>
  import("@/flows/default-construction/frontend/DefaultConstructionForma2ContractEditor").then(
    ({ DefaultConstructionForma2ContractEditor }) => ({ default: DefaultConstructionForma2ContractEditor }),
  ),
);

export function SbStommeDiary(props: Props) {
  return (
    <DiaryPage
      key={`${props.siteId}:${props.previewSnapshot ? "preview" : (props.role ?? "read")}`}
      {...props}
    />
  );
}

function DiaryPage({
  siteId,
  projectName,
  role,
  initialView = "tasks",
  previewSnapshot,
}: Props) {
  const [view, setView] = useState<View>(initialView);
  const cache = useSbStommeProjectCache();
  const load = useCallback(() => getSbStommeDiary(siteId), [siteId]);
  const poll = useCallback(
    ({ snapshot, canManageTeam }: Awaited<ReturnType<typeof getSbStommeDiary>>) =>
      pollSbStommeDiary(siteId, {
        entryCount: snapshot.entries.length,
        entryNumberTotal: snapshot.entries.reduce(
          (sum, entry) => sum + entry.number,
          0,
        ),
        canManageTeam,
      }),
    [siteId],
  );
  const [editing, setEditing] = useState<string | null>();
  const [approving, setApproving] = useState<string | null>(null);
  const client = useSbClient();
  const section = useSbSection("review", editing !== undefined || !!approving);
  const fallback = useSbStommeProjectData(cache.diary, {
    siteId,
    role,
    load,
    poll: view === "team" ? undefined : poll,
    enabled: !previewSnapshot && !section.managed,
  });
  const {data: liveDiary,failed,refreshing,reload,patch} = section.managed ? section : fallback;
  const snapshot = previewSnapshot ?? liveDiary?.snapshot;
  const canManageTeam = !previewSnapshot && !failed && (liveDiary?.canManageTeam ?? Boolean(role));
  const visibleView = view === "team" && !canManageTeam ? "tasks" : view;
  const [actionError, setActionError] = useState("");
  const projectPath = `/dashboard/sites/${siteId}`;

  function openEditor(entryId: string | null) {
    setActionError("");
    setEditing(entryId);
  }

  async function approve(entry: DiaryEntry) {
    if (!entry.revision || approving) return;
    setActionError("");
    setApproving(entry.id);
    try {
      const result = await approveSbStommeDiaryEntry(
        siteId,
        entry.id,
        entry.revision,
      );
      if (!result.ok) {
        setActionError(result.message);
        return;
      }
      patch((current) => ({
        ...current,
        snapshot: {
          ...current.snapshot,
          entries: current.snapshot.entries.map((row) =>
            row.id === entry.id && row.revision === entry.revision
              ? { ...row, status: "approved", revision: result.revision }
              : row,
          ),
        },
      }));
      cache.forma2.invalidate(siteId);
      client?.invalidate("journal", "owner");
    } catch {
      setActionError(
        "Ierakstu neizdevās apstiprināt. Atjaunojiet žurnālu un mēģiniet vēlreiz.",
      );
    } finally {
      setApproving(null);
    }
  }

  return (
    <section
      className="mx-auto max-w-7xl space-y-6 p-4 sm:px-7 sm:py-7"
      data-performance-ready={snapshot ? "sbstomme-diary" : undefined}
    >
      <header className="flex flex-col gap-5 border-b border-teal-900/20 pb-5 dark:border-teal-400/25 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <div className="mb-1.5 flex flex-wrap items-center gap-2">
            <p className="text-xs font-semibold tracking-wide text-teal-800 dark:text-teal-300">
              {snapshot?.projectName ?? projectName ?? "SB Stomme"}
            </p>
            {previewSnapshot ? (
              <span className="rounded-md border bg-muted/40 px-2 py-0.5 text-xs">
                Lokāls priekšskatījums · Lasīšanas režīms
              </span>
            ) : null}
          </div>
          <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">
            Darbu žurnāls
          </h1>
        </div>
        <div className="flex flex-wrap items-center gap-1">
          <fieldset className="flex flex-wrap gap-1">
            <legend className="sr-only">Žurnāla skats</legend>
            {views
              .filter(({ id }) => canManageTeam || id !== "team")
              .map(({ id, title }) => (
                <Button
                  key={id}
                  type="button"
                  variant="ghost"
                  aria-pressed={id === visibleView}
                  className={
                    id === visibleView
                      ? "bg-teal-900 text-white hover:bg-teal-800 hover:text-white dark:bg-teal-200 dark:text-teal-950 dark:hover:bg-teal-100"
                      : "text-muted-foreground"
                  }
                  onClick={() => setView(id)}
                >
                  {title}
                </Button>
              ))}
          </fieldset>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                type="button"
                variant="ghost"
                className="text-muted-foreground"
              >
                Vairāk
                <ChevronDown aria-hidden="true" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem asChild>
                <FimaProjectNavigationLink
                  href={`${projectPath}/${previewSnapshot ? "legacy-diary" : "dashboard"}`}
                >
                  Standarta būvdarbu žurnāls
                </FimaProjectNavigationLink>
              </DropdownMenuItem>
              {previewSnapshot ? (
                <DropdownMenuItem asChild>
                  <a href={`${projectPath}/sbstomme-preview?stop=1`}>
                    Beigt priekšskatījumu
                  </a>
                </DropdownMenuItem>
              ) : null}
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </header>
      {actionError && (
        <div className="flex flex-wrap items-center gap-3">
          <p role="alert" className="text-sm text-destructive">
            {actionError}
          </p>
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => {
              setActionError("");
              reload();
            }}
          >
            Atjaunot žurnālu
          </Button>
        </div>
      )}
      {visibleView === "team" ? (
        <SbStommeAccess siteId={siteId} />
      ) : failed ? (
        <div className="flex flex-wrap items-center gap-3 rounded-md border p-4 text-sm">
          <p role="alert">
            Žurnālu nevar ielādēt. Pārbaudiet projekta piekļuvi.
          </p>
          <Button type="button" size="sm" variant="outline" onClick={reload}>
            Mēģināt vēlreiz
          </Button>
        </div>
      ) : snapshot ? (
        <DiaryContent
          snapshot={snapshot}
          view={visibleView}
          onCreate={canManageTeam ? () => openEditor(null) : undefined}
          addWorkControl={
            canManageTeam && role ? (
              <Suspense fallback={null}>
                <AdditionalWorkEditor
                  siteId={siteId}
                  diaryRole={role}
                  organizationLanguage="lv"
                  projectUnits={snapshot.tasks.map((task) => task.unit)}
                />
              </Suspense>
            ) : undefined
          }
          onRefresh={previewSnapshot ? undefined : reload}
          refreshing={refreshing}
          actions={
            canManageTeam
              ? {
                  approving,
                  onEdit: (entry) => openEditor(entry.id),
                  onApprove: approve,
                }
              : undefined
          }
        />
      ) : (
        <SbStommeLoading view="diary" contentOnly />
      )}
      {canManageTeam && editing !== undefined && (
        <SbStommeDiaryEditor
          key={editing ?? "new"}
          siteId={siteId}
          entryId={editing ?? undefined}
          onClose={() => setEditing(undefined)}
          onSaved={() => {
            if (editing === null) setView("entries");
            setEditing(undefined);
            cache.forma2.invalidate(siteId);
            cache.reportPeople.invalidate(siteId);
            client?.invalidate("journal", "owner", "filters", "media");
            cache.gallery.invalidate(siteId);
            reload();
          }}
        />
      )}
    </section>
  );
}

function DiaryContent({
  snapshot,
  view,
  actions,
  onCreate,
  addWorkControl,
  onRefresh,
  refreshing,
}: {
  snapshot: DiarySnapshot;
  view: "tasks" | "entries";
  actions?: DiaryEntryActions;
  onCreate?: () => void;
  addWorkControl?: ReactNode;
  onRefresh?: () => void;
  refreshing: boolean;
}) {
  const [period, setPeriod] = useState<DiaryPeriod>(allDates);
  const [taskFilter, setTaskFilter] = useState("");
  const [openTask, setOpenTask] = useState<string | null>(null);
  const entries = useMemo(
    () => entriesInPeriod(snapshot.entries, period),
    [snapshot.entries, period],
  );
  const tasksById = useMemo(
    () => new Map(snapshot.tasks.map((task) => [task.id, task])),
    [snapshot.tasks],
  );
  const taskSummaries = useMemo(
    () => summarizeDiaryTasks(snapshot.tasks, entries),
    [snapshot.tasks, entries],
  );
  const historicalCount = entries.filter(
    (entry) => entry.status === "historical" && entry.minutes !== null,
  ).length;
  const unlinkedCount = entries.filter((entry) => entry.taskId === null).length;
  const filtered =
    taskFilter === ""
      ? entries
      : entries.filter((entry) =>
          taskFilter === "unlinked"
            ? entry.taskId === null
            : entry.taskId === taskFilter,
        );

  const tableActions = (onRefresh || onCreate) && (
    <div className="flex flex-wrap items-center gap-2">
      {onRefresh && (
        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={refreshing}
          onClick={onRefresh}
        >
          <RefreshCw
            aria-hidden="true"
            className={refreshing ? "motion-safe:animate-spin" : undefined}
          />
          Atjaunot ierakstus
        </Button>
      )}
      {addWorkControl}
      {onCreate && (
        <Button type="button" size="sm" onClick={onCreate}>
          <Plus aria-hidden="true" />
          Jauns ieraksts
        </Button>
      )}
    </div>
  );

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end gap-x-4 gap-y-3">
        <label className="grid gap-1 text-xs font-medium">
          <span>No datuma</span>
          <input
            type="date"
            className={fieldClass}
            value={period.from}
            max={period.through || undefined}
            onChange={(event) => {
              const from = event.target.value;
              setPeriod((current) => ({
                ...current,
                from,
                through:
                  current.through && current.through < from
                    ? from
                    : current.through,
              }));
            }}
          />
        </label>
        <label className="grid gap-1 text-xs font-medium">
          <span>Līdz datumam</span>
          <input
            type="date"
            className={fieldClass}
            value={period.through}
            min={period.from || undefined}
            onChange={(event) => {
              const through = event.target.value;
              setPeriod((current) => ({
                ...current,
                through,
                from:
                  through && current.from > through ? through : current.from,
              }));
            }}
          />
        </label>
        <Button
          type="button"
          variant="ghost"
          aria-pressed={!period.from && !period.through}
          onClick={() => setPeriod(allDates)}
        >
          Viss periods
        </Button>
      </div>

      <dl className="grid grid-cols-2 overflow-hidden rounded-lg border sm:grid-cols-4">
        <Metric
          label="Apstiprinātais laiks"
          value={formatDuration(sumEntryMinutes(entries, "approved"))}
        />
        <Metric
          label="Gaida apstiprinājumu"
          value={formatDuration(sumEntryMinutes(entries, "pending"))}
        />
        <Metric label="Vēsturiskie ilgumi" value={String(historicalCount)} />
        <Metric label="Ieraksti bez Forma 2" value={String(unlinkedCount)} />
      </dl>

      {view === "tasks" ? (
        <div className="overflow-hidden rounded-lg border">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b bg-muted/35 px-4 py-3.5">
            <div>
              <h2 className="font-semibold">
                Forma 2 darbi{" "}
                <span className="ml-1 font-mono text-sm font-normal text-muted-foreground">
                  ({taskSummaries.length})
                </span>
              </h2>
              <p className="mt-1 text-xs text-muted-foreground">
                Salīdzinājums ar normu izmanto apstiprinātus ierakstus ar
                salīdzināmu apjomu.
              </p>
            </div>
            {tableActions}
          </div>
          {taskSummaries.length ? (
            <ul className="divide-y">
              {taskSummaries.map((task, index) => (
                <TaskRow
                  key={task.id}
                  task={task}
                  tasksById={tasksById}
                  panelId={`sb-task-${index}`}
                  open={openTask === task.id}
                  actions={actions}
                  onToggle={() =>
                    setOpenTask((current) =>
                      current === task.id ? null : task.id,
                    )
                  }
                />
              ))}
            </ul>
          ) : (
            <p className="p-6 text-sm text-muted-foreground">
              Projektam vēl nav darba pozīciju. Pievienojiet Forma 2, lai
              grupētu ierakstus pa darbiem.
            </p>
          )}
        </div>
      ) : (
        <div className="overflow-hidden rounded-lg border">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b bg-muted/35 px-4 py-3">
            <h2 className="font-semibold">
              Darbu ieraksti{" "}
              <span className="ml-1 font-mono text-sm font-normal text-muted-foreground">
                ({filtered.length})
              </span>
            </h2>
            <label className="grid max-w-full gap-1 text-xs font-medium">
              <span>Forma 2 pozīcija</span>
              <select
                value={taskFilter}
                className={fieldClass}
                onChange={(event) => setTaskFilter(event.target.value)}
              >
                <option value="">Visi ieraksti</option>
                <option value="unlinked">Bez Forma 2 pozīcijas</option>
                {snapshot.tasks.map((task) => (
                  <option key={task.id} value={task.id}>
                    {task.code && `${task.code} · `}
                    {task.name}
                  </option>
                ))}
              </select>
            </label>
            {tableActions}
          </div>
          <SbStommeDiaryEntries
            key={taskFilter}
            entries={filtered}
            showWork
            tasks={tasksById}
            actions={actions}
          />
        </div>
      )}
      {historicalCount > 0 && (
        <p className="text-xs leading-relaxed text-muted-foreground">
          Vēsturiskos ilgumus var apskatīt pie sākotnējiem ierakstiem.
        </p>
      )}
    </div>
  );
}

function Metric({ label, value }: { label: string; value: string }) {
  return (
    <div className="border-r border-b px-4 py-3.5 even:border-r-0 nth-[n+3]:border-b-0 sm:border-b-0 sm:even:border-r sm:last:border-r-0">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="mt-1 font-mono text-lg font-semibold tracking-tight text-teal-900 dark:text-teal-200">
        {value}
      </dd>
    </div>
  );
}

function TaskRow({
  task,
  tasksById,
  panelId,
  open,
  onToggle,
  actions,
}: {
  task: TaskSummary;
  tasksById: Map<string, DiaryTask>;
  panelId: string;
  open: boolean;
  onToggle: () => void;
  actions?: DiaryEntryActions;
}) {
  const planned =
    task.plannedQuantity === null || task.hoursPerUnit === null
      ? null
      : task.plannedQuantity * task.hoursPerUnit * 60;
  const quantityBudget = task.quantityBudget;

  return (
    <li>
      <button
        type="button"
        aria-expanded={open}
        aria-controls={panelId}
        onClick={onToggle}
        className="grid w-full grid-cols-2 items-center gap-x-4 gap-y-3 px-4 py-3.5 text-left hover:bg-muted/25 focus-visible:outline-2 focus-visible:outline-inset focus-visible:outline-teal-700 sm:grid-cols-[minmax(12rem,1.3fr)_minmax(7rem,.7fr)_minmax(8rem,.8fr)_minmax(8rem,1fr)]"
      >
        <span className="col-span-2 flex min-w-0 items-center gap-3 sm:col-span-1">
          <span
            aria-hidden="true"
            className={`size-2 shrink-0 border-r-2 border-b-2 border-teal-800 dark:border-teal-300 ${open ? "rotate-45 -translate-y-0.5" : "-rotate-45"}`}
          />
          <span className="min-w-0">
            {task.code && (
              <span className="mb-0.5 block font-mono text-xs font-medium text-teal-800 dark:text-teal-300">
                {task.code}
              </span>
            )}
            <span className="block text-sm leading-tight font-semibold">
              {task.name}
            </span>
            <span className="mt-1 block text-xs text-muted-foreground">
              {task.entries.length} ier.{" "}
              {task.historicalEntries > 0 &&
                `· ${task.historicalEntries} vēsturiski`}
            </span>
            {quantityBudget && quantityBudget.status !== "available" && (
              <span className="mt-1 block text-xs font-medium text-red-700 dark:text-red-300">
                {quantityBudget.status === "over"
                  ? `Apjoms pārsniegts par ${formatAmount(quantityBudget.over, task.unit)}`
                  : quantityBudget.status === "full"
                    ? "Apjoma limits sasniegts"
                    : `Tuvojas limits · atlikums ${formatAmount(quantityBudget.remaining, task.unit)}`}
              </span>
            )}
          </span>
        </span>
        <span className="pl-5 sm:pl-0">
          <span className="block text-xs text-muted-foreground">
            Apstiprināts
          </span>
          <span className="font-mono text-sm font-semibold tabular-nums">
            {formatDuration(task.approvedMinutes)}
          </span>
        </span>
        <span>
          <span className="block text-xs text-muted-foreground">
            Forma 2 norma
          </span>
          <span className="font-mono text-sm tabular-nums">
            {formatAmount(
              task.hoursPerUnit,
              task.unit ? `h/${task.unit}` : null,
            )}
          </span>
        </span>
        <span className="col-span-2 pl-5 sm:col-span-1 sm:pl-0">
          {task.measured ? (
            <HoursComparison measured={task.measured} />
          ) : (
            <>
              <span className="block text-xs text-muted-foreground">
                Plānots visam darbam
              </span>
              <span className="font-mono text-sm tabular-nums">
                {formatDuration(planned)}
              </span>
            </>
          )}
        </span>
      </button>
      <div id={panelId} hidden={!open}>
        {open && (
          <div className="border-t bg-muted/20">
            <div className="flex flex-wrap gap-x-4 gap-y-1 px-4 py-3 text-xs text-muted-foreground">
              <span>
                Plānotais apjoms {formatAmount(task.plannedQuantity, task.unit)}
              </span>
              <span>Plānotais laiks {formatDuration(planned)}</span>
              {task.pendingMinutes !== null && (
                <span>
                  Gaida apstiprinājumu {formatDuration(task.pendingMinutes)}
                </span>
              )}
              {task.measured && (
                <span>
                  Salīdzināmais apjoms{" "}
                  {formatAmount(task.measured.quantity, task.unit)} no{" "}
                  {task.measured.entryCount} ier.
                </span>
              )}
            </div>
            <SbStommeDiaryEntries
              entries={task.entries}
              showWork={false}
              tasks={tasksById}
              actions={actions}
            />
          </div>
        )}
      </div>
    </li>
  );
}

function HoursComparison({
  measured,
}: {
  measured: NonNullable<TaskSummary["measured"]>;
}) {
  const maximum = Math.max(measured.minutes, measured.normMinutes);
  const actual = (measured.minutes / maximum) * 100;
  const target = (measured.normMinutes / maximum) * 100;
  const delta = Math.round(measured.minutes - measured.normMinutes);
  const deltaLabel =
    delta === 0
      ? "Atbilst normai"
      : `${delta < 0 ? "−" : "+"}${formatDuration(Math.abs(delta))}`;

  return (
    <span className="block space-y-1.5">
      <span className="block text-xs font-medium text-muted-foreground">
        Fakts un norma
      </span>
      <span
        aria-hidden="true"
        className="relative block h-2 rounded-full bg-muted"
      >
        <span
          style={{ width: `${actual}%` }}
          className={`absolute inset-y-0 left-0 rounded-full ${delta > 0 ? "bg-amber-600 dark:bg-amber-400" : "bg-teal-700 dark:bg-teal-400"}`}
        />
        <span
          style={{ left: `${target}%` }}
          className="absolute -top-0.5 h-3 w-0.5 -translate-x-1/2 rounded bg-foreground"
        />
      </span>
      <span className="block text-xs tabular-nums text-muted-foreground">
        {formatDuration(measured.minutes)} /{" "}
        {formatDuration(measured.normMinutes)}{" "}
        <strong
          className={
            delta > 0
              ? "text-amber-900 dark:text-amber-300"
              : "text-teal-900 dark:text-teal-200"
          }
        >
          {deltaLabel}
        </strong>
      </span>
    </span>
  );
}
