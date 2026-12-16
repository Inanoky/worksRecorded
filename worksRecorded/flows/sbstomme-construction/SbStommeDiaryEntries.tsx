"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import type { DiaryEntry, DiaryTask } from "./diary-analysis";
import { diaryChangeLabel, diaryChangeValue } from "./diary-change-display";
import { formatAmount, formatDiaryDate, formatDuration } from "./diary-format";

const batchSize = 25;
const editedTime = new Intl.DateTimeFormat("lv-LV", {
  dateStyle: "short",
  timeStyle: "short",
  timeZone: "Europe/Riga",
});

const statuses = {
  historical: "Vēsturisks",
  pending: "Gaida apstiprinājumu",
  approved: "Apstiprināts",
} satisfies Record<DiaryEntry["status"], string>;

export type DiaryEntryActions = {
  approving: string | null;
  onEdit: (entry: DiaryEntry) => void;
  onApprove: (entry: DiaryEntry) => void;
};

export function SbStommeDiaryEntries({
  entries,
  tasks,
  showWork,
  actions,
}: {
  entries: DiaryEntry[];
  tasks: Map<string, DiaryTask>;
  showWork: boolean;
  actions?: DiaryEntryActions;
}) {
  const [limit, setLimit] = useState(batchSize);
  if (!entries.length) {
    return (
      <p className="p-6 text-sm text-muted-foreground">
        Atlasītajā periodā ierakstu nav.
      </p>
    );
  }

  return (
    <>
      <div className="overflow-x-auto">
        <table className="min-w-[34rem] w-full text-left text-sm">
          <thead className="border-b bg-muted/50 text-xs font-medium text-muted-foreground">
            <tr>
              <th scope="col" className="px-4 py-2.5 font-medium">
                Datums
              </th>
              <th scope="col" className="px-4 py-2.5 font-medium">
                {showWork ? "Darbs un vieta" : "Vieta un darbinieks"}
              </th>
              <th scope="col" className="px-4 py-2.5 text-right font-medium">
                Apjoms
              </th>
              <th scope="col" className="px-4 py-2.5 text-right font-medium">
                Ilgums
              </th>
              <th scope="col" className="px-4 py-2.5 font-medium">
                Statuss
              </th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {entries.slice(0, limit).map((entry) => {
              const task = entry.taskId ? tasks.get(entry.taskId) : undefined;
              return (
                <tr key={entry.id} className="align-top hover:bg-muted/20">
                  <td className="px-4 py-3">
                    <div className="whitespace-nowrap tabular-nums">
                      {formatDiaryDate(entry.date)}
                    </div>
                    <div className="mt-1 font-mono text-[11px] text-muted-foreground">
                      #{entry.number}
                    </div>
                  </td>
                  <td className="px-4 py-3">
                    <div className="font-medium">
                      {showWork
                        ? task?.name || entry.work || "Bez darba nosaukuma"
                        : entry.location || "Bez vietas"}
                    </div>
                    <div className="mt-1 flex flex-wrap gap-x-2 gap-y-1 text-xs text-muted-foreground">
                      {showWork && (
                        <span>{entry.location || "Bez vietas"}</span>
                      )}
                      {showWork && !task && (
                        <span className="text-amber-800 dark:text-amber-300">
                          Bez Forma 2
                        </span>
                      )}
                      {entry.workerName && <span>{entry.workerName}</span>}
                      {entry.crewCount !== null &&
                        entry.status === "historical" && (
                          <span>{formatAmount(entry.crewCount, "cilv.")}</span>
                        )}
                    </div>
                    {entry.comments && (
                      <p className="mt-2 whitespace-pre-wrap break-words text-xs">
                        {entry.comments}
                      </p>
                    )}
                    {entry.weather && (
                      <p className="mt-1 break-words text-xs text-muted-foreground">
                        {entry.weather}
                      </p>
                    )}
                    {entry.photoUrls?.length ? (
                      <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1">
                        {entry.photoUrls.map((url, index) => (
                          <a
                            key={url}
                            href={url}
                            target="_blank"
                            rel="noreferrer"
                            className="text-xs underline underline-offset-2"
                          >
                            {entry.photoUrls?.length === 1
                              ? "Foto"
                              : `Foto ${index + 1}`}
                          </a>
                        ))}
                      </div>
                    ) : null}
                  </td>
                  <td className="whitespace-nowrap px-4 py-3 text-right tabular-nums">
                    {formatAmount(entry.quantity, entry.unit)}
                    {entry.sharedQuantity && entry.status !== "historical" && (
                      <div className="mt-1 text-xs text-amber-800 dark:text-amber-300">
                        {entry.quantityShare === undefined
                          ? "Kopīgs apjoms"
                          : `Daļa ${formatAmount(entry.quantityShare, entry.unit)}`}
                      </div>
                    )}
                  </td>
                  <td className="whitespace-nowrap px-4 py-3 text-right font-semibold tabular-nums">
                    {formatDuration(entry.minutes)}
                  </td>
                  <td className="px-4 py-3 text-xs">
                    <span
                      className={
                        entry.status === "approved"
                          ? "rounded-sm bg-emerald-50 px-1.5 py-0.5 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200"
                          : entry.status === "pending"
                            ? "rounded-sm bg-amber-50 px-1.5 py-0.5 text-amber-900 dark:bg-amber-950 dark:text-amber-200"
                            : "text-muted-foreground"
                      }
                    >
                      {statuses[entry.status]}
                    </span>
                    {entry.editedAt &&
                      (entry.editHistory?.length ? (
                        <details className="mt-2">
                          <summary className="cursor-pointer font-medium text-muted-foreground">
                            Labots {editedTime.format(new Date(entry.editedAt))}
                          </summary>
                          {entry.editHistory?.map((edit, index) => (
                            <div key={`${edit.at}-${index}`} className="mt-2">
                              <p className="font-medium">
                                {editedTime.format(new Date(edit.at))},{" "}
                                {edit.actor.name ||
                                  (edit.actor.kind === "worker"
                                    ? entry.workerName || "Darbinieks"
                                    : "Vadītājs")}
                              </p>
                              <ul className="mt-1 space-y-0.5">
                                {edit.changes.map(
                                  ({ field, before, after }) => (
                                    <li key={field} className="break-words">
                                      {diaryChangeLabel("lv", field)}{" "}
                                      {diaryChangeValue("lv", field, before)} →{" "}
                                      {diaryChangeValue("lv", field, after)}
                                    </li>
                                  ),
                                )}
                              </ul>
                            </div>
                          ))}
                        </details>
                      ) : (
                        <p className="mt-2 text-muted-foreground">
                          Labots {editedTime.format(new Date(entry.editedAt))}
                        </p>
                      ))}
                    {actions &&
                      entry.revision &&
                      entry.status !== "historical" && (
                        <div className="mt-2 flex flex-wrap gap-1.5">
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            disabled={actions.approving === entry.id}
                            onClick={() => actions.onEdit(entry)}
                          >
                            Labot
                          </Button>
                          {entry.status === "pending" && (
                            <Button
                              type="button"
                              size="sm"
                              disabled={actions.approving !== null}
                              onClick={() => actions.onApprove(entry)}
                            >
                              {actions.approving === entry.id
                                ? "Apstiprina…"
                                : "Apstiprināt"}
                            </Button>
                          )}
                        </div>
                      )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {limit < entries.length && (
        <button
          type="button"
          className="w-full border-t py-3 text-sm font-medium hover:bg-muted/40 focus-visible:outline-2 focus-visible:outline-inset"
          onClick={() => setLimit((value) => value + batchSize)}
        >
          Rādīt vēl ierakstus ({entries.length - limit})
        </button>
      )}
    </>
  );
}
