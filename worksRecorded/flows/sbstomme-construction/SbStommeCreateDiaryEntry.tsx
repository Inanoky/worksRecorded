"use client";

import { Plus } from "lucide-react";
import { lazy, Suspense, useRef, useState } from "react";
import { toast } from "sonner";
import { useWorkspaceProtection } from "@/components/projects/WorkspaceActivity";
import { Button } from "@/components/ui/button";

const loadDiaryEditor = () =>
  import("./SbStommeDiaryEditor").then(({ SbStommeDiaryEditor }) => ({
    default: SbStommeDiaryEditor,
  }));
const DiaryEditor = lazy(loadDiaryEditor);

function prepareDiaryEditor() {
  void loadDiaryEditor().catch(() => undefined);
}

export function SbStommeCreateDiaryEntry({
  siteId,
  language,
  onSaved,
}: {
  siteId: string;
  language: "lv" | "en";
  onSaved: () => void;
}) {
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  useWorkspaceProtection(open);

  return (
    <>
      <Button
        ref={trigger}
        type="button"
        size="sm"
        aria-haspopup="dialog"
        disabled={open}
        onFocus={prepareDiaryEditor}
        onPointerEnter={prepareDiaryEditor}
        onClick={() => setOpen(true)}
      >
        <Plus aria-hidden="true" />
        {language === "lv" ? "Jauns ieraksts" : "New entry"}
      </Button>
      {open && (
        <Suspense
          fallback={
            <output className="text-sm text-muted-foreground">
              {language === "lv" ? "Ielādē formu…" : "Loading form…"}
            </output>
          }
        >
          <DiaryEditor
            siteId={siteId}
            onClose={() => setOpen(false)}
            onRestoreFocus={() =>
              trigger.current?.focus({ preventScroll: true })
            }
            onSaved={() => {
              setOpen(false);
              toast.success(
                language === "lv" ? "Ieraksts saglabāts." : "Entry saved.",
              );
              onSaved();
            }}
          />
        </Suspense>
      )}
    </>
  );
}
