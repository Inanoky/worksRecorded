"use client";

import { CheckCircle2, HardHat, RefreshCw } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { useWorkspaceVisible } from "@/components/projects/WorkspaceActivity";
import { Button } from "@/components/ui/button";
import { normalizeOrganizationLanguage } from "@/lib/dashboard-i18n";
import {
  getSbStommeTeam,
  setSbStommeMember,
  setSbStommeWorkerLanguage,
} from "@/server/actions/sbstomme-access";
import { setSbStommeInspectionWorkers } from "@/server/actions/sbstomme-inspections";
import { roleNames } from "./permissions";
import { useSbStommeProjectCache } from "./SbStommeProjectCache";
import { workerLanguage, workerLanguageLabels } from "./whatsapp-language";

type Team = Awaited<ReturnType<typeof getSbStommeTeam>>;

const messages = {
  lv: {
    team: "Komanda",
    projectAccess: "Projekta piekļuve",
    refresh: "Atjaunot",
    loadError: "Neizdevās ielādēt komandu. Pārbaudiet savu piekļuvi projektam.",
    saveError:
      "Neizdevās saglabāt izmaiņas. Atjaunojiet sarakstu un mēģiniet vēlreiz.",
    loading: "Ielādē komandu…",
    workers: "Darbinieki · WhatsApp",
    workersHint:
      "Pirms apstiprināšanas pārbaudiet tālruņa numuru. Darbiniekus pievieno",
    organizationSettings: "organizācijas iestatījumos",
    noWorkers: "Projektam vēl nav piesaistīts neviens darbinieks.",
    missingPhone: "Trūkst tālruņa numura",
    approved: "Apstiprināts",
    awaitingApproval: "Nav apstiprināts",
    whatsappLanguage: "WhatsApp valoda",
    revoke: "Atsaukt piekļuvi",
    approve: "Apstiprināt",
    inspection: "Pieņemšanas kontrole",
    inspector: "darbinieks",
    noInspector: "Nav norīkots",
    assignInspectors: "Saglabāt norīkojumu",
    inspectionHint: "Pieņemšanas kontrolei var norīkot līdz diviem apstiprinātiem darbiniekiem ar tālruņa numuru.",
    managers: "Vadītāji · tīmeklis",
    managersHint:
      "Darbu vadītājs apstiprina darbiniekus. Projekta vadītājs arī piešķir vadītāju lomas.",
    you: "Jūs",
    projectRole: "Loma projektā",
    noAccess: "Bez piekļuves",
    roles: roleNames,
  },
  en: {
    team: "Team",
    projectAccess: "Project access",
    refresh: "Refresh",
    loadError: "Could not load the team. Check your project access.",
    saveError: "Could not save your changes. Refresh the list and try again.",
    loading: "Loading team…",
    workers: "Workers · WhatsApp",
    workersHint: "Check the phone number before approving. Add workers in",
    organizationSettings: "organization settings",
    noWorkers: "No workers have been assigned to this project yet.",
    missingPhone: "Missing phone number",
    approved: "Approved",
    awaitingApproval: "Not approved",
    whatsappLanguage: "WhatsApp language",
    revoke: "Revoke access",
    approve: "Approve",
    inspection: "Acceptance checks",
    inspector: "worker",
    noInspector: "Not assigned",
    assignInspectors: "Save assignments",
    inspectionHint: "Assign up to two approved workers with a phone number to acceptance checks.",
    managers: "Managers · Web",
    managersHint:
      "Site managers approve workers. Project managers can also assign management roles.",
    you: "You",
    projectRole: "Project role",
    noAccess: "No access",
    roles: {
      worker: "Worker",
      foreman: "Site manager",
      project_manager: "Project manager",
    },
  },
} as const;

type AccessProps = {
  siteId: string;
  organizationLanguage?: string | null;
  inSettings?: boolean;
};

export function SbStommeAccess(props: AccessProps) {
  return <AccessRoster key={props.siteId} {...props} />;
}

function AccessRoster({
  siteId,
  organizationLanguage = "lv",
  inSettings = false,
}: AccessProps) {
  const language = normalizeOrganizationLanguage(organizationLanguage);
  const t = messages[language];
  const visible = useWorkspaceVisible();
  const { inspections, reportPeople } = useSbStommeProjectCache();
  const Title = inSettings ? "h2" : "h1";
  const GroupTitle = inSettings ? "h3" : "h2";
  const [team, setTeam] = useState<Team>();
  const eligibleInspectors = team?.workers.filter(worker => worker.approvedAt && worker.phone) ?? [];
  const assignedInspectors = eligibleInspectors.filter(worker => worker.canSubmitInspection);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const loadSequence = useRef(0);
  const refresh = useCallback(async () => {
    const sequence = ++loadSequence.current;
    setBusy(true);
    setError("");
    try {
      const current = await getSbStommeTeam(siteId);
      if (sequence === loadSequence.current) setTeam(current);
    } catch {
      if (sequence !== loadSequence.current) return;
      setTeam(undefined);
      setError(t.loadError);
    } finally {
      if (sequence === loadSequence.current) setBusy(false);
    }
  }, [siteId, t.loadError]);

  useEffect(() => {
    if (visible) void refresh();
  }, [refresh, visible]);

  async function change(save: () => Promise<void>) {
    setBusy(true);
    setError("");
    try {
      await save();
      inspections.invalidate(siteId);
      reportPeople.invalidate(siteId);
      await refresh();
    } catch {
      setError(t.saveError);
      setBusy(false);
    }
  }

  return (
    <section
      className={
        inSettings
          ? "space-y-6 px-4 text-sm sm:px-6"
          : "mx-auto max-w-4xl space-y-7 px-4 py-8 text-sm"
      }
      aria-busy={busy}
    >
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <div className="mb-1 flex items-center gap-2 text-xs font-medium text-muted-foreground">
            <HardHat size={17} /> SB Stomme{" "}
            {team && `· ${t.roles[team.actor.role]}`}
          </div>
          <Title className="text-2xl font-semibold tracking-tight">
            {inSettings ? t.team : t.projectAccess}
          </Title>
        </div>
        <Button size="sm" variant="outline" disabled={busy} onClick={refresh}>
          <RefreshCw className={busy ? "motion-safe:animate-spin" : ""} />{" "}
          {t.refresh}
        </Button>
      </header>
      {error && (
        <p role="alert" className="text-destructive">
          {error}
        </p>
      )}
      {!team && !error && <output>{t.loading}</output>}
      {team && (
        <>
          <div>
            <GroupTitle className="text-base font-semibold">
              {t.workers}
            </GroupTitle>
            <p className="mb-3 text-muted-foreground">
              {t.workersHint}{" "}
              <Link
                href="/dashboard/settings"
                className="underline underline-offset-2"
              >
                {t.organizationSettings}
              </Link>
              .
            </p>
            <ul className="divide-y rounded-lg border">
              {!team.workers.length && (
                <li className="p-5 text-muted-foreground">{t.noWorkers}</li>
              )}
              {team.workers.map((worker) => (
                <li
                  key={worker.id}
                  className="flex flex-wrap items-center justify-between gap-3 p-4"
                >
                  <div className="min-w-40 flex-1">
                    <div className="font-medium">{worker.name}</div>
                    <span className="font-mono text-xs text-muted-foreground">
                      {worker.phone || t.missingPhone}
                    </span>
                  </div>
                  {worker.approvedAt ? (
                    <span className="flex items-center gap-1 text-xs text-emerald-700 dark:text-emerald-300">
                      <CheckCircle2 size={14} /> {t.approved}{" "}
                      {worker.approvedAt.toLocaleDateString(
                        language === "lv" ? "lv-LV" : "en-GB",
                      )}
                    </span>
                  ) : (
                    <span className="text-xs text-muted-foreground">
                      {t.awaitingApproval}
                    </span>
                  )}
                  <label className="flex items-center gap-2 text-xs">
                    {t.whatsappLanguage}
                    <select
                      className="rounded-md border bg-background px-2 py-1.5"
                      aria-label={`${t.whatsappLanguage} · ${worker.name}`}
                      disabled={busy}
                      value={worker.whatsappLanguage}
                      onChange={(event) => {
                        const language = workerLanguage(event.target.value);
                        void change(() =>
                          setSbStommeWorkerLanguage(
                            siteId,
                            worker.id,
                            language,
                          ),
                        );
                      }}
                    >
                      {Object.entries(workerLanguageLabels).map(
                        ([id, label]) => (
                          <option key={id} value={id}>
                            {label}
                          </option>
                        ),
                      )}
                    </select>
                  </label>
                  <Button
                    size="sm"
                    variant={worker.approvedAt ? "outline" : "default"}
                    disabled={busy || (!worker.approvedAt && !worker.phone)}
                    onClick={() =>
                      change(() =>
                        setSbStommeMember(siteId, {
                          kind: "worker",
                          id: worker.id,
                          role: worker.approvedAt ? null : "worker",
                        }),
                      )
                    }
                  >
                    {worker.approvedAt ? t.revoke : t.approve}
                  </Button>
                </li>
              ))}
            </ul>
            <details className="mt-4 rounded-lg border bg-card px-4 py-3">
              <summary className="cursor-pointer font-medium">
                {t.inspection} ({assignedInspectors.length}/2)
              </summary>
              <p className="mt-2 text-muted-foreground">{t.inspectionHint}</p>
              {eligibleInspectors.length > 0 && (
                <form
                  key={assignedInspectors.map(({ id }) => id).join(":")}
                  action={async (input) => change(() => setSbStommeInspectionWorkers(siteId, input))}
                  className="mt-3 flex flex-wrap items-end gap-3"
                >
                  {[0, 1].map((index) => (
                    <label key={index} className="grid gap-1">
                      {index + 1}. {t.inspector}
                      <select name="inspector" defaultValue={assignedInspectors[index]?.id ?? ""} disabled={busy} className="h-9 min-w-40 rounded-md border bg-background px-2">
                        <option value="">{t.noInspector}</option>
                        {eligibleInspectors.map(worker => <option key={worker.id} value={worker.id}>{worker.name}</option>)}
                      </select>
                    </label>
                  ))}
                  <Button type="submit" size="sm" disabled={busy}>{t.assignInspectors}</Button>
                </form>
              )}
            </details>
          </div>
          {team.actor.role === "project_manager" && (
            <div>
              <GroupTitle className="text-base font-semibold">
                {t.managers}
              </GroupTitle>
              <p className="mb-3 text-muted-foreground">{t.managersHint}</p>
              <ul className="divide-y rounded-lg border">
                {team.users.map((user) => (
                  <li
                    key={user.id}
                    className="flex flex-wrap items-center justify-between gap-3 p-4"
                  >
                    <div className="min-w-0 break-words">
                      <div className="font-medium">{user.name}</div>
                      <span className="text-xs text-muted-foreground">
                        {user.email}
                      </span>
                    </div>
                    {user.id === team.actor.userId ? (
                      <span>
                        {t.roles[team.actor.role]} · {t.you}
                      </span>
                    ) : (
                      <select
                        className="rounded-md border bg-background px-3 py-2"
                        aria-label={`${t.projectRole} · ${user.name}`}
                        disabled={busy}
                        value={user.role ?? ""}
                        onChange={(event) => {
                          const role = event.target.value;
                          void change(() =>
                            setSbStommeMember(siteId, {
                              kind: "user",
                              id: user.id,
                              role:
                                role === "foreman" || role === "project_manager"
                                  ? role
                                  : null,
                            }),
                          );
                        }}
                      >
                        <option value="">{t.noAccess}</option>
                        <option value="foreman">{t.roles.foreman}</option>
                        <option value="project_manager">
                          {t.roles.project_manager}
                        </option>
                      </select>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </>
      )}
    </section>
  );
}
