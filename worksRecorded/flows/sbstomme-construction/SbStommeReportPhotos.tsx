"use client";

import { Camera, ChevronLeft, ChevronRight } from "lucide-react";
import { useEffect, useRef, useState } from "react";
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

export function SbStommeReportPhotos({
  photos,
  title,
  author,
  compact = false,
  language = "lv",
  className,
  openGallery,
}: {
  photos: unknown;
  title?: string;
  author?: string | null;
  compact?: boolean;
  language?: string;
  className?: string;
  openGallery?: { onClose: () => void; restoreFocus: () => void };
}) {
  const urls = normalizeDiaryPhotoUrls(photos);
  const [selected, setSelected] = useState<string | null>(() => openGallery ? urls[0] ?? null : null);
  const trigger = useRef<HTMLButtonElement>(null);
  const index = selected === null ? -1 : urls.indexOf(selected);
  const lv = language.startsWith("lv");
  const copy = lv
    ? {
        title: "Ziņojuma foto",
        photo: "Foto",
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
        number: "Photo number",
        of: "of",
        previous: "Previous photo",
        next: "Next photo",
        submittedBy: "Report submitted by",
        unknown: "Submitter unknown",
      };
  const label = title ?? copy.title;
  const submitter = author?.trim();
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
        <ul aria-label={label} className={cn("flex flex-wrap gap-2", className)}>
          {(compact ? urls.slice(0, 1) : urls).map((url, photoIndex) => (
            <li key={url}>
              <Button
                type="button"
                size="sm"
                variant="outline"
                aria-haspopup="dialog"
                onClick={(event) => {
                  trigger.current = event.currentTarget;
                  setSelected(url);
                }}
              >
                <Camera aria-hidden="true" />
                {compact ? countLabel : `${copy.photo} ${photoIndex + 1}`}
              </Button>
            </li>
          ))}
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
              <DialogDescription>
                {submitter && submitter !== "N/A"
                  ? `${copy.submittedBy} ${submitter}`
                  : copy.unknown}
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
