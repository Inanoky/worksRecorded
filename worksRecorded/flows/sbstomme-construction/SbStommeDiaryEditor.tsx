"use client";

import Link from "next/link";
import { type FormEvent, useEffect, useId, useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { WEATHER_LOCATION_ANCHOR } from "@/lib/site-diary/site-day-weather";
import {
  getSbStommeDiaryEditor,
  getSbStommeDiaryWeather,
  saveSbStommeDiaryEntry,
} from "@/server/actions/sbstomme-diary";

type Editor = Awaited<ReturnType<typeof getSbStommeDiaryEditor>>;
type Draft = {
  date: string;
  workId: string;
  location: string;
  hours: string;
  minutes: string;
  amount: string;
  unit: string;
  weather: string;
  comments: string;
};

const selectClass =
  "h-9 min-w-0 rounded-md border bg-background px-2.5 text-sm focus-visible:outline-2 focus-visible:outline-offset-2";

export function SbStommeDiaryEditor({
  siteId,
  entryId,
  onClose,
  onRestoreFocus,
  onSaved,
}: {
  siteId: string;
  entryId?: string;
  onClose: () => void;
  onRestoreFocus?: () => void;
  onSaved: () => void;
}) {
  const [editor, setEditor] = useState<Editor>();
  const [draft, setDraft] = useState<Draft>();
  const [error, setError] = useState("");
  const [weatherError, setWeatherError] = useState("");
  const [needsWeatherLocation, setNeedsWeatherLocation] = useState(false);
  const [saving, setSaving] = useState(false);
  const [loadingWeather, setLoadingWeather] = useState(false);
  const fieldId = useId();
  const locationsId = `${fieldId}-locations`;

  useEffect(() => {
    let active = true;
    void getSbStommeDiaryEditor(siteId, entryId)
      .then((data) => {
        if (!active) return;
        const { entry, today } = data;
        const duration = entry?.minutes ?? 0;
        setEditor(data);
        setDraft({
          date: entry?.date ?? today,
          workId: entry?.workId ?? "",
          location: entry?.location ?? "",
          hours: String(Math.floor(duration / 60)),
          minutes: String(duration % 60),
          amount: entry?.amount ?? "",
          unit: entry?.unit ?? "",
          weather: entry?.weather ?? "",
          comments: entry?.comments ?? "",
        });
      })
      .catch(() => {
        if (active)
          setError(
            "Ieraksta formu nevar ielādēt. Pārbaudiet projekta piekļuvi.",
          );
      });
    return () => {
      active = false;
    };
  }, [siteId, entryId]);

  function change(field: keyof Draft, value: string) {
    setDraft((current) => current && { ...current, [field]: value });
  }

  async function loadWeather() {
    if (!draft?.date) return;
    setWeatherError("");
    setLoadingWeather(true);
    try {
      const result = await getSbStommeDiaryWeather(siteId, draft.date);
      if (result.ok) change("weather", result.weather);
      else if ("needsLocation" in result) setNeedsWeatherLocation(true);
      else setWeatherError(result.message);
    } catch {
      setWeatherError(
        "Laikapstākļus nevar ielasīt. Varat tos ievadīt ar roku.",
      );
    } finally {
      setLoadingWeather(false);
    }
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!draft || !editor || saving) return;
    const { hours, minutes, ...values } = draft;
    setError("");
    setSaving(true);
    try {
      const result = await saveSbStommeDiaryEntry(siteId, {
        ...values,
        minutes: Number(hours) * 60 + Number(minutes),
        entryId,
        revision: editor.entry?.revision,
        requestId: editor.requestId,
      });
      if (result.ok) onSaved();
      else setError(result.message);
    } catch {
      setError(
        "Ierakstu neizdevās saglabāt. Atjaunojiet žurnālu un mēģiniet vēlreiz.",
      );
    } finally {
      setSaving(false);
    }
  }

  const chosen = editor?.works.find((work) => work.id === draft?.workId);
  const missingWeatherLocation =
    editor?.hasWeatherLocation === false || needsWeatherLocation;
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !saving) onClose();
      }}
    >
      <DialogContent
        className="max-h-[90dvh] overflow-y-auto sm:max-w-2xl"
        onCloseAutoFocus={(event) => {
          if (!onRestoreFocus) return;
          event.preventDefault();
          onRestoreFocus();
        }}
      >
        <DialogHeader>
          <DialogTitle>
            {entryId ? "Labot darba ierakstu" : "Jauns darba ieraksts"}
          </DialogTitle>
          <DialogDescription>
            {entryId
              ? "Pēc labojuma ieraksts atkal gaidīs apstiprinājumu."
              : "Norādiet paveikto darbu un savu nostrādāto laiku."}
          </DialogDescription>
        </DialogHeader>
        {error && (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        )}
        {editor && draft ? (
          <form onSubmit={save} className="grid gap-4">
            <fieldset disabled={saving} className="grid gap-4">
              <div className="grid gap-3 sm:grid-cols-2">
                <label
                  htmlFor={`${fieldId}-date`}
                  className="grid gap-1.5 text-sm"
                >
                  Darba datums
                  <Input
                    id={`${fieldId}-date`}
                    type="date"
                    required
                    value={draft.date}
                    disabled={loadingWeather}
                    onChange={(event) => change("date", event.target.value)}
                  />
                </label>
                <label
                  htmlFor={`${fieldId}-location`}
                  className="grid gap-1.5 text-sm"
                >
                  Darba vieta
                  <Input
                    id={`${fieldId}-location`}
                    list={locationsId}
                    maxLength={250}
                    value={draft.location}
                    onChange={(event) => change("location", event.target.value)}
                  />
                  <datalist id={locationsId}>
                    {editor.locations.map((location) => (
                      <option key={location} value={location} />
                    ))}
                  </datalist>
                </label>
              </div>
              <label className="grid gap-1.5 text-sm">
                Darbs
                <select
                  required
                  className={selectClass}
                  value={draft.workId}
                  onChange={(event) => {
                    const workId = event.target.value;
                    const work = editor.works.find(({ id }) => id === workId);
                    setDraft({
                      ...draft,
                      workId,
                      unit:
                        work?.unit ??
                        (workId === "current"
                          ? (editor.entry?.unit ?? "")
                          : ""),
                    });
                  }}
                >
                  <option value="">Izvēlieties darbu</option>
                  {editor.entry && (
                    <option value="current">{editor.entry.currentWork}</option>
                  )}
                  {(
                    [
                      ["forma2", "Forma 2"],
                      ["additional", "Papildu darbi"],
                      ["default", "Noklusējuma darbi"],
                    ] as const
                  ).map(([kind, label]) => {
                    const works = editor.works.filter(
                      (work) =>
                        (work.additionalWork ? "additional" : work.kind) ===
                        kind,
                    );
                    return works.length ? (
                      <optgroup key={kind} label={label}>
                        {works.map((work) => (
                          <option key={work.id} value={work.id}>
                            {work.label}
                          </option>
                        ))}
                      </optgroup>
                    ) : null;
                  })}
                </select>
              </label>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                <label
                  htmlFor={`${fieldId}-hours`}
                  className="grid gap-1.5 text-sm"
                >
                  Stundas
                  <Input
                    id={`${fieldId}-hours`}
                    type="number"
                    min="0"
                    max="24"
                    step="1"
                    required
                    value={draft.hours}
                    onChange={(event) => change("hours", event.target.value)}
                  />
                </label>
                <label
                  htmlFor={`${fieldId}-minutes`}
                  className="grid gap-1.5 text-sm"
                >
                  Minūtes
                  <Input
                    id={`${fieldId}-minutes`}
                    type="number"
                    min="0"
                    max="59"
                    step="1"
                    required
                    value={draft.minutes}
                    onChange={(event) => change("minutes", event.target.value)}
                  />
                </label>
                <label
                  htmlFor={`${fieldId}-amount`}
                  className="grid gap-1.5 text-sm"
                >
                  Apjoms
                  <Input
                    id={`${fieldId}-amount`}
                    inputMode="decimal"
                    maxLength={13}
                    value={draft.amount}
                    onChange={(event) => change("amount", event.target.value)}
                  />
                </label>
                <label
                  htmlFor={`${fieldId}-unit`}
                  className="grid gap-1.5 text-sm"
                >
                  Mērvienība
                  {chosen?.kind === "forma2" &&
                  chosen.unit &&
                  chosen.unit !== "%" ? (
                    <select
                      id={`${fieldId}-unit`}
                      className={selectClass}
                      value={draft.unit}
                      onChange={(event) => change("unit", event.target.value)}
                    >
                      <option value={chosen.unit}>{chosen.unit}</option>
                      {(!chosen.additionalWork || (chosen.cap ?? 0) > 0) && (
                        <option value="%">%</option>
                      )}
                    </select>
                  ) : (
                    <Input
                      id={`${fieldId}-unit`}
                      maxLength={40}
                      disabled={!draft.workId}
                      value={draft.unit}
                      onChange={(event) => change("unit", event.target.value)}
                    />
                  )}
                </label>
              </div>
              <label
                htmlFor={`${fieldId}-comments`}
                className="grid gap-1.5 text-sm"
              >
                Komentāri
                <Textarea
                  id={`${fieldId}-comments`}
                  rows={2}
                  maxLength={4000}
                  value={draft.comments}
                  onChange={(event) => change("comments", event.target.value)}
                />
              </label>
              <div className="grid gap-2">
                <label
                  htmlFor={`${fieldId}-weather`}
                  className="grid gap-1.5 text-sm"
                >
                  Laikapstākļi
                  <Input
                    id={`${fieldId}-weather`}
                    maxLength={1000}
                    value={draft.weather}
                    disabled={loadingWeather}
                    onChange={(event) => change("weather", event.target.value)}
                  />
                </label>
                {missingWeatherLocation && (
                  <p className="text-sm text-muted-foreground">
                    Laikapstākļu ielasīšanai vajadzīgas projekta koordinātas.{" "}
                    <Link
                      href={`/dashboard/sites/${siteId}/settings#${WEATHER_LOCATION_ANCHOR}`}
                      prefetch={false}
                      className="font-medium text-foreground underline underline-offset-2"
                    >
                      Pievienot projekta koordinātas
                    </Link>
                  </p>
                )}
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="justify-self-start"
                  disabled={
                    !draft.date || loadingWeather || missingWeatherLocation
                  }
                  onClick={loadWeather}
                >
                  {loadingWeather
                    ? "Ielādē laikapstākļus…"
                    : "Ielasīt laikapstākļus"}
                </Button>
                {weatherError && (
                  <output className="text-sm text-muted-foreground">
                    {weatherError}
                  </output>
                )}
              </div>
            </fieldset>
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                disabled={saving}
                onClick={onClose}
              >
                Atcelt
              </Button>
              <Button type="submit" disabled={saving || loadingWeather}>
                {saving ? "Saglabā…" : "Saglabāt"}
              </Button>
            </DialogFooter>
          </form>
        ) : !error ? (
          <output className="text-sm text-muted-foreground">
            Ielādē formu…
          </output>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}
