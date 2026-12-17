"use client";

import { lazy, Suspense, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { approveSbStommeDiaryEntry } from "@/server/actions/sbstomme-diary";
import type { SbStommeLegacyReview } from "./diary-record";

const DiaryEditor = lazy(async () => ({
  default: (await import("./SbStommeDiaryEditor")).SbStommeDiaryEditor,
}));

const labels = {
  lv: {
    pending: "Gaida apstiprinājumu",
    approved: "Apstiprināts",
    approve: "Apstiprināt",
    edit: "Labot",
    loadEditor: "Ielādē ierakstu…",
    failed:
      "Ierakstu neizdevās apstiprināt. Atjaunojiet ierakstus un mēģiniet vēlreiz.",
  },
  en: {
    pending: "Pending approval",
    approved: "Approved",
    approve: "Approve",
    edit: "Edit",
    loadEditor: "Loading record…",
    failed: "Could not approve the record. Refresh the records and try again.",
  },
};

export function SbStommeLegacyReviewActions({
  siteId,
  entryId,
  review,
  language,
  onApproved,
  onSaved,
}: {
  siteId: string;
  entryId: string;
  review: SbStommeLegacyReview;
  language: "lv" | "en";
  onApproved: (previousRevision: string, revision: string) => void;
  onSaved: () => void;
}) {
  const [approving, setApproving] = useState(false);
  const [editing, setEditing] = useState(false);
  const t = labels[language];
  const pending = review.status === "pending";

  async function approve() {
    const { revision } = review;
    if (!revision || approving) return;
    setApproving(true);
    try {
      const result = await approveSbStommeDiaryEntry(siteId, entryId, revision);
      if (result.ok) onApproved(revision, result.revision);
      else toast.error(result.message);
    } catch {
      toast.error(t.failed);
    } finally {
      setApproving(false);
    }
  }

  return (
    <div className="space-y-1">
      <span
        aria-live="polite"
        className={
          pending
            ? "inline-block rounded bg-amber-50 px-1.5 py-0.5 text-xs font-medium text-amber-900 dark:bg-amber-950 dark:text-amber-200"
            : "inline-block rounded bg-emerald-50 px-1.5 py-0.5 text-xs font-medium text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200"
        }
      >
        {t[review.status]}
      </span>
      {review.revision !== null ? (
        <div className="flex flex-wrap gap-1 xl:justify-center">
          {pending ? (
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={approving}
              onClick={() => void approve()}
            >
              {t.approve}
            </Button>
          ) : null}
          <Button
            type="button"
            size="sm"
            variant="ghost"
            disabled={approving}
            onClick={() => setEditing(true)}
          >
            {t.edit}
          </Button>
        </div>
      ) : null}
      {editing ? (
        <Suspense
          fallback={
            <span aria-live="polite" className="text-xs">
              {t.loadEditor}
            </span>
          }
        >
          <DiaryEditor
            siteId={siteId}
            entryId={entryId}
            onClose={() => setEditing(false)}
            onSaved={() => {
              setEditing(false);
              onSaved();
            }}
          />
        </Suspense>
      ) : null}
    </div>
  );
}
