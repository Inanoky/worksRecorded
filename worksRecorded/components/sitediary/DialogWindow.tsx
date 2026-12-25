"use client";
import * as React from "react";
import { DialogTable } from "@/components/sitediary/DiealogueTable";
import ImageGallery from "@/components/sitediary/ImageGallery";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import type { DiaryEditChanges } from "@/flows/default-construction/lib/diary-edit";
import type { ZtcProjectTaskRates } from "@/flows/ztc-production/backend/actions";
import { ZtcDialogTable } from "@/flows/ztc-production/frontend/ZtcDialogTable";
import {
  getSiteDiaryDialogMessages,
  normalizeOrganizationLanguage,
} from "@/lib/dashboard-i18n";

type DialogWindowProps = {
  open: any;
  setOpen: any;
  date: any;
  siteId: any;
  onSaved: any;
  onMediaChanged?: () => void | Promise<void>;
  organizationLanguage?: any;
  isZtcFlow?: boolean;
  preloadMedia?: boolean;
  batchEditing?: boolean;
  initialRows?: Record<string, any>[] | null;
  initialConfig?: Record<string, any> | null;
  initialRates?: ZtcProjectTaskRates[] | null;
  cachedWorkspace?:boolean;
  focusedRecordId?: string | null;
  initialTab?: "records" | "media";
  children?: React.ReactNode;
};

export default function DialogWindow({
  open,
  setOpen,
  date,
  siteId,
  onSaved,
  onMediaChanged,
  organizationLanguage,
  isZtcFlow = false,
  preloadMedia,
  batchEditing = false,
  initialRows,
  initialConfig,
  initialRates,
  cachedWorkspace = false,
  focusedRecordId,
  initialTab = "records",
}: DialogWindowProps) {
  const eagerMedia = preloadMedia ?? !isZtcFlow;
  const [refreshKey, setRefreshKey] = React.useState(0);
  const [selectedTab, setSelectedTab] = React.useState<"records" | "media">(
    "records",
  );
  const t = getSiteDiaryDialogMessages(
    normalizeOrganizationLanguage(organizationLanguage),
  );
  const dateLocale =
    normalizeOrganizationLanguage(organizationLanguage) === "lv"
      ? "lv-LV"
      : "en-GB";
  const handleSaved = async (options?: { refreshDialog?: boolean } | DiaryEditChanges) => {
    const changes = options && "rows" in options ? options : undefined;
    await onSaved?.(changes);
    if (batchEditing && changes) return;
    if (!isZtcFlow || (options && "refreshDialog" in options && options.refreshDialog)) {
      setRefreshKey((key) => key + 1);
    }
  };

  React.useEffect(() => {
    if (!open) return;
    setSelectedTab(focusedRecordId ? "records" : initialTab);
  }, [focusedRecordId, initialTab, open]);

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent
        data-project-editor={siteId ?? undefined}
        className={
          focusedRecordId
            ? `
              w-[100vw] max-w-[100vw] rounded-none p-0
              ${
                isZtcFlow
                  ? "sm:w-[88vw] sm:max-w-[1100px] sm:max-h-[70vh]"
                  : "sm:w-[92vw] sm:max-w-[1400px] sm:max-h-[88vh]"
              }
              sm:rounded-lg sm:p-6
              flex flex-col
              h-[100dvh] max-h-[100dvh]
              sm:h-auto
              !top-0 !translate-y-0
              sm:!top-1/2 sm:!-translate-y-1/2
            `
            : `
              w-[100vw] max-w-[100vw] rounded-none p-0
              sm:w-[95vw] sm:max-w-[95vw] sm:rounded-lg sm:p-6
              md:max-w-[750px] lg:max-w-[1700px]
              flex flex-col
              h-[100dvh] max-h-[100dvh]
              sm:h-[calc(100dvh-2rem)] sm:max-h-[calc(100dvh-2rem)]
              !top-0 !translate-y-0
              sm:!top-1/2 sm:!-translate-y-1/2
            `
        }
      >
        <Tabs
          value={selectedTab}
          onValueChange={(value) =>
            setSelectedTab(value === "media" ? "media" : "records")
          }
          className="flex min-h-0 flex-1 flex-col px-4 pb-4 sm:px-0 sm:pb-0"
        >
          <div
            className={
              focusedRecordId
                ? "grid flex-none gap-3 pt-4 pb-2 sm:pt-0 sm:pb-4"
                : "grid flex-none gap-3 pt-4 pb-2 sm:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] sm:items-start sm:gap-4 sm:pt-0 sm:pb-4"
            }
          >
            <DialogHeader className="min-w-0 p-0 text-left">
              <DialogTitle className="text-lg sm:text-xl">
                {date
                  ? date.toLocaleDateString(dateLocale, {
                      year: "numeric",
                      month: "long",
                      day: "numeric",
                    })
                  : t.noDateSelected}
              </DialogTitle>
              <DialogDescription className="w-full" />
            </DialogHeader>

            {!focusedRecordId ? (
              <>
                <TabsList className="grid w-full shrink-0 grid-cols-2 sm:w-[360px] sm:justify-self-center">
                  <TabsTrigger value="records">{t.recordsTab}</TabsTrigger>
                  <TabsTrigger value="media">{t.mediaTab}</TabsTrigger>
                </TabsList>

                <div aria-hidden="true" className="hidden sm:block" />
              </>
            ) : null}
          </div>

          <TabsContent
            value="records"
            className="mt-0 min-h-0 flex-1 overflow-y-auto"
          >
            <div data-tour="dialog-table">
              {initialTab === "media" &&
              !initialRows?.length &&
              !focusedRecordId ? (
                <div className="mb-3 rounded-md border border-dashed bg-muted/30 px-3 py-2 text-sm text-muted-foreground">
                  {t.photosOnlyEmptyRows}
                </div>
              ) : null}
              {isZtcFlow ? (
                <ZtcDialogTable
                  key={refreshKey}
                  className="flex-none"
                  date={date}
                  siteId={siteId}
                  organizationLanguage={organizationLanguage}
                  initialRows={initialRows}
                  initialConfig={initialConfig}
                  initialRates={initialRates}
                  focusedRecordId={focusedRecordId}
                  onSaved={handleSaved}
                />
              ) : (
                <DialogTable
                  key={refreshKey}
                  date={date}
                  siteId={siteId}
                  organizationLanguage={organizationLanguage}
                  initialRows={initialRows}
                  initialConfig={initialConfig}
                  cachedWorkspace={cachedWorkspace}
                  focusedRecordId={focusedRecordId}
                  onSaved={handleSaved}
                  batchEditing={batchEditing}
                  onQueued={() => setOpen(false)}
                />
              )}
            </div>
          </TabsContent>

          {!focusedRecordId ? (
            <TabsContent
              value="media"
              forceMount={eagerMedia ? true : undefined}
              className="mt-0 min-h-0 flex-1 overflow-hidden data-[state=inactive]:hidden"
            >
              <div data-tour="dialog-gallery" className="h-full min-h-[300px]">
                <ImageGallery
                  preloadAll={eagerMedia}
                  date={date}
                  siteId={siteId}
                  organizationLanguage={organizationLanguage}
                  onMediaChanged={onMediaChanged}
                  className="h-full"
                  scrollAreaClassName="h-full min-h-0"
                />
              </div>
            </TabsContent>
          ) : null}
        </Tabs>

        <DialogFooter className="border-t bg-background px-4 py-3 pb-[max(env(safe-area-inset-bottom),0.75rem)] sm:border-0 sm:bg-transparent sm:px-0 sm:py-0 sm:justify-end">
          <DialogClose asChild>
            <Button variant="outline" className="w-full sm:w-auto">
              {t.close}
            </Button>
          </DialogClose>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
