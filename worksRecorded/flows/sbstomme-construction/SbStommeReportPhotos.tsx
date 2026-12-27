"use client";

import { Camera, ChevronLeft, ChevronRight, ImageOff } from "lucide-react";
import Image from "next/image";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { ZoomablePhoto } from "@/flows/default-construction/frontend/DiaryRecordPhotos";
import { normalizeDiaryPhotoUrls } from "@/flows/default-construction/lib/diary-photos";
import { cn } from "@/lib/utils/utils";

type DraftPhotoPreview = { url: string; name?: string; details: ReactNode };

function ReportPhotoThumbnail({ url, label }: { url: string; label: string }) {
  const source = new URL(url);
  const [unoptimized, setUnoptimized] = useState(() => {
    const { hostname, port } = source;
    return (
      Boolean(port) ||
      !(
        hostname === "utfs.io" ||
        hostname === "ufs.sh" ||
        hostname.endsWith(".ufs.sh")
      )
    );
  });
  const [unavailable, setUnavailable] = useState(false);

  if (unavailable) {
    return (
      <span className="grid justify-items-center gap-1 text-xs text-muted-foreground">
        <ImageOff className="size-4" aria-hidden="true" />
        {label}
      </span>
    );
  }

  return (
    <Image
      src={source.href}
      alt=""
      width={72}
      height={72}
      loading="lazy"
      unoptimized={unoptimized}
      referrerPolicy="no-referrer"
      className="size-full object-cover"
      onError={() => {
        if (unoptimized) setUnavailable(true);
        else setUnoptimized(true);
      }}
    />
  );
}

export function SbStommeReportPhotos({
  photos,
  draftPhotos,
  title,
  author,
  compact = false,
  language = "lv",
  className,
  openGallery,
}: {
  title?: string;
  author?: string | null;
  compact?: boolean;
  language?: string;
  className?: string;
  openGallery?: { onClose: () => void; restoreFocus: () => void };
} & (
  | { photos: unknown; draftPhotos?: never }
  | { photos?: never; draftPhotos: DraftPhotoPreview[] }
)) {
  const urls =
    draftPhotos?.map(({ url }) => url) ?? normalizeDiaryPhotoUrls(photos);
  const [selected, setSelected] = useState<string | null>(() =>
    openGallery ? (urls[0] ?? null) : null,
  );
  const trigger = useRef<HTMLButtonElement>(null);
  const index = selected === null ? -1 : urls.indexOf(selected);
  const lv = language.startsWith("lv");
  const copy = lv
    ? {
        title: "Ziņojuma foto",
        photo: "Foto",
        open: "Atvērt",
        number: "Foto numurs",
        of: "no",
        previous: "Iepriekšējais foto",
        next: "Nākamais foto",
        submittedBy: "Atskaiti iesniedza",
        unknown: "Iesniedzējs nav zināms",
      }
    : {
        title: "Report photos",
        photo: "Photo",
        open: "Open",
        number: "Photo number",
        of: "of",
        previous: "Previous photo",
        next: "Next photo",
        submittedBy: "Report submitted by",
        unknown: "Submitter unknown",
      };
  const label = title ?? copy.title;
  const submitter = author?.trim();
  const description =
    draftPhotos?.[index]?.name ??
    (submitter && submitter !== "N/A"
      ? `${copy.submittedBy} ${submitter}`
      : copy.unknown);
  const countLabel = lv
    ? `${urls.length} foto`
    : `${urls.length} ${urls.length === 1 ? "photo" : "photos"}`;

  useEffect(() => {
    if (selected !== null && index < 0) {
      setSelected(null);
      openGallery?.onClose();
    }
  }, [selected, index, openGallery]);

  const move = (offset: -1 | 1) => {
    setSelected((current) => {
      const currentIndex = current === null ? -1 : urls.indexOf(current);
      return currentIndex < 0
        ? current
        : urls[(currentIndex + offset + urls.length) % urls.length];
    });
  };

  if (!urls.length) return null;

  return (
    <>
      {!openGallery && (
        <ul
          aria-label={label}
          className={cn("flex flex-wrap gap-2", className)}
        >
          {(compact ? urls.slice(0, 1) : urls).map((url, photoIndex) => {
            const draft = draftPhotos?.[photoIndex];
            const photoLabel = compact
              ? countLabel
              : draft?.name
                ? `${copy.open} ${draft.name}`
                : `${copy.photo} ${photoIndex + 1}`;
            return (
              <li
                key={url}
                className={
                  draft ? "relative grid w-18 content-start gap-1" : undefined
                }
              >
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className={
                    compact
                      ? undefined
                      : "size-18 cursor-zoom-in overflow-hidden bg-muted p-0 hover:border-primary"
                  }
                  aria-label={photoLabel}
                  aria-haspopup="dialog"
                  onClick={(event) => {
                    trigger.current = event.currentTarget;
                    setSelected(url);
                  }}
                >
                  {compact ? (
                    <>
                      <Camera aria-hidden="true" />
                      {countLabel}
                    </>
                  ) : (
                    <ReportPhotoThumbnail
                      url={url}
                      label={`${copy.photo} ${photoIndex + 1}`}
                    />
                  )}
                </Button>
                {draft?.details}
              </li>
            );
          })}
        </ul>
      )}
      {index >= 0 && (
        <Dialog
          open
          onOpenChange={(open) => {
            if (!open) {
              setSelected(null);
              openGallery?.onClose();
            }
          }}
        >
          <DialogContent
            className="max-h-[95dvh] max-w-[95vw] gap-3 overflow-y-auto p-4 sm:max-w-5xl sm:p-5"
            onCloseAutoFocus={(event) => {
              if (openGallery) {
                event.preventDefault();
                openGallery.restoreFocus();
              } else if (trigger.current?.isConnected) {
                event.preventDefault();
                trigger.current.focus();
              }
            }}
            onKeyDown={(event) => {
              if (
                urls.length > 1 &&
                (event.key === "ArrowLeft" || event.key === "ArrowRight")
              ) {
                event.preventDefault();
                event.stopPropagation();
                move(event.key === "ArrowLeft" ? -1 : 1);
              }
            }}
          >
            <DialogHeader className="pr-6">
              <DialogTitle>{label}</DialogTitle>
              <DialogDescription className="wrap-anywhere">
                {description}
              </DialogDescription>
            </DialogHeader>
            {urls.length > 1 && (
              <div className="flex items-center justify-between gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  aria-label={copy.previous}
                  onClick={() => move(-1)}
                >
                  <ChevronLeft aria-hidden="true" />
                  <span className="hidden sm:inline">{copy.previous}</span>
                </Button>
                <output
                  aria-label={copy.number}
                  className="text-sm font-medium tabular-nums"
                >
                  {index + 1} / {urls.length}
                </output>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  aria-label={copy.next}
                  onClick={() => move(1)}
                >
                  <span className="hidden sm:inline">{copy.next}</span>
                  <ChevronRight aria-hidden="true" />
                </Button>
              </div>
            )}
            <ZoomablePhoto
              key={urls[index]}
              url={urls[index]}
              label={`${copy.photo} ${index + 1} ${copy.of} ${urls.length}`}
              lv={lv}
            />
          </DialogContent>
        </Dialog>
      )}
    </>
  );
}
