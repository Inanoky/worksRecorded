"use client";

import { CheckCircle2, ImagePlus, X } from "lucide-react";
import Link from "next/link";
import { type FormEvent, useEffect, useId, useRef, useState } from "react";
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
import { plannerToday } from "@/flows/default-construction/planner/model";
import { WEATHER_LOCATION_ANCHOR } from "@/lib/site-diary/site-day-weather";
import {
  discardSbStommeDiaryPhotoUploads,
  getSbStommeDiaryEditor,
  getSbStommeDiaryWeather,
  saveSbStommeDiaryEntry,
} from "@/server/actions/sbstomme-diary";
import {
  SB_STOMME_DIARY_MAX_PHOTOS,
  SB_STOMME_DIARY_PHOTO_MAX_BYTES,
  SB_STOMME_DIARY_PHOTO_MAX_MB,
} from "./diary-photo-upload-input";
import { useSbStommeProjectCache } from "./SbStommeProjectCache";

type Editor = Omit<
  Awaited<ReturnType<typeof getSbStommeDiaryEditor>>,
  "today" | "requestId"
> & { requestId: string };
type Draft = {
  date: string;
  workId: string;
  workerId: string;
  location: string;
  hours: string;
  minutes: string;
  amount: string;
  unit: string;
  weather: string;
  comments: string;
};
type SelectedPhoto = { file: File; receipt?: string };

const selectClass =
  "h-9 min-w-0 rounded-md border bg-background px-2.5 text-sm focus-visible:outline-2 focus-visible:outline-offset-2";

function diaryDraft(today: string, entry?: Editor["entry"]): Draft {
  const duration = entry?.minutes ?? 0;
  return {
    date: entry?.date ?? today,
    workId: entry?.workId ?? "",
    workerId: "",
    location: entry?.location ?? "",
    hours: String(Math.floor(duration / 60)),
    minutes: String(duration % 60),
    amount: entry?.amount ?? "",
    unit: entry?.unit ?? "",
    weather: entry?.weather ?? "",
    comments: entry?.comments ?? "",
  };
}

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
  const { diaryCreateOptions } = useSbStommeProjectCache();
  const [newRequestId] = useState(() =>
    entryId ? undefined : globalThis.crypto?.randomUUID?.(),
  );
  const [editor, setEditor] = useState<Editor | undefined>(() => {
    if (!newRequestId) return;
    const options = diaryCreateOptions.readFresh(siteId);
    if (options) return { ...options, entry: null, requestId: newRequestId };
  });
  const [draft, setDraft] = useState(() =>
    entryId ? undefined : diaryDraft(plannerToday()),
  );
  const [error, setError] = useState("");
  const [weatherError, setWeatherError] = useState("");
  const [needsWeatherLocation, setNeedsWeatherLocation] = useState(false);
  const [saving, setSaving] = useState(false);
  const [loadingWeather, setLoadingWeather] = useState(false);
  const [photos, setPhotos] = useState<SelectedPhoto[]>([]);
  const [photoError, setPhotoError] = useState("");
  const [uploadProgress, setUploadProgress] = useState<number | null>(null);
  const photoInput = useRef<HTMLInputElement>(null);
  const savingRef = useRef(false);
  const uploadingRef = useRef(false);
  const cleanupRequests = useRef<Promise<void>[]>([]);
  const saveUncertain = useRef(false);
  const fieldId = useId();
  const locationsId = `${fieldId}-locations`;

  useEffect(() => {
    let active = true;
    async function loadEditor() {
      if (!newRequestId) {
        const data = await getSbStommeDiaryEditor(siteId, entryId);
        if (!active) return;
        setEditor(data);
        if (entryId) setDraft(diaryDraft(data.today, data.entry));
        return;
      }

      const readOptions = () =>
        diaryCreateOptions.load(siteId, undefined, async () => {
          const { works, locations, workers, managerName, hasWeatherLocation } =
            await getSbStommeDiaryEditor(siteId, undefined);
          return { works, locations, workers, managerName, hasWeatherLocation };
        });
      let options = await readOptions();
      if (!options && active) options = await readOptions();
      if (!active) return;
      if (!options) throw new Error("Ieraksta formas dati ir mainījušies.");
      setEditor({ ...options, entry: null, requestId: newRequestId });
    }

    void loadEditor().catch(() => {
      if (!active) return;
      setEditor(undefined);
      setError("Ieraksta formu nevar ielādēt. Pārbaudiet projekta piekļuvi.");
    });
    return () => {
      active = false;
    };
  }, [siteId, entryId, newRequestId, diaryCreateOptions]);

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

  function selectPhotos(files: File[]) {
    if (!editor || !files.length || savingRef.current || uploadingRef.current)
      return;
    if (photos.length + files.length > SB_STOMME_DIARY_MAX_PHOTOS) {
      setPhotoError(
        `Vienam ierakstam var pievienot līdz ${SB_STOMME_DIARY_MAX_PHOTOS} fotoattēliem.`,
      );
      return;
    }
    if (
      files.some(
        (file) =>
          !file.type.startsWith("image/") ||
          file.size === 0 ||
          file.size > SB_STOMME_DIARY_PHOTO_MAX_BYTES,
      )
    ) {
      setPhotoError(
        `Izvēlieties attēlus, katru līdz ${SB_STOMME_DIARY_PHOTO_MAX_MB} MB.`,
      );
      return;
    }
    const selected = [...photos, ...files.map((file) => ({ file }))];
    setPhotos(selected);
    void uploadSelectedPhotos(selected, editor.requestId);
  }

  async function uploadSelectedPhotos(
    selected: SelectedPhoto[],
    requestId: string,
  ) {
    const pending = selected.filter((photo) => !photo.receipt);
    if (!pending.length || uploadingRef.current) return;
    const uploadFailed =
      "Neizdevās augšupielādēt visus fotoattēlus. Mēģiniet vēlreiz.";
    uploadingRef.current = true;
    setPhotoError("");
    setUploadProgress(0);
    try {
      const { createUpload } = await import(
        "@/lib/utils/UploadthingsComponents"
      );
      const files = pending.map(({ file }) => file);
      const totalSize = files.reduce((total, file) => total + file.size, 0);
      const batch = await createUpload("sbStommeDiaryPhotoUploader", {
        files,
        input: { siteId, requestId },
        onUploadProgress: ({ totalLoaded }) =>
          setUploadProgress(
            Math.min(100, Math.round((totalLoaded / totalSize) * 100)),
          ),
      });
      const uploaded = await Promise.allSettled(
        files.map((file) => batch.done(file)),
      );
      let index = 0;
      const confirmed = selected.map((photo) => {
        if (photo.receipt) return photo;
        const result = uploaded[index++];
        return result.status === "fulfilled"
          ? { ...photo, receipt: result.value.serverData?.receipt }
          : photo;
      });
      setPhotos(confirmed);
      if (confirmed.some((photo) => !photo.receipt))
        setPhotoError(uploadFailed);
    } catch {
      setPhotoError(uploadFailed);
    } finally {
      uploadingRef.current = false;
      setUploadProgress(null);
    }
  }

  function discardPhotos(receipts: string[]) {
    if (!editor || entryId || saveUncertain.current || !receipts.length) return;
    cleanupRequests.current.push(
      discardSbStommeDiaryPhotoUploads(
        siteId,
        editor.requestId,
        receipts,
      ).catch(() => undefined),
    );
  }

  function closeDraft() {
    if (savingRef.current || uploadingRef.current) return;
    discardPhotos(photos.flatMap(({ receipt }) => (receipt ? [receipt] : [])));
    onClose();
  }

  function removePhoto(index: number) {
    if (savingRef.current || uploadingRef.current) return;
    const receipt = photos[index]?.receipt;
    if (receipt) discardPhotos([receipt]);
    setPhotos((current) =>
      current.filter((_, photoIndex) => photoIndex !== index),
    );
    setPhotoError("");
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (
      !draft ||
      !editor ||
      savingRef.current ||
      uploadingRef.current ||
      photos.some((photo) => !photo.receipt)
    )
      return;
    const { hours, minutes, workerId, ...values } = draft;
    savingRef.current = true;
    setError("");
    setPhotoError("");
    setSaving(true);
    try {
      if (cleanupRequests.current.length) {
        await Promise.all(cleanupRequests.current);
        cleanupRequests.current = [];
      }
      const photoReceipts = photos.flatMap(({ receipt }) =>
        receipt ? [receipt] : [],
      );
      saveUncertain.current = true;
      const result = await saveSbStommeDiaryEntry(siteId, {
        ...values,
        ...(!entryId && workerId ? { workerId } : {}),
        minutes: Number(hours) * 60 + Number(minutes),
        entryId,
        revision: editor.entry?.revision,
        requestId: editor.requestId,
        ...(photoReceipts.length ? { photoReceipts } : {}),
      });
      saveUncertain.current = false;
      if (result.ok) onSaved();
      else {
        setError(result.message);
        if (result.workAvailability) {
          const availability = result.workAvailability;
          if (!entryId) diaryCreateOptions.invalidate(siteId);
          setEditor(
            (current) =>
              current && {
                ...current,
                works: current.works.map((work) =>
                  work.id === availability.workId
                    ? { ...work, remaining: availability.remaining }
                    : work,
                ),
              },
          );
        }
      }
    } catch {
      setError(
        "Ierakstu neizdevās saglabāt. Atjaunojiet žurnālu un mēģiniet vēlreiz.",
      );
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  }

  const chosen = editor?.works.find((work) => work.id === draft?.workId);
  const budgetWork =
    draft?.workId === "current"
      ? editor?.works.find((work) => work.id === editor.entry?.forma2WorkId)
      : chosen;
  const remaining = budgetWork?.remaining;
  const hasRemaining = typeof remaining === "number";
  const uploading = uploadProgress !== null;
  const hasPendingPhotos = photos.some((photo) => !photo.receipt);
  const missingWeatherLocation =
    editor?.hasWeatherLocation === false || needsWeatherLocation;
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) closeDraft();
      }}
    >
      <DialogContent
        className="max-h-[90dvh] overflow-y-auto sm:max-w-2xl"
        showCloseButton={!saving && !uploading}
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
              : "Norādiet paveikto darbu un nostrādāto laiku."}
          </DialogDescription>
        </DialogHeader>
        {error && (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        )}
        {draft ? (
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
                    {editor?.locations.map((location) => (
                      <option key={location} value={location} />
                    ))}
                  </datalist>
                </label>
              </div>
              {!editor && !error && (
                <output className="text-sm text-muted-foreground">
                  Ielādē darbus un darbiniekus…
                </output>
              )}
              {editor && (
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
                      <option value="current">
                        {editor.entry.currentWork}
                      </option>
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
              )}
              {editor && !entryId && (
                <label
                  htmlFor={`${fieldId}-worker`}
                  className="grid gap-1.5 text-sm"
                >
                  Darbinieks
                  <select
                    id={`${fieldId}-worker`}
                    className={selectClass}
                    value={draft.workerId}
                    onChange={(event) => change("workerId", event.target.value)}
                  >
                    <option value="">
                      {editor.managerName || "Mans darbs"}
                    </option>
                    {editor.workers?.map(({ id, name, surname }) => (
                      <option key={id} value={id}>
                        {[name?.trim(), surname?.trim()]
                          .filter(Boolean)
                          .join(" ") || `Darbinieks (${id.slice(-8)})`}
                      </option>
                    ))}
                  </select>
                </label>
              )}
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
                    aria-describedby={
                      hasRemaining ? `${fieldId}-remaining` : undefined
                    }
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
                {hasRemaining && (
                  <p
                    id={`${fieldId}-remaining`}
                    className="col-span-2 -mt-1 text-xs text-muted-foreground sm:col-start-3"
                  >
                    Atlikušais apjoms:{" "}
                    {new Intl.NumberFormat("lv-LV", {
                      maximumFractionDigits: 6,
                    }).format(remaining)}{" "}
                    {budgetWork?.unit}
                  </p>
                )}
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
              {!entryId && (
                <div className="grid gap-2">
                  <div className="flex items-center justify-between text-sm">
                    <span>Fotoattēli</span>
                    <span className="tabular-nums text-muted-foreground">
                      {photos.length}/{SB_STOMME_DIARY_MAX_PHOTOS}
                    </span>
                  </div>
                  <input
                    ref={photoInput}
                    type="file"
                    accept="image/*"
                    multiple
                    hidden
                    aria-label="Izvēlēties foto"
                    disabled={
                      !editor ||
                      uploading ||
                      photos.length >= SB_STOMME_DIARY_MAX_PHOTOS
                    }
                    onChange={(event) => {
                      const files = Array.from(event.target.files ?? []);
                      event.target.value = "";
                      selectPhotos(files);
                    }}
                  />
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="justify-self-start"
                    disabled={
                      !editor ||
                      uploading ||
                      photos.length >= SB_STOMME_DIARY_MAX_PHOTOS
                    }
                    onClick={() => photoInput.current?.click()}
                  >
                    <ImagePlus aria-hidden="true" />
                    Pievienot foto
                  </Button>
                  <p className="text-xs text-muted-foreground">
                    Līdz {SB_STOMME_DIARY_MAX_PHOTOS} fotoattēliem, katrs līdz{" "}
                    {SB_STOMME_DIARY_PHOTO_MAX_MB} MB.
                  </p>
                  {photos.length > 0 && (
                    <ul
                      aria-label="Izvēlētie foto"
                      className="grid gap-1 rounded-md border p-2 text-sm"
                    >
                      {photos.map(({ file, receipt }, index) => (
                        <li
                          key={`${file.name}-${index}`}
                          className="flex min-w-0 items-center justify-between gap-2"
                        >
                          <span className="flex min-w-0 items-center gap-2">
                            {receipt && (
                              <CheckCircle2
                                className="size-4 shrink-0 text-emerald-600"
                                aria-label="Augšupielādēts"
                              />
                            )}
                            <span className="truncate" title={file.name}>
                              {file.name}
                            </span>
                          </span>
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            className="size-7"
                            aria-label={`Noņemt ${file.name}`}
                            disabled={uploading}
                            onClick={() => removePhoto(index)}
                          >
                            <X aria-hidden="true" />
                          </Button>
                        </li>
                      ))}
                    </ul>
                  )}
                  {uploadProgress !== null && (
                    <div className="grid gap-1">
                      <output className="text-xs text-muted-foreground">
                        Augšupielādē foto… {uploadProgress}%
                      </output>
                      <progress
                        className="h-1.5 w-full accent-primary"
                        aria-label="Foto augšupielāde"
                        value={uploadProgress}
                        max={100}
                      />
                    </div>
                  )}
                  {photoError && (
                    <p role="alert" className="text-sm text-destructive">
                      {photoError}
                    </p>
                  )}
                  {editor && !uploading && hasPendingPhotos && (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      className="justify-self-start"
                      onClick={() =>
                        void uploadSelectedPhotos(photos, editor.requestId)
                      }
                    >
                      Mēģināt augšupielādēt vēlreiz
                    </Button>
                  )}
                </div>
              )}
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
                    !editor ||
                    !draft.date ||
                    loadingWeather ||
                    missingWeatherLocation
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
                disabled={saving || uploading}
                onClick={closeDraft}
              >
                Atcelt
              </Button>
              <Button
                type="submit"
                disabled={
                  !editor ||
                  saving ||
                  loadingWeather ||
                  uploading ||
                  hasPendingPhotos
                }
              >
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
