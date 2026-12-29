"use client";

import { CheckCircle2, ImagePlus, X } from "lucide-react";
import Link from "next/link";
import {
  type FormEvent,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
} from "react";
import { SearchableFilterSelect } from "@/components/sitediary/SearchableDiaryFilterSelect";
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
  SB_STOMME_DIARY_PHOTO_MAX_BYTES,
  SB_STOMME_DIARY_PHOTO_MAX_MB,
  sbStommeDiaryPhotoLimit,
} from "./diary-photo-upload-input";
import { useSbStommeProjectCache } from "./SbStommeProjectCache";
import { useSbClient } from "./SbWorkspaceData";
import { useWorkspaceProtection } from "@/components/projects/WorkspaceActivity";
import { SbStommeReportPhotos } from "./SbStommeReportPhotos";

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
type SelectedPhoto = { file: File; previewUrl: string; receipt?: string };

const selectClass =
  "h-9 min-w-0 rounded-md border bg-background px-2.5 text-sm focus-visible:outline-2 focus-visible:outline-offset-2";
const workGroups = [
  ["forma2", "Forma 2"],
  ["additional", "Papildu darbi"],
  ["default", "Noklusējuma darbi"],
] as const;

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
  const client = useSbClient();
  useWorkspaceProtection(!!client);
  useEffect(() => client?.beginEdit(), [client]);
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
  const [removedPhotoUrls, setRemovedPhotoUrls] = useState<string[]>([]);
  const [photoError, setPhotoError] = useState("");
  const [uploadProgress, setUploadProgress] = useState<number | null>(null);
  const photoInput = useRef<HTMLInputElement>(null);
  const photoPreviews = useRef(new Set<string>());
  const savingRef = useRef(false);
  const uploadingRef = useRef(false);
  const cleanupRequests = useRef<Promise<void>[]>([]);
  const saveUncertain = useRef(false);
  const fieldId = useId();
  const keptPhotos = editor?.entry?.photoUrls.filter(
    (url) => !removedPhotoUrls.includes(url),
  ) ?? [];
  const photoLimit = sbStommeDiaryPhotoLimit(editor?.entry?.photoUrls.length);
  const photoCount = keptPhotos.length + photos.length;
  const uploadLimit = sbStommeDiaryPhotoLimit(entryId ? 0 : undefined);
  const remainingPhotoSlots = Math.min(photoLimit - photoCount, uploadLimit - photos.length);

  useEffect(() => {
    const previews = photoPreviews.current;
    return () => {
      for (const url of previews) URL.revokeObjectURL(url);
      previews.clear();
    };
  }, []);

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
    if (files.length > remainingPhotoSlots) {
      setPhotoError(
        photoCount + files.length > photoLimit
          ? `Vienam ierakstam var pievienot līdz ${photoLimit} fotoattēliem.`
          : `Vienā reizē var pievienot līdz ${uploadLimit} jauniem fotoattēliem.`,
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
    const added = files.map((file) => {
      const previewUrl = URL.createObjectURL(file);
      photoPreviews.current.add(previewUrl);
      return { file, previewUrl };
    });
    const selected = [...photos, ...added];
    setPhotos(selected);
    setPhotoError("");
    if (!entryId) void uploadSelectedPhotos(selected, editor.requestId);
  }

  async function uploadSelectedPhotos(
    selected: SelectedPhoto[],
    requestId: string,
  ) {
    const pending = selected.filter((photo) => !photo.receipt);
    if (!pending.length || uploadingRef.current) return selected;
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
        input: { siteId, requestId, ...(entryId ? { entryId } : {}) },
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
      return confirmed;
    } catch {
      setPhotoError(uploadFailed);
      return selected;
    } finally {
      uploadingRef.current = false;
      setUploadProgress(null);
    }
  }

  function discardPhotos(receipts: string[]) {
    if (!editor || saveUncertain.current || !receipts.length) return;
    const discard = entryId
      ? discardSbStommeDiaryPhotoUploads(siteId, editor.requestId, receipts, entryId)
      : discardSbStommeDiaryPhotoUploads(siteId, editor.requestId, receipts);
    cleanupRequests.current.push(discard.catch(() => undefined));
  }

  function closeDraft() {
    if (savingRef.current || uploadingRef.current) return;
    discardPhotos(photos.flatMap(({ receipt }) => (receipt ? [receipt] : [])));
    onClose();
  }

  function removePhoto(index: number) {
    if (savingRef.current || uploadingRef.current) return;
    const photo = photos[index];
    if (!photo) return;
    if (photo.receipt) discardPhotos([photo.receipt]);
    URL.revokeObjectURL(photo.previewUrl);
    photoPreviews.current.delete(photo.previewUrl);
    setPhotos((current) =>
      current.filter((_, photoIndex) => photoIndex !== index),
    );
    setPhotoError("");
  }

  function removeAttachedPhoto(url: string) {
    if (savingRef.current || uploadingRef.current) return;
    setRemovedPhotoUrls((current) => [...current, url]);
    setPhotoError("");
  }

  function removePhotoButton(label: string, onClick: () => void) {
    return (
      <Button
        type="button"
        variant="outline"
        size="icon"
        className="absolute top-1 right-1 size-7 bg-background/90 shadow-sm"
        aria-label={label}
        disabled={uploadProgress !== null}
        onClick={onClick}
      >
        <X aria-hidden="true" />
      </Button>
    );
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (
      !draft?.workId ||
      !editor ||
      savingRef.current ||
      uploadingRef.current ||
      (!entryId && photos.some((photo) => !photo.receipt))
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
      const selectedPhotos = entryId
        ? await uploadSelectedPhotos(photos, editor.requestId)
        : photos;
      if (selectedPhotos.some((photo) => !photo.receipt)) return;
      const photoReceipts = selectedPhotos.flatMap(({ receipt }) =>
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
        ...(removedPhotoUrls.length ? { removedPhotoUrls } : {}),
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
  const photoThumbnails = [
    ...keptPhotos.map((url, index) => ({
      url,
      details: removePhotoButton(`Noņemt foto ${index + 1}`, () => removeAttachedPhoto(url)),
    })),
    ...photos.map(({ file, previewUrl, receipt }, index) => ({
      url: previewUrl,
      name: file.name,
      details: (
        <>
          <span className="flex min-w-0 items-center gap-1 text-xs text-muted-foreground">
            {receipt && (
              <CheckCircle2
                className="size-3.5 shrink-0 text-emerald-600"
                aria-label="Augšupielādēts"
              />
            )}
            <span className="truncate" title={file.name}>{file.name}</span>
          </span>
          {removePhotoButton(`Noņemt ${file.name}`, () => removePhoto(index))}
        </>
      ),
    })),
  ];
  const missingWeatherLocation =
    editor?.hasWeatherLocation === false || needsWeatherLocation;
  const { locationOptions, workOptions, workerOptions } = useMemo(() => {
    if (!editor) return { locationOptions: [], workOptions: [], workerOptions: [] };
    const locations = new Set(editor.locations);
    if (editor.entry?.location) locations.add(editor.entry.location);
    return {
      locationOptions: [
        { value: "", label: "Nav norādīta lokācija" },
        ...Array.from(locations, (label) => ({ value: label, label })),
      ],
      workOptions: [
        { value: "", label: "Izvēlieties darbu" },
        ...(editor.entry
          ? [{ value: "current", label: editor.entry.currentWork }]
          : []),
        ...workGroups.flatMap(([kind, group]) =>
          editor.works
            .filter(
              (work) => (work.additionalWork ? "additional" : work.kind) === kind,
            )
            .map(({ id, label }) => ({ value: id, label, group })),
        ),
      ],
      workerOptions: [
        { value: "", label: editor.managerName || "Mans darbs" },
        ...(editor.workers ?? []).map(({ id, name, surname }) => ({
          value: id,
          label:
            [name?.trim(), surname?.trim()].filter(Boolean).join(" ") ||
            `Darbinieks (${id.slice(-8)})`,
        })),
      ],
    };
  }, [editor]);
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
                  Darba lokācija
                  <SearchableFilterSelect
                    id={`${fieldId}-location`}
                    modal
                    ariaLabel="Darba lokācija"
                    placeholder="Izvēlieties lokāciju"
                    searchPlaceholder="Meklēt lokāciju…"
                    emptyLabel={editor ? undefined : "Ielādē lokācijas…"}
                    options={locationOptions}
                    value={draft.location}
                    onValueChange={(location) => change("location", location)}
                  />
                </label>
              </div>
              {!editor && !error && (
                <output className="text-sm text-muted-foreground">
                  Ielādē darbus un darbiniekus…
                </output>
              )}
              {editor && (
                <label htmlFor={`${fieldId}-work`} className="grid gap-1.5 text-sm">
                  Darbs
                  <SearchableFilterSelect
                    id={`${fieldId}-work`}
                    modal
                    required
                    ariaLabel="Darbs"
                    placeholder="Izvēlieties darbu"
                    searchPlaceholder="Meklēt darbu vai Forma 2 kodu…"
                    options={workOptions}
                    value={draft.workId}
                    onValueChange={(workId) => {
                      const work = editor.works.find(({ id }) => id === workId);
                      const unit =
                        work?.unit ??
                        (workId === "current" ? (editor.entry?.unit ?? "") : "");
                      setDraft((current) =>
                        current && { ...current, workId, unit },
                      );
                    }}
                  />
                </label>
              )}
              {editor && !entryId && (
                <label htmlFor={`${fieldId}-worker`} className="grid gap-1.5 text-sm">
                  Darbinieks
                  <SearchableFilterSelect
                    id={`${fieldId}-worker`}
                    modal
                    ariaLabel="Darbinieks"
                    placeholder="Darbinieks"
                    searchPlaceholder="Meklēt darbinieku…"
                    options={workerOptions}
                    value={draft.workerId}
                    onValueChange={(workerId) => change("workerId", workerId)}
                  />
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
              <div className="grid gap-2">
                <div className="flex items-center justify-between text-sm">
                  <span>Fotoattēli</span>
                  <span className="tabular-nums text-muted-foreground">
                    {photoCount}/{photoLimit}
                  </span>
                </div>
                <input
                  ref={photoInput}
                  type="file"
                  accept="image/*"
                  multiple
                  hidden
                  aria-label="Izvēlēties foto"
                  disabled={!editor || uploading || remainingPhotoSlots <= 0}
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
                  disabled={!editor || uploading || remainingPhotoSlots <= 0}
                  onClick={() => photoInput.current?.click()}
                >
                  <ImagePlus aria-hidden="true" />
                  Pievienot foto
                </Button>
                <p className="text-xs text-muted-foreground">
                  Līdz {photoLimit} fotoattēliem, katrs līdz {SB_STOMME_DIARY_PHOTO_MAX_MB} MB.
                </p>
                {photoCount > 0 && (
                  <SbStommeReportPhotos
                    title={entryId ? "Pievienotie foto" : "Izvēlētie foto"}
                    draftPhotos={photoThumbnails}
                  />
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
                {!entryId && editor && !uploading && hasPendingPhotos && (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="justify-self-start"
                    onClick={() => void uploadSelectedPhotos(photos, editor.requestId)}
                  >
                    Mēģināt augšupielādēt vēlreiz
                  </Button>
                )}
              </div>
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
                  !draft.workId ||
                  saving ||
                  loadingWeather ||
                  uploading ||
                  (!entryId && hasPendingPhotos)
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
