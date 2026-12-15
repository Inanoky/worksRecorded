"use client";

import { CheckCircle2, HardHat, RefreshCw } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import {
  getSbStommeTeam,
  setSbStommeMember,
  setSbStommeWorkerLanguage,
} from "@/server/actions/sbstomme-access";
import { roleNames } from "./permissions";
import { workerLanguage, workerLanguageLabels } from "./whatsapp-language";

type Team = Awaited<ReturnType<typeof getSbStommeTeam>>;

export function SbStommeAccess({ siteId }: { siteId: string }) {
  return <AccessRoster key={siteId} siteId={siteId} />;
}

function AccessRoster({ siteId }: { siteId: string }) {
  const [team, setTeam] = useState<Team>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const refresh = useCallback(async () => {
    setBusy(true);
    setError("");
    try {
      setTeam(await getSbStommeTeam(siteId));
    } catch {
      setTeam(undefined);
      setError(
        "Neizdevās ielādēt komandu. Pārbaudiet savu piekļuvi projektam.",
      );
    } finally {
      setBusy(false);
    }
  }, [siteId]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  async function change(save: () => Promise<void>) {
    setBusy(true);
    setError("");
    try {
      await save();
      await refresh();
    } catch {
      setError(
        "Neizdevās saglabāt izmaiņas. Atjaunojiet sarakstu un mēģiniet vēlreiz.",
      );
      setBusy(false);
    }
  }

  return (
    <section
      className="mx-auto max-w-4xl space-y-7 px-4 py-8 text-sm"
      aria-busy={busy}
    >
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <div className="mb-1 flex items-center gap-2 text-xs font-medium text-muted-foreground">
            <HardHat size={17} /> SB Stomme{" "}
            {team && `· ${roleNames[team.actor.role]}`}
          </div>
          <h1 className="text-2xl font-semibold tracking-tight">
            Projekta piekļuve
          </h1>
        </div>
        <Button size="sm" variant="outline" disabled={busy} onClick={refresh}>
          <RefreshCw className={busy ? "motion-safe:animate-spin" : ""} />{" "}
          Atjaunot
        </Button>
      </header>
      <p className="flex items-stretch gap-3 rounded-md bg-amber-50 pr-4 text-amber-950 dark:bg-amber-950 dark:text-amber-100">
        <span className="w-2 shrink-0 rounded-l-md bg-[repeating-linear-gradient(-45deg,#fbbf24_0_6px,#78350f_6px_12px)]" />
        <span className="py-3">
          <strong>Izmēģinājums.</strong> Apstiprināta darbinieka WhatsApp
          atskaite nonāk darbu žurnālā ar statusu «Gaida apstiprinājumu».
        </span>
      </p>
      {error && (
        <p role="alert" className="text-destructive">
          {error}
        </p>
      )}
      {!team && !error && <output>Ielādē komandu…</output>}
      {team && (
        <>
          <div>
            <h2 className="text-base font-semibold">Darbinieki · WhatsApp</h2>
            <p className="mb-3 text-muted-foreground">
              Pirms apstiprināšanas pārbaudiet tālruņa numuru. Darbiniekus
              projektam pievieno{" "}
              <Link
                href="/dashboard/settings"
                className="underline underline-offset-2"
              >
                organizācijas iestatījumos
              </Link>
              .
            </p>
            <ul className="divide-y rounded-lg border">
              {!team.workers.length && (
                <li className="p-5 text-muted-foreground">
                  Projektam vēl nav piesaistīts neviens darbinieks.
                </li>
              )}
              {team.workers.map((worker) => (
                <li
                  key={worker.id}
                  className="flex flex-wrap items-center justify-between gap-3 p-4"
                >
                  <div className="min-w-40 flex-1">
                    <div className="font-medium">{worker.name}</div>
                    <span className="font-mono text-xs text-muted-foreground">
                      {worker.phone || "Trūkst tālruņa numura"}
                    </span>
                  </div>
                  {worker.approvedAt ? (
                    <span className="flex items-center gap-1 text-xs text-emerald-700 dark:text-emerald-300">
                      <CheckCircle2 size={14} /> Apstiprināts{" "}
                      {worker.approvedAt.toLocaleDateString("lv-LV")}
                    </span>
                  ) : (
                    <span className="text-xs text-muted-foreground">
                      Nav apstiprināts
                    </span>
                  )}
                  <label className="flex items-center gap-2 text-xs">
                    WhatsApp valoda
                    <select
                      className="rounded-md border bg-background px-2 py-1.5"
                      aria-label={`WhatsApp valoda · ${worker.name}`}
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
                    {worker.approvedAt ? "Atsaukt piekļuvi" : "Apstiprināt"}
                  </Button>
                </li>
              ))}
            </ul>
          </div>
          {team.actor.role === "project_manager" && (
            <div>
              <h2 className="text-base font-semibold">Vadītāji · tīmeklis</h2>
              <p className="mb-3 text-muted-foreground">
                Darbu vadītājs apstiprina darbiniekus. Projekta vadītājs arī
                piešķir vadītāju lomas.
              </p>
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
                      <span>{roleNames[team.actor.role]} · Jūs</span>
                    ) : (
                      <select
                        className="rounded-md border bg-background px-3 py-2"
                        aria-label={`Loma projektā · ${user.name}`}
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
                        <option value="">Bez piekļuves</option>
                        <option value="foreman">{roleNames.foreman}</option>
                        <option value="project_manager">
                          {roleNames.project_manager}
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
