"use client";
import { CreateBisAct } from "./CreateBisAct";
import { BisDiaryReferenceFields, useBisDiaryReferences } from "./BisDiaryReferences";
import { BisOptionsStatus } from "./BisOptionsStatus";
import { useBisSendOptions } from "./useBisSendOptions";
import { mergeBisDiaryLinks, type BisDiaryLink, type BisMaterialOption, type GalleryAttachmentOption, type BisResponsiblePersonOption } from "@/lib/bis/diary-send-options";
import { useWorkspaceVisible, useWorkspaceProtection, useWorkspaceManaged } from "@/components/projects/WorkspaceActivity";
import { LIMENI_ORGANIZATION_ID } from "@/flows/default-construction/lib/diary-photos";
import type { LimeniProjectSnapshot } from "@/flows/default-construction/visual/project-snapshot-store";
import { DiaryFilterCard } from "./DiaryFilterCard";
import { SbStommeDiaryExcelAction } from "@/flows/sbstomme-construction/SbStommeDiaryExcelAction";
import { SbStommeDiaryActions, sbStommeReviewWidths } from "@/flows/sbstomme-construction/SbStommeDiaryStatusBadge";
import { SbStommeDiaryToolbar } from "@/flows/sbstomme-construction/SbStommeDiaryToolbar";
import { SbStommeNavigationScope } from "@/flows/sbstomme-construction/SbStommeNavigationScope";
import type { DiaryLayout } from "./DiaryToolbarProps";
import { DiaryActiveFilters, type DiaryActiveFilter } from "./DiaryActiveFilters";
import { SearchableFilterSelect } from "./SearchableDiaryFilterSelect";
import { FimaDiaryFilters } from "./FimaDiaryFilters";
import { FimaPagination } from "./FimaPagination";
import { matchesFimaDiaryNumber } from "@/lib/fima/diary-number";
import { formatDiaryRecordId, parseDiaryRecordId } from "@/lib/site-diary/record-id";
import { useFimaDiaryFilterOptions } from "./useFimaDiaryFilterOptions";
import { useFimaFilterReturn } from "./useFimaFilterReturn";
import type { FimaDiaryFilters as FimaFilters } from "@/lib/fima/diary-filters";
import { FimaBisState } from "./FimaBisState";
import { fimaDiaryColumnWeights, fimaDiaryTableClassName } from "@/lib/fima/diary-table";
import { getFimaDiaryCollaboration, refreshFimaBisMaterials } from "@/server/actions/fima-diary-collaboration";
import { createFimaPageCache, fetchFimaPage } from "@/lib/fima/page-cache";
import { mergeFimaCollaboration } from "@/lib/fima/diary-list-summary";
import { FimaInlineCell } from "./FimaInlineCell";
import { isFimaInlineField, type FimaInlineField } from "@/lib/fima/inline-fields";
import { FimaRecordPanel } from "@/components/sitediary/FimaRecordPanel";
import { FimaOpenRecordButton } from "@/components/sitediary/FimaOpenRecordButton";
import { FimaDiaryCell } from "@/components/sitediary/FimaDiaryCell";
import { FimaActsRefreshButton } from "@/components/sitediary/FimaActsRefreshButton";
import { fimaVirtualFields, type FimaCollaboration } from "@/lib/fima/diary-collaboration";
import { getBisWorkDescription } from "@/lib/bis/work-description";
import { reconcileDiaryQuantityUnit, normalizeDiaryQuantityUnit } from "@/flows/default-construction/lib/diary-quantity-units";
import { DiaryPhotoUploadMenuItem, DiaryPhotoUploadProvider } from "@/flows/default-construction/frontend/DiaryPhotoActions";
import { DiaryRecordPhotos } from "@/flows/default-construction/frontend/DiaryRecordPhotos";
import { DiaryDayPagination } from "@/flows/default-construction/frontend/DiaryDayPagination";
import { DiaryFeedbackBrain } from "@/flows/default-construction/frontend/DiaryFeedbackBrain";
import { useDiaryDayPagination } from "@/flows/default-construction/frontend/useDiaryDayPagination";
import { getClientDiaryMediaDays, type DiaryMediaPhoto } from "@/flows/default-construction/lib/diary-media-days";
import { useDiaryImagePreload } from "@/flows/default-construction/frontend/useDiaryImagePreload";
import { getDiaryPagePhotoUrls } from "@/flows/default-construction/lib/diary-image-pages";
import { formatDiaryHours } from "@/flows/default-construction/lib/diary-hours-display";
import { normalizeForma2PositionCode } from "@/flows/default-construction/lib/forma2-position-code";
import { useDiaryRevalidation } from "@/flows/default-construction/frontend/useDiaryRevalidation";
import { FORMA2_CHANGED, type Forma2ChangeDetail } from "@/flows/default-construction/frontend/forma2-client-refresh";
import {
  deviationDiaryLabel,
  deviationDiaryStatusLabels,
  deviationNumber,
  parseDeviationNumber,
} from "@/flows/sbstomme-construction/deviation-copy";
import type { SbStommeDiaryDeviation } from "@/flows/sbstomme-construction/deviation-diary-read";
import { inspectionDiaryLabel } from "@/flows/sbstomme-construction/inspection-copy";
import type { SbStommeDiaryInspection, SbStommeInspectionDiaryRow } from "@/flows/sbstomme-construction/inspection-diary-read";
import { inspectionNumber, inspectionProblemNames, inspectionWeek, parseInspectionNumber } from "@/flows/sbstomme-construction/inspection-fields";
import { inspectionFilters } from "@/flows/sbstomme-construction/register-query";
import type { SbStommeLegacyReview } from "@/flows/sbstomme-construction/diary-record";
import type { ManagerRole } from "@/flows/sbstomme-construction/permissions";
import { SbStommeCreateDiaryEntry } from "@/flows/sbstomme-construction/SbStommeCreateDiaryEntry";
import { clientProgressHref } from "@/flows/sbstomme-construction/client-progress-report";
import { useSbStommeProjectCache } from "@/flows/sbstomme-construction/SbStommeProjectCache";
import { useSbClient, useSbSection, useSbJournalRefresh } from "@/flows/sbstomme-construction/SbWorkspaceData";
import { workDiaryLabelOptions, type WorkDiaryLabel } from "@/flows/sbstomme-construction/work-diary-analysis";
import { sbStommeWorkPlanLabels, type SbStommeWorkPlan } from "@/flows/sbstomme-construction/work-plan";
import { mergeDiaryEditChanges, type DiaryEditChanges } from "@/flows/default-construction/lib/diary-edit";
import { patchProject } from "@/flows/default-construction/visual/project-sync";
import type { ProdevBisReview, ProdevBisReviewUpdate } from "@/lib/site-diary/prodev-bis-review";
import {
  getProdevBisMaterialReceiptUrl,
  getProdevBisWorkUrl,
  type ProdevBisMaterialReceiptLink,
  type ProdevBisWorkLink,
  type ProdevMaterialDraftLink,
} from "@/lib/site-diary/prodev-bis-work-link";
import { ProdevBisReviewBadge } from "./ProdevBisReviewBadge";
import { useProdevBisReview } from "./useProdevBisReview";
import { useDiarySaveQueue } from "@/flows/default-construction/frontend/DiarySaveProvider";

import {
  CalendarIcon,
  ChevronLeft,
  ChevronRight,
  CloudSun,
  Copy,
  Ellipsis,
  ExternalLink,
  Filter,
  Images,
  Loader2,
  RefreshCw,
  Search,
  ShieldCheck,
  Trash2,
} from "lucide-react";
import React from "react";
import type { FimaProjectDiary } from "@/lib/fima/project-diary";
import { selectFimaDiaryPage, type FimaDiaryWorkspace } from "@/lib/fima/diary-workspace";
import type { ConstructionDiaryListRow } from "@/flows/default-construction/backend/diary-list-record";
import { BeginHoursCost, BeginHoursImport, useBeginHours } from "@/components/sitediary/BeginHours";
import { BeginRecordHours } from "@/components/sitediary/BeginRecordHours";
import { toast } from "sonner";
import defaultConfig from "@/components/sitediary/configs/defaultConfig.json";
import { ProjectOpeningOverlay } from "@/components/providers/ProjectOpeningOverlay";
import { useProjectPreparationStep, useProjectCacheScope } from "@/components/providers/ProjectLoadingProgressProvider";
import ImageGallery from "@/components/sitediary/ImageGallery";
import { DiarySourceSidebar, DiarySourceTrigger } from "@/components/sitediary/DiarySourceSidebar";
import { OriginalSourceContent } from "@/components/sitediary/OriginalSourceContent";
import { SiteDiaryOptionsManager } from "@/components/sitediary/SiteDiaryOptionsManager";
import {
  PlannerControls,
  WeeklyPdfExport,
  useConstructionPlanner,
} from "@/flows/default-construction/planner/ConstructionPlanner";
import { DayPlanToggle, MobilePlan, PlanColumnCell, PlanColumnHead, PlanOnlyRow, PlanTableColumns, planStatusLabels, planTone } from "@/flows/default-construction/planner/DayPlan";
import { hasSiteDiaryDisplayableMedia } from "@/components/sitediary/siteDiaryMediaDisplay";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Calendar } from "@/components/ui/calendar";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import {
  Pagination,
  PaginationContent,
  PaginationItem,
  PaginationLink,
} from "@/components/ui/pagination";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { ScrollArea } from "@/components/ui/scroll-area";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { useDefaultConstructionSiteDiarySummary } from "@/flows/default-construction/frontend/useDefaultConstructionSiteDiarySummary";
import {
  formatDefaultConstructionQuantityRowsForExcel,
  getDefaultConstructionQuantityComparison,
  getDefaultConstructionQuantityStatusLabel,
  getDefaultConstructionQuantityToneClass,
  isDefaultConstructionActualQuantityField,
} from "@/flows/default-construction/lib/quantity-plan-actual";
import {
  createDefaultConstructionRecordCostCalculator,
  getDefaultConstructionDiaryLocations,
} from "@/flows/default-construction/lib/site-diary-productivity-settings";
import { calculateDefaultConstructionManHours } from "@/flows/default-construction/lib/site-diary-summary";
import {
  compareSiteDiaryWorks,
  groupDefaultConstructionSiteDiaryWorks,
  sortDefaultConstructionSiteDiaryWorks,
} from "@/flows/default-construction/lib/site-diary-work-order";
import {
  getZtcDefaultTaskRates,
} from "@/flows/ztc-production/backend/actions";
import { useZtcWorkspaceData } from "@/flows/ztc-production/frontend/useZtcWorkspaceData";
import { useZtcSiteDiaryFlow } from "@/flows/ztc-production/frontend/useZtcSiteDiaryFlow";
import { ZtcCommentPopoverContent } from "@/flows/ztc-production/frontend/ZtcCommentPopoverContent";
import { createZtcDiaryView } from "@/flows/ztc-production/lib/ztc-diary-view";
import { getZtcWorkspaceFilledDays } from "@/flows/ztc-production/lib/ztc-workspace-sync";
import { exportZtcElementsToExcel } from "@/flows/ztc-production/lib/ztc-element-export";
import {
  applyZtcExcelNumberFormats,
  formatZtcRowsForExcel,
} from "@/flows/ztc-production/lib/ztc-excel-export";
import {
  getZtcRateTaskDisplayForRow,
  ztcRowMatchesConfiguredWorkFilter,
} from "@/flows/ztc-production/lib/ztc-rate-resolver";
import {
  buildZtcQualityDisplayStateByRowId,
  exportZtcPayrollToExcel,
  exportZtcProductivityToExcel,
  formatZtcLaborNorm,
  formatZtcMoney,
  getZtcActivePauseStartedAt,
  getZtcPauseHours,
  getZtcPauseIntervals,
  getZtcPayrollValues,
  getZtcQualityRowToneClass,
  isZtcQualityRow,
  splitZtcWorkerDisplayName,
} from "@/flows/ztc-production/lib/ztc-site-diary-utils";
import {
  getSiteDiaryListMessages,
  getToastMessages,
  normalizeOrganizationLanguage,
} from "@/lib/dashboard-i18n";
import { cn } from "@/lib/utils/utils";
import { generateSiteDiaryPdf } from "@/server/actions/pdfBuilderForFrontend";
import {
  copySiteDiaryRecordsToProject,
  copySiteDiaryRecordToDate,
  deleteSiteDiaryRecord,
  getBisAvailableResponsiblePersons,
  getBisCaseAvailableMaterials,
  getBisCharacterMeasures,
  getConfig,
  getFilledDays,
  getPossibleSiteDiaryBisApprovers,
  getSiteDayWeather,
  getSiteDiaryBisApprovalStatus,
  getSiteDiaryMediaOnlyDays,
  getSiteDiaryProjectCopyTargets,
  getSiteDiaryRecordBisUrl,
  getSiteDiaryRecordsPage,
  getLimeniDiarySnapshot,
  getConstructionDiaryFilterOptions,
  getConstructionDiarySnapshot,
  getSitediaryRecordsBySiteIdForExcel,
  getSiteGalleryAttachments,
  sendSiteDiaryRecordToBis,
  submitSiteDiaryRecordToBisApproval,
  syncDeletedSiteDiaryBisRecords,
} from "@/server/actions/site-diary-actions";

const DialogWindow = React.lazy(
  () => import("@/components/sitediary/DialogWindow"),
);
const FullPhotoGallery = React.lazy(
  () => import("@/components/sitediary/FullGalleryView"),
);
const SiteDiaryWeatherChart = React.lazy(
  () => import("@/components/sitediary/SiteDiaryWeatherChart"),
);
const SbStommeLegacyReviewActions = React.lazy(() =>
  import("@/flows/sbstomme-construction/SbStommeLegacyReviewActions").then(
    ({ SbStommeLegacyReviewActions }) => ({ default: SbStommeLegacyReviewActions }),
  ),
);
const SbStommeWorkAnalysis = React.lazy(() =>
  import("@/flows/sbstomme-construction/SbStommeWorkAnalysis").then(
    ({ SbStommeWorkAnalysis }) => ({ default: SbStommeWorkAnalysis }),
  ),
);
const SbStommeDeviationDiaryActions = React.lazy(() =>
  import("@/flows/sbstomme-construction/SbStommeDeviationDiaryActions").then(
    ({ SbStommeDeviationDiaryActions }) => ({ default: SbStommeDeviationDiaryActions }),
  ),
);
const SbStommeInspectionDiaryActions = React.lazy(() =>
  import("@/flows/sbstomme-construction/SbStommeInspectionDiaryActions").then(
    ({ SbStommeInspectionDiaryActions }) => ({ default: SbStommeInspectionDiaryActions }),
  ),
);
const WhatsAppIcon = ({ size = 22 }) => (
  <svg
    xmlns="http://www.w3.org/2000/svg"
    width={size}
    height={size}
    viewBox="0 0 32 32"
  >
    <path
      d="M16 3C9.383 3 4 8.383 4 15c0 2.383.699 4.699 2.016 6.699L4 29l7.516-1.984C13.301 28.301 14.699 29 17 29c6.617 0 12-5.383 12-12S22.617 3 16 3z"
      fill="#e0e0e0"
    />
    <path
      d="M16 5C10.477 5 6 9.477 6 15c0 2.148.668 4.172 1.926 5.918l.309.414-1.223 4.602 4.711-1.234.402.238A9.89 9.89 0 0016 25c5.523 0 10-4.477 10-10S21.523 5 16 5z"
      fill="#fff"
    />
    <path
      d="M16 7C11.589 7 8 10.589 8 15c0 1.91.637 3.773 1.781 5.25l.285.371-.73 2.738 2.797-.734.359.211A8.02 8.02 0 0016 23c4.411 0 8-3.589 8-8s-3.589-8-8-8z"
      fill="#25D366"
    />
    <path
      d="M21.395 17.695c-.309-.152-1.828-.914-2.113-1.016-.285-.102-.492-.152-.699.152-.207.309-.801 1.016-.984 1.223-.18.207-.363.234-.672.086-.309-.152-1.305-.48-2.484-1.53-.918-.812-1.539-1.812-1.723-2.121-.18-.309-.02-.484.133-.636.137-.137.309-.359.465-.539.156-.18.207-.309.309-.512.102-.203.051-.383-.024-.539-.078-.156-.699-1.68-.957-2.297-.254-.617-.512-.531-.699-.539-.18-.008-.383-.008-.586-.008-.203 0-.52.074-.793.359-.27.285-1.043 1.02-1.043 2.484 0 1.465 1.066 2.879 1.215 3.074.152.195 2.09 3.195 5.074 4.488.711.305 1.266.488 1.699.625.711.223 1.352.191 1.863.117.57-.082 1.828-.742 2.086-1.453.258-.711.258-1.324.18-1.453-.078-.133-.285-.207-.609-.359z"
      fill="#fff"
    />
  </svg>
);

const SITE_DIARY_LIST_PAGE_SIZE = 75;
const SB_STOMME_REPORT_WORK_TYPES: readonly string[] = [
  deviationDiaryLabel,
  inspectionDiaryLabel,
];
const EMPTY_ZTC_ROWS: DiaryRow[] = [];
const EMPTY_ZTC_FILTER_OPTIONS = {
  projects: [], elements: [], works: [], workers: [],
};

const compactDiaryFieldWidths: Record<string, number> = {
  diaryNumber: 92,
  createdAt: 60,
  Date: 88,
  Location: 80,
  Works: 255,
  Units: 48,
  Amounts: 72,
  WorkersInvolved: 74,
  TimeInvolved: 78,
  laborNormHoursPerUnit: 104,
  hourlyCost: 142,
};
const compactDiaryNumericFields = new Set(["Amounts", "WorkersInvolved", "TimeInvolved"]);
const SB_STOMME_DIARY_HOURS_WIDTH = 96;
const SB_STOMME_DIARY_QUANTITY_WIDTH = 104;
const sbStommePlanFields = ["laborNormHoursPerUnit", "hourlyCost"] as const;

function isSbStommePlanField(field: string): field is keyof SbStommeWorkPlan {
  return field === "laborNormHoursPerUnit" || field === "hourlyCost";
}

type DiaryRow = {
  id?: string;
  diaryNumber?: number;
  createdAt?: string | Date;
  Date: string | Date;
  Location?: string | null;
  Works?: string | null;
  Units?: string | null;
  Amounts?: number | string | null;
  WorkersInvolved?: number | string | null;
  TimeInvolved?: number | string | null;
  pausedAt?: string | Date | null;
  pauseIntervals?: unknown;
  Comments?: string | null;
  createdBy?: string;
  originalUserComment?: string | null;
  originalAudioUrl?: string | null;
  Photos?: string[] | null;

  BISId?: string | null;
  bisStatus?: string | null;
  sbStommePerson?: WorkDiaryLabel;
  sbStommeReview?: SbStommeLegacyReview;
  sbStommeDeviation?: SbStommeDiaryDeviation;
  sbStommeInspection?: SbStommeDiaryInspection;
  sbStommePlan?: SbStommeWorkPlan;
  sbStommeActualCost?: number | null;
  sbStommePositionCode?: string;
  sbStommeTimeRange?: string;
  externalBisRecordUrl?: string;
  prodevBisReview?: ProdevBisReview;
  prodevBisReviewGroupId?: string;
  prodevBisWorkLink?: ProdevBisWorkLink;
  prodevBisMaterialReceiptLink?: ProdevBisMaterialReceiptLink;
  prodevMaterialDeliveryDraft?: ProdevMaterialDraftLink;
  [key: string]: any;
};

type SbStommeApprovalPatch = { previousRevision: string; revision: string };

function applySbStommeApproval(row: DiaryRow, approval?: SbStommeApprovalPatch): DiaryRow {
  return approval && row.sbStommeReview?.revision === approval.previousRevision
    ? { ...row, sbStommeReview: { status: "approved", revision: approval.revision } }
    : row;
}

function applyDeviationResolution(row: DiaryRow, resolvedAt?: Date): DiaryRow {
  return row.sbStommeDeviation && resolvedAt
    ? { ...row, sbStommeDeviation: { ...row.sbStommeDeviation, resolvedAt } }
    : row;
}

function isSbStommeRegisterRow(row: Pick<DiaryRow, "id" | "sbStommeDeviation" | "sbStommeInspection">) {
  return Boolean(row.sbStommeDeviation || row.sbStommeInspection);
}

function registerRowNumber(row: DiaryRow) {
  return row.sbStommeDeviation
    ? deviationNumber(row.sbStommeDeviation.number)
    : row.sbStommeInspection
      ? inspectionNumber(row.sbStommeInspection.number)
      : undefined;
}

function applyInspectionUpdate(row: DiaryRow, updated?: SbStommeInspectionDiaryRow): DiaryRow {
  if (!row.sbStommeInspection || !updated) return row;
  return new Date(updated.sbStommeInspection.updatedAt).getTime() >=
    new Date(row.sbStommeInspection.updatedAt).getTime()
    ? { ...row, ...updated }
    : row;
}

type DayGroup = {
  key: string; // yyyy-mm-dd
  date: Date;
  rows: DiaryRow[];
  mediaOnly?: boolean;
  photoCount?: number;
  mediaSearchableText?: string;
};

type MediaOnlyDaySummary = Awaited<
  ReturnType<typeof getSiteDiaryMediaOnlyDays>
>[number];
type SiteDiaryProjectCopyTarget = Awaited<
  ReturnType<typeof getSiteDiaryProjectCopyTargets>
>[number];

type ExcelExportKind =
  "siteDiary" | "ztcElements" | "ztcPayroll" | "ztcProductivity";

function withSelectedOption(options: string[], selected: string) {
  if (!selected || selected === "__ALL__" || options.includes(selected))
    return options;
  return [selected, ...options].sort(compareSiteDiaryWorks);
}

function formatProjectCopyTargetLabel(target: SiteDiaryProjectCopyTarget) {
  const details = [target.subdirectory, target.description]
    .map((value) => value?.trim())
    .filter((value): value is string => Boolean(value));

  return details.length > 0
    ? `${target.name} (${details.join(" · ")})`
    : target.name;
}

function SiteDiaryListSkeleton({ label }: { label: string }) {
  return (
    <div className="space-y-3" role="status" aria-label={label}>
      <span className="sr-only">{label}</span>
      <div className="rounded-md border bg-background px-3 py-2">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <Skeleton className="h-4 w-40" />
          <div className="flex items-center gap-2">
            <Skeleton className="h-9 w-24 rounded-md" />
            <Skeleton className="h-9 w-9 rounded-md" />
            <Skeleton className="h-9 w-9 rounded-md" />
          </div>
        </div>
      </div>

      <div className="h-[60vh] rounded-md border bg-background sm:h-[70vh]">
        <div className="space-y-3 p-2 sm:p-3">
          {[0, 1, 2].map((groupIndex) => (
            <Card key={groupIndex} className="border-border/80 shadow-sm">
              <CardHeader className="flex flex-col gap-2 px-3 py-3 sm:flex-row sm:items-center sm:justify-between sm:px-4">
                <div className="space-y-2">
                  <Skeleton className="h-5 w-48" />
                  <Skeleton className="h-4 w-24" />
                </div>
                <div className="flex items-center gap-2">
                  <Skeleton className="h-9 w-9 rounded-full" />
                  <Skeleton className="h-9 w-9 rounded-full" />
                  <Skeleton className="h-9 w-9 rounded-full" />
                </div>
              </CardHeader>
              <CardContent className="space-y-2 px-3 pb-3 sm:px-4">
                {Array.from({ length: groupIndex === 0 ? 5 : 3 }).map(
                  (_, rowIndex) => (
                    <div
                      key={rowIndex}
                      className="grid min-h-12 grid-cols-[28px_minmax(0,1.4fr)_minmax(0,1fr)_90px] items-center gap-3 rounded-md border px-3 py-2"
                    >
                      <Skeleton className="h-4 w-4 rounded-sm" />
                      <div className="space-y-2">
                        <Skeleton className="h-4 w-[75%]" />
                        <Skeleton className="h-3 w-[48%]" />
                      </div>
                      <Skeleton className="h-4 w-[70%]" />
                      <Skeleton className="h-8 w-20 justify-self-end rounded-md" />
                    </div>
                  ),
                )}
              </CardContent>
            </Card>
          ))}
        </div>
      </div>
    </div>
  );
}

function SiteDiaryListUpdatingSkeleton({ label }: { label: string }) {
  return (
    <div
      className="rounded-md border bg-background px-3 py-2 shadow-sm"
      role="status"
      aria-label={label}
    >
      <span className="sr-only">{label}</span>
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div className="space-y-2">
          <Skeleton className="h-4 w-40" />
          <Skeleton className="h-3 w-64 max-w-full" />
        </div>
        <div className="flex items-center gap-2">
          <Skeleton className="h-8 w-8 rounded-md" />
          <Skeleton className="h-8 w-8 rounded-md" />
          <Skeleton className="h-8 w-8 rounded-md" />
        </div>
      </div>
    </div>
  );
}

function formatZtcPauseTime(date: Date, dateLocale: string) {
  return date.toLocaleString(dateLocale, {
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
}

function ZtcHoursWithPausePopover({
  row,
  value,
  dateLocale,
}: {
  row: DiaryRow;
  value: React.ReactNode;
  dateLocale: string;
}) {
  const intervals = getZtcPauseIntervals(row.pauseIntervals);
  const activePauseStartedAt = getZtcActivePauseStartedAt(row);
  const pauseHours = getZtcPauseHours(row);
  const hasPause = intervals.length > 0 || Boolean(activePauseStartedAt);

  if (!hasPause) {
    return <div className="line-clamp-4">{value}</div>;
  }

  return (
    <Popover>
      <PopoverTrigger asChild>
        <button
          type="button"
          className="line-clamp-4 text-left font-medium text-foreground underline decoration-dotted underline-offset-2 hover:text-blue-700"
        >
          {value}
        </button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-72 text-sm">
        <div className="space-y-3">
          <div>
            <div className="text-xs font-medium uppercase text-muted-foreground">
              Pauzes
            </div>
            <div className="mt-1 font-medium">
              Kopā pauzē: {pauseHours.toLocaleString(dateLocale)} st
            </div>
          </div>
          {activePauseStartedAt ? (
            <div className="rounded-md border bg-muted/30 p-2">
              <div className="text-xs text-muted-foreground">
                Aktīva pauze no
              </div>
              <div className="font-medium">
                {formatZtcPauseTime(activePauseStartedAt, dateLocale)}
              </div>
            </div>
          ) : null}
          {intervals.length ? (
            <div className="space-y-1">
              {intervals.map((interval, index) => {
                const hours = Math.max(
                  0,
                  (interval.end.getTime() - interval.start.getTime()) /
                    3_600_000,
                );
                return (
                  <div
                    key={`${interval.start.toISOString()}-${index}`}
                    className="flex items-center justify-between gap-3 rounded-md border px-2 py-1.5 text-xs"
                  >
                    <span>
                      {formatZtcPauseTime(interval.start, dateLocale)} -{" "}
                      {formatZtcPauseTime(interval.end, dateLocale)}
                    </span>
                    <span className="font-medium">
                      {Number(hours.toFixed(2)).toLocaleString(dateLocale)} st
                    </span>
                  </div>
                );
              })}
            </div>
          ) : null}
        </div>
      </PopoverContent>
    </Popover>
  );
}

type WeatherHour = {
  hour: number;
  temperatureC: number | null;
  windSpeedMs: number | null;
  precipitationMm: number | null;
};

type BisApprover = {
  memberId: string;
  memberType: string | null;
  level: number | null;
  name: string | null;
  status: string | null;
};

function getCalendarGrid(year: number, month: number) {
  const firstDay = new Date(year, month, 1);
  const lastDay = new Date(year, month + 1, 0);
  const weeks: (Date | null)[][] = [];
  let week: (Date | null)[] = [];
  for (let i = 0; i < firstDay.getDay(); i++) week.push(null);
  for (let d = 1; d <= lastDay.getDate(); d++) {
    week.push(new Date(Date.UTC(year, month, d)));
    if (week.length === 7) {
      weeks.push(week);
      week = [];
    }
  }
  while (week.length && week.length < 7) week.push(null);
  if (week.length) weeks.push(week);
  return weeks;
}

function getRenderableFieldsOrdered(
  map: Record<string, any>,
): string[] {
  return Object.entries(map)
    .filter(([_, cfg]) => {
      return cfg?.customSettings?.displayinSiteList === "yes";
    })
    .sort((a, b) => {
      const ao = a[1]?.customSettings?.displayinSiteListOrder;
      const bo = b[1]?.customSettings?.displayinSiteListOrder;

      const aOrder =
        typeof ao === "number" ? ao : Number.POSITIVE_INFINITY;
      const bOrder =
        typeof bo === "number" ? bo : Number.POSITIVE_INFINITY;

      if (aOrder !== bOrder) return aOrder - bOrder;

      return a[0].localeCompare(b[0]);
    })
    .map(([key]) => key.trim());
}


function toLocalDateKey(d: Date) {
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function diaryInspectionWeek(week: string) {
  const { start, end } = inspectionWeek(week);
  const lastDay = new Date(end.getTime() - 86400000);
  return {
    from: new Date(`${start.toISOString().slice(0, 10)}T00:00:00`),
    to: new Date(`${lastDay.toISOString().slice(0, 10)}T00:00:00`),
  };
}

function getDiaryRowSearchableText(row: DiaryRow) {
  const deviation = row.sbStommeDeviation;
  const inspection = row.sbStommeInspection;
  return [
    row.Works,
    row.Works_Custom_1,
    row.Works_Custom_2,
    row.Location,
    row.Location_Custom_1,
    row.Location_Custom_2,
    row.createdBy,
    row.Comments,
    row.Comments_Custom_1,
    row.Comments_Custom_2,
    row.originalUserComment,
    row.Units,
    ...(deviation ? [
      deviationNumber(deviation.number),
      deviation.forma2NonconformityDescription,
      deviation.proposedFix,
      deviation.projectAddress,
      deviationDiaryStatusLabels.lv[deviation.resolvedAt ? "resolved" : "open"],
    ] : []),
    ...(inspection ? [
      inspectionNumber(inspection.number),
      inspection.supplier,
      inspectionProblemNames(inspection.problems),
      inspection.approvedAt ? "Apstiprināta" : "Gaida apstiprinājumu",
    ] : []),
  ]
    .filter(Boolean)
    .join(" ")
    .toLowerCase();
}

function diaryRowMatchesKeyword(row: DiaryRow, keyword: string) {
  const diaryNumber = parseDiaryRecordId(keyword);
  return (
    (diaryNumber !== null && row.diaryNumber === diaryNumber) ||
    (row.sbStommeDeviation != null && parseDeviationNumber(keyword) === row.sbStommeDeviation.number) ||
    (row.sbStommeInspection != null && parseInspectionNumber(keyword) === row.sbStommeInspection.number) ||
    matchesFimaDiaryNumber(row.fimaNumber, keyword) ||
    getDiaryRowSearchableText(row).includes(keyword.trim().toLowerCase())
  );
}

export default function SiteDiaryCalendar({
  journalLayout,
  siteId,
  bisEnabled = true,
  constructionBisTools = false,
  bisActCreation = true,
  bisApprovalEnabled = true,
  bisConnectionScope,
  bisSendDestination,
  linkedBisRows,
  sourceSidebar = false,
  organizationLanguage,
  isZtcFlow = false,
  limeniClientDiary = false,
  active: viewActive = true,
  batchEditing = false,
  showRecordIds = false,
  sbStommeReview = false,
  sbStommeRole,
  initialDeviationStatus,
  initialInspectionStatus,
  initialInspectionWeek,
  initialFimaDiary,
  initialLimeniProject,
  onRefreshCachedProject,
  fimaClientData,
  onFimaRowsChange,
  onFimaSync,
  workPositionCodes,
}: {
  journalLayout?: DiaryLayout;
  siteId: string | null;
  bisEnabled?: boolean;
  constructionBisTools?: boolean;
  bisActCreation?: boolean;
  bisApprovalEnabled?: boolean;
  bisConnectionScope?: string;
  bisSendDestination?: string;
  linkedBisRows?: readonly (DiaryRow & { id: string; externalBisRecordUrl: string; BISId: string })[];
  sourceSidebar?: boolean;
  organizationLanguage?: string | null;
  isZtcFlow?: boolean;
  limeniClientDiary?: boolean;
  active?: boolean;
  batchEditing?: boolean;
  showRecordIds?: boolean;
  sbStommeReview?: boolean;
  sbStommeRole?: ManagerRole;
  initialDeviationStatus?: "all" | "open" | "resolved";
  initialInspectionStatus?: "all" | "pending" | "approved";
  initialInspectionWeek?: string;
  initialFimaDiary?: FimaProjectDiary | null;
  initialLimeniProject?: LimeniProjectSnapshot;
  onRefreshCachedProject?: () => Promise<void>;
  fimaClientData?: FimaDiaryWorkspace;
  onFimaRowsChange?: (rows: (Partial<ConstructionDiaryListRow> & {id: string})[], removed?: string[]) => void;
  onFimaSync?: () => Promise<FimaDiaryWorkspace | null>;
  workPositionCodes?: ReadonlyMap<string, string>;
}) {
  const active = useWorkspaceVisible() && viewActive;
  const workspaceManaged = useWorkspaceManaged();
  const sbStommeCache = useSbStommeProjectCache();
  const sbClient = useSbClient();
  const ztcWorkspace = useZtcWorkspaceData(siteId, isZtcFlow, active);
  const ztcRowsScope = React.useRef<string | null>(null);
  const appliedZtcSnapshot = React.useRef(ztcWorkspace.data);
  const initialDiary = React.useMemo(() => fimaClientData?.siteId === siteId ? { siteId, config: fimaClientData.config, page: selectFimaDiaryPage(fimaClientData, {}) } : initialFimaDiary?.siteId === siteId && !isZtcFlow ? initialFimaDiary : null, [fimaClientData, initialFimaDiary, siteId, isZtcFlow]);
  const initialFimaPage = React.useRef(initialDiary);
  const limeniProjectSeed = React.useRef(initialLimeniProject);
  const today = new Date();
  const language = normalizeOrganizationLanguage(organizationLanguage);
  const t = getSiteDiaryListMessages(language);
  const diaryWorkLabel = sbStommeReview ? "Darba veids" : "Darbi";
  const diaryQuantityLabel = sbStommeReview ? "Apjoms" : "Daudzums";
  const showDiarySourceColumn = !sbStommeReview;
  const sbStommePlanLabels = sbStommeWorkPlanLabels[language];
  const toastMessages = getToastMessages(language);
  const dateLocale = language === "lv" ? "lv-LV" : "en-GB";
  const timeNormFormatter = React.useMemo(
    () => new Intl.NumberFormat(dateLocale, { maximumFractionDigits: 2 }),
    [dateLocale],
  );
  const costFormatter = React.useMemo(
    () =>
      new Intl.NumberFormat(dateLocale, {
        style: "currency",
        currency: "EUR",
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      }),
    [dateLocale],
  );

  // 👇 add "gallery" to view mode
  const Toolbar = journalLayout?.Toolbar;
  const sidebarProjects = React.useContext(SbStommeNavigationScope);
  const sbToolbar = sbStommeReview && !!siteId && sidebarProjects.includes(siteId);
  const sbDiaryActionsTrigger = React.useRef<HTMLButtonElement>(null);
  const compactToolbar = !!Toolbar || sbToolbar;
  const DayActions = journalLayout?.DayActions;
  const [filtersOpen, setFiltersOpen] = React.useState(false);
  const [viewMode, setViewMode] = React.useState<
    "calendar" | "list" | "gallery" | "entries" | "analysis"
  >("list");
  const [visitedGallerySite, setVisitedGallerySite] = React.useState<string | null>(null);
  const retainGallery = sbStommeReview && !!siteId && visitedGallerySite === siteId;
  React.useEffect(() => {
    if (sbStommeReview && siteId && viewMode === "gallery") setVisitedGallerySite(siteId);
  }, [sbStommeReview, siteId, viewMode]);
  const [workAnalysisView, setWorkAnalysisView] = React.useState<"entries" | "analysis" | null>(null);
  const workAnalysisActive = sbStommeReview && (viewMode === "entries" || viewMode === "analysis");
  React.useEffect(() => {
    if (!sbStommeReview && (viewMode === "entries" || viewMode === "analysis")) setViewMode("list");
  }, [sbStommeReview, viewMode]);

  // Shared dialog for editing a day
  const [fimaRecordId, setFimaRecordId] = React.useState<string | null>(null);
  const [fimaSelectedRow, setFimaSelectedRow] = React.useState<DiaryRow | null>(null);
  const fimaPanelTriggerRef = React.useRef<HTMLElement | null>(null);
  const openFimaRecord = React.useCallback((row: DiaryRow, trigger?: HTMLElement) => {
    if (!row.id) return;
    fimaPanelTriggerRef.current = trigger ?? (document.activeElement instanceof HTMLElement ? document.activeElement : null);
    setFimaRecordId(row.id);
    setFimaSelectedRow(row);
  }, []);
  React.useEffect(() => { setFimaRecordId(null); setFimaSelectedRow(null); }, [siteId]);
  const [dialogOpen, setDialogOpen] = React.useState(false);
  useWorkspaceProtection(dialogOpen);
  const [dialogDate, setDialogDate] = React.useState<Date | null>(null);
  const [dialogInitialRows, setDialogInitialRows] = React.useState<
    DiaryRow[] | null
  >(null);
  const [dialogRecordId, setDialogRecordId] = React.useState<string | null>(
    null,
  );
  const [dialogInitialTab, setDialogInitialTab] = React.useState<
    "records" | "media"
  >("records");
  const [optionsRevision, setOptionsRevision] = React.useState(0);
  React.useEffect(() => {
    if (!sbStommeReview || !siteId) return;
    const refreshOptions = (event: Event) => {
      const detail = (event as CustomEvent<Forma2ChangeDetail>).detail;
      if (detail?.siteId === siteId && detail.workCatalogChanged) {
        setOptionsRevision((revision) => revision + 1);
      }
    };
    window.addEventListener(FORMA2_CHANGED, refreshOptions);
    return () => window.removeEventListener(FORMA2_CHANGED, refreshOptions);
  }, [sbStommeReview, siteId]);

  // Photos dialog
  const [photosDialogOpen, setPhotosDialogOpen] = React.useState(false);
  const [photosDate, setPhotosDate] = React.useState<Date | null>(null);
  const [weatherDialogOpen, setWeatherDialogOpen] = React.useState(false);
  const [weatherDate, setWeatherDate] = React.useState<Date | null>(null);
  const [weatherLoading, setWeatherLoading] = React.useState(false);
  const [weatherError, setWeatherError] = React.useState<string | null>(null);
  const weatherRequest = React.useRef(0);
  const [weatherHours, setWeatherHours] = React.useState<WeatherHour[]>([]);
  const [weatherLocation, setWeatherLocation] = React.useState<{
    latitude: number;
    longitude: number;
    address?: string | null;
    addressFromRegistry: boolean;
  } | null>(null);

  // Calendar state
  const [currentMonth, setCurrentMonth] = React.useState(today.getMonth());
  const [currentYear, setCurrentYear] = React.useState(today.getFullYear());
  const [calendarDate, setCalendarDate] = React.useState<Date | null>(null);
  const [filledDays, setFilledDays] = React.useState<number[]>([]);
  const weeks = getCalendarGrid(currentYear, currentMonth);
  const monthName = new Date(currentYear, currentMonth).toLocaleString(
    dateLocale,
    {
      month: "long",
    },
  );

  // List view state
  const [confirmedRows, setRows] = React.useState<DiaryRow[]>([]);
  const { queue: diarySaveQueue, snapshot: diarySaveSnapshot } = useDiarySaveQueue(siteId, batchEditing && !isZtcFlow);
  const projectedRows = React.useMemo(() => diarySaveQueue ? diarySaveQueue.project(confirmedRows) : confirmedRows, [confirmedRows, diarySaveQueue, diarySaveSnapshot.items]);
  const diaryRows = React.useMemo(
    () => linkedBisRows?.length ? [...projectedRows, ...linkedBisRows] : projectedRows,
    [projectedRows, linkedBisRows],
  );
  const rows = isZtcFlow && ztcRowsScope.current !== ztcWorkspace.key ? EMPTY_ZTC_ROWS : diaryRows;
  const [serverMediaOnlyDays, setMediaOnlyDays] = React.useState<
    MediaOnlyDaySummary[]
  >([]);
  const [clientMediaPhotos, setClientMediaPhotos] = React.useState<DiaryMediaPhoto[]>([]);
  const [loading, setLoading] = React.useState(Boolean(siteId));
  const [olderDaysLoading, setOlderDaysLoading] = React.useState(false);
  const [historyLoadedSiteId, setHistoryLoadedSiteId] = React.useState<string | null>(null);
  const [historyRequestSiteId, setHistoryRequestSiteId] = React.useState<string | null>(null);
  const completeDiarySiteId = React.useRef<string | null>(null);
  const [hasLoadedRowsOnce, setHasLoadedRowsOnce] = React.useState(false);
  const [showDelayedListSkeleton, setShowDelayedListSkeleton] =
    React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [dateFrom, setDateFrom] = React.useState<Date | null>(() =>
    initialInspectionWeek ? diaryInspectionWeek(initialInspectionWeek).from : null,
  );
  const [dateTo, setDateTo] = React.useState<Date | null>(() =>
    initialInspectionWeek ? diaryInspectionWeek(initialInspectionWeek).to : null,
  );
  const [workFilters, setSelectedWorks] = React.useState<string[]>(
    sbStommeReview && initialInspectionStatus
      ? [inspectionDiaryLabel]
      : sbStommeReview && initialDeviationStatus ? [deviationDiaryLabel] : [],
  );
  const [deviationStatus, setDeviationStatus] = React.useState<"all" | "open" | "resolved">(
    initialDeviationStatus ?? "all",
  );
  const [inspectionStatus, setInspectionStatus] = React.useState<"all" | "pending" | "approved">(
    initialInspectionStatus ?? "all",
  );
  const [inspectionExportWeek, setInspectionExportWeek] = React.useState(() =>
    sbStommeReview ? inspectionWeek(initialInspectionWeek).start.toISOString().slice(0, 10) : "",
  );
  const inspectionWeekInputId = React.useId();
  const [floorFilters, setFloorFilters] = React.useState<string[]>([]);
  const workFilter = workFilters[0] ?? "__ALL__";
  const floorFilter = floorFilters[0] ?? "__ALL__";
  const includesDeviations = sbStommeReview && workFilters.includes(deviationDiaryLabel);
  const includesInspections = sbStommeReview && workFilters.includes(inspectionDiaryLabel);
  const setWorkFilters = React.useCallback((values: string[]) => {
    setSelectedWorks(values);
    if (!values.includes(deviationDiaryLabel)) setDeviationStatus("all");
    if (!values.includes(inspectionDiaryLabel)) setInspectionStatus("all");
  }, []);
  const setWorkFilter = React.useCallback(
    (value: string) => setWorkFilters(value === "__ALL__" ? [] : [value]),
    [setWorkFilters],
  );
  const setFloorFilter = React.useCallback((value: string) => setFloorFilters(value === "__ALL__" ? [] : [value]), []);
  const [elementFilter, setElementFilter] = React.useState<string>("__ALL__");
  const [workerFilter, setWorkerFilter] = React.useState<string>("__ALL__");
  const [sbStommeWorkerFilters, setSbStommeWorkerFilters] = React.useState<WorkDiaryLabel[]>([]);
  const sbStommeWorkerKeys = React.useMemo(
    () => sbStommeWorkerFilters.map(({ key }) => key),
    [sbStommeWorkerFilters],
  );
  const [keywordFilter, setKeywordFilter] = React.useState<string>("");
  const [fimaFilters, setFimaFilters] = React.useState<FimaFilters>({});
  const [listPage, setListPage] = React.useState(1);
  const fimaTableContainer = React.useRef<HTMLDivElement>(null);
  const { change: changeFimaFilters, restore: restoreFimaPosition } =
    useFimaFilterReturn(siteId, fimaTableContainer);
  const previousFimaView = React.useRef<{
    siteId: string | null;
    key: string;
    filtered: boolean;
    page: number;
  } | null>(null);
  const [loadedFimaQuery, setLoadedFimaQuery] = React.useState<string | null>(null);
  const [serverListTotalCount, setListTotalCount] = React.useState(0);
  const [serverListTotalPages, setListTotalPages] = React.useState(1);
  const keywordInputRef = React.useRef<HTMLInputElement | null>(null);
  const keywordDebounceRef = React.useRef<number | null>(null);
  const initialBisSyncSiteRef = React.useRef<string | null>(null);
  const mediaOnlyRequestRef = React.useRef(0);
  const diaryRowsRequestRef = React.useRef(0);
  const sbStommeApprovalsDuringLoad = React.useRef(new Map<string, SbStommeApprovalPatch>());
  const deviationResolutionsDuringLoad = React.useRef(new Map<string, Date>());
  const inspectionUpdatesDuringLoad = React.useRef(new Map<string, SbStommeInspectionDiaryRow>());
  const diaryLastLoaded = React.useRef(0);
  const appliedSbPage = React.useRef<Awaited<ReturnType<typeof getSiteDiaryRecordsPage>> | null>(null);
  const [fimaPages] = React.useState(() => createFimaPageCache<Awaited<ReturnType<typeof getSiteDiaryRecordsPage>>>());
  const fimaPageScope = React.useRef<string | null>(null);
  const fimaPrefetchTimer = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  const fimaConfig = React.useRef<{ key: string; promise: ReturnType<typeof getConfig>; enabled: boolean } | null>(null);
  React.useEffect(() => () => {
    fimaPages.clear();
    if (fimaPrefetchTimer.current) clearTimeout(fimaPrefetchTimer.current);
  }, [fimaPages]);
  const [diarySnapshotSiteId, setDiarySnapshotSiteId] = React.useState<string | null>(null);

  React.useEffect(() => {
    setDiarySnapshotSiteId(null);
    setHistoryLoadedSiteId(null);
    setFimaFilters({});
    return () => {
      ++diaryRowsRequestRef.current;
    };
  }, [siteId]);

  //----------------------Table---------------------------------------------------

  const [defaultMap, setMap] =
    React.useState<Record<string, any>>(() => initialDiary?.config ?? defaultConfig);
  const [configSiteId, setConfigSiteId] = React.useState<string | null>(() => initialDiary?.siteId ?? null);
  const clientDiary = !sbStommeReview && !isZtcFlow && (limeniClientDiary || (configSiteId === siteId && defaultMap?.otherSettings?.inlineDiaryPhotos === true));
  const constructionClientDiary = clientDiary && initialLimeniProject?.settings.organizationId !== LIMENI_ORGANIZATION_ID;
  const fimaPanelRow = rows.find((row) => row.id === fimaRecordId) ?? (fimaRecordId ? fimaSelectedRow : null);
  const fimaDiary = !isZtcFlow && configSiteId === siteId && defaultMap?.otherSettings?.fimaCollaboration === true;
  const prodevBisReview = !isZtcFlow && configSiteId === siteId && defaultMap?.otherSettings?.prodevBisReview === true;
  const recordIdsEnabled =
    (showRecordIds || prodevBisReview) && !fimaDiary && !isZtcFlow;
  const compactDiaryTable = recordIdsEnabled &&
    (prodevBisReview || !defaultMap?.otherSettings?.inlineDiaryPhotos);
  const multiSelectStandardFilters = !sbStommeReview && compactDiaryTable &&
    initialLimeniProject?.settings.organizationId !== LIMENI_ORGANIZATION_ID;
  const multiSelectDiaryFilters = sbStommeReview || multiSelectStandardFilters;
  const filterNeedsDiaryHistory = multiSelectStandardFilters && clientDiary && initialLimeniProject?.bootstrap === true &&
    Boolean(dateFrom || dateTo || workFilters.length || floorFilters.length || keywordFilter.trim());
  const loadDiaryHistory = siteId !== null && historyRequestSiteId === siteId;
  React.useEffect(() => {
    if (siteId && filterNeedsDiaryHistory && historyLoadedSiteId !== siteId) setHistoryRequestSiteId(siteId);
  }, [siteId, filterNeedsDiaryHistory, historyLoadedSiteId]);
  const [constructionFilterOptions, setConstructionFilterOptions] = React.useState<{
    siteId: string;
    sbStommeReview: boolean;
    options: Awaited<ReturnType<typeof getConstructionDiaryFilterOptions>>;
  } | null>(null);
  const [filterOptionsRevision, setFilterOptionsRevision] = React.useState(0);
  const sbConfig = useSbSection("config", dialogOpen);
  const sbFilters = useSbSection("filters", viewMode !== "list" || !hasLoadedRowsOnce);
  React.useEffect(() => {
    if (sbClient && (filterOptionsRevision || optionsRevision)) sbClient.invalidate("filters", "journal", "config");
  }, [sbClient, filterOptionsRevision, optionsRevision]);
  React.useEffect(() => {
    if (sbFilters.data && siteId) setConstructionFilterOptions({ siteId, sbStommeReview, options: sbFilters.data });
  }, [sbFilters.data, siteId, sbStommeReview]);
  const loadConstructionFilterOptions = active && configSiteId === siteId && (
    sbStommeReview ? viewMode === "list" : multiSelectStandardFilters &&
    (!clientDiary || (initialLimeniProject?.bootstrap === true && historyLoadedSiteId !== siteId))
  );
  React.useEffect(() => {
    if (!siteId || !loadConstructionFilterOptions || sbClient) return;
    let cancelled = false;
    const request = sbStommeReview
      ? getConstructionDiaryFilterOptions(siteId, { sbStommeReview: true })
      : getConstructionDiaryFilterOptions(siteId);
    void request
      .then((options) => {
        if (!cancelled) setConstructionFilterOptions({ siteId, sbStommeReview, options });
      })
      .catch(() => {
        if (!cancelled) toast.error(language === "lv" ? "Neizdevās ielādēt visus projekta filtrus." : "Could not load all project filter options.");
      });
    return () => { cancelled = true; };
  }, [siteId, language, optionsRevision, filterOptionsRevision, loadConstructionFilterOptions, sbStommeReview, sbClient]);
  const beforeActionFields = [
    ...(prodevBisReview ? ["ProdevBisReview"] : []),
    ...(sbStommeReview ? ["sbStommeStatus"] : []),
  ];
  const canSendToBis = (row: DiaryRow) =>
    !prodevBisReview || (
      !row.prodevBisWorkLink &&
      !row.prodevBisMaterialReceiptLink &&
      !row.prodevMaterialDeliveryDraft &&
      row.prodevBisReview?.status === "send_to_bis"
    );
  const trailingFields = fimaDiary
    ? ["FimaReviewStatus", "FimaConfidence"]
    : undefined;
  const updateProdevBisReview = (updates: ProdevBisReviewUpdate[]) => {
    const byId = new Map(updates.map(({ recordId, state }) => [recordId, state]));
    const update = <T extends { id?: string | null; prodevBisReview?: ProdevBisReview }>(row: T): T => {
      const state = row.id ? byId.get(row.id) : undefined;
      return state && (row.prodevBisReview?.version ?? 0) <= state.version
        ? { ...row, prodevBisReview: state }
        : row;
    };
    setRows((previous) => previous.map(update));
    if (siteId) patchProject(siteId, (snapshot) => ({
      ...snapshot,
      diary: { ...snapshot.diary, rows: snapshot.diary.rows.map(update) },
    }));
  };
  const { pendingFor, selectStatus } = useProdevBisReview(updateProdevBisReview);
  const renderProdevBisReview = (row: DiaryRow) => {
    if (!siteId || !row.id || row.prodevMaterialDeliveryDraft) return null;
    const target = { siteId, recordId: row.id, groupId: row.prodevBisReviewGroupId, state: row.prodevBisReview };
    return (
      <ProdevBisReviewBadge
        state={target.state}
        pending={pendingFor(target)}
        onSelect={(status) => void selectStatus(target, status)}
      />
    );
  };
  const linkedFimaSearch = React.useRef<string | null>(null);
  React.useEffect(() => {
    if (!fimaDiary || linkedFimaSearch.current === siteId) return;
    linkedFimaSearch.current = siteId ?? null;
    const query = new URLSearchParams(window.location.search).get("q")?.trim();
    if (!query) return;
    setKeywordFilter(query);
    if (keywordInputRef.current) keywordInputRef.current.value = query;
  }, [fimaDiary, siteId]);
  const fimaFilterOptions = useFimaDiaryFilterOptions(siteId, fimaDiary, optionsRevision, fimaClientData?.rows);
  const ancillaryDiaryEnabled = configSiteId === siteId && hasLoadedRowsOnce && !fimaDiary;
  const workRows = React.useMemo(
    () => sbStommeReview ? rows.filter(row => !isSbStommeRegisterRow(row)) : rows,
    [rows, sbStommeReview],
  );
  const planner = useConstructionPlanner(siteId, !isZtcFlow && ancillaryDiaryEnabled, workRows);
  const knownOrganizationId = initialLimeniProject?.settings.organizationId;
  const beginHours = useBeginHours(
    ancillaryDiaryEnabled &&
      knownOrganizationId === LIMENI_ORGANIZATION_ID
      ? siteId
      : null,
    workRows,
  );
  const fimaCurrentRows = React.useRef(rows);
  fimaCurrentRows.current = rows;
  const fimaCurrentSelection = React.useRef(fimaSelectedRow);
  fimaCurrentSelection.current = fimaSelectedRow;
  const updateFimaCollaboration = React.useCallback((id: string, state: FimaCollaboration) => {
    const previous = fimaCurrentRows.current.find(row => row.id === id)?.fimaCollaboration ?? (fimaCurrentSelection.current?.id === id ? fimaCurrentSelection.current.fimaCollaboration : undefined);
    if (state.version > (previous?.version ?? 0) || (state.bisMaterials?.fetchedAt ?? "") > (previous?.bisMaterials?.fetchedAt ?? "")) fimaPages.clear();
    setFimaSelectedRow(row => row?.id === id ? { ...row, fimaCollaboration: mergeFimaCollaboration(row.fimaCollaboration, state) } : row);
    setRows((previous) => previous.map((row) => {
      if (row.id !== id || (row.fimaCollaboration?.version ?? 0) > state.version) return row;
      return { ...row, fimaCollaboration: mergeFimaCollaboration(row.fimaCollaboration, state) };
    }));
    onFimaRowsChange?.([{ id, fimaCollaboration: state }]);
  }, [fimaPages, onFimaRowsChange]);
  const updateFimaField = React.useCallback((id: string, field: FimaInlineField, value: string | number | null) => {
    fimaPages.clear();
    setFimaSelectedRow(row => row?.id === id ? { ...row, [field]: value } : row);
    setRows(previous => previous.map(row => row.id === id ? { ...row, [field]: value } : row));
    onFimaRowsChange?.([{ id, [field]: value }]);
  }, [fimaPages, onFimaRowsChange]);
  const fitDiaryTable = !isZtcFlow && configSiteId === siteId && defaultMap?.otherSettings?.fitDiaryTableToWidth === true;
  const calculateDiaryRecordCost = React.useMemo(() => {
    if (sbStommeReview) return (row: DiaryRow) => row.sbStommeActualCost ?? null;
    const calculateCost = createDefaultConstructionRecordCostCalculator(defaultMap);
    return (row: DiaryRow) => calculateCost(row).actualCost;
  }, [defaultMap, sbStommeReview]);
  const [tableHeads, setTableHeads] = React.useState<string[]>([]);
  const [tableRows, setTableRows] = React.useState<any[]>([]);
  const [screenWidth, setScreenWidth] = React.useState<number>(150);

  const handleKeywordInputChange = React.useCallback(
    (event: React.ChangeEvent<HTMLInputElement>) => {
      const nextValue = event.target.value;
      if (keywordDebounceRef.current) {
        window.clearTimeout(keywordDebounceRef.current);
      }
      if (clientDiary || isZtcFlow) {
        setKeywordFilter(nextValue);
        return;
      }
      keywordDebounceRef.current = window.setTimeout(() => {
        setKeywordFilter(nextValue);
      }, 250);
    },
    [clientDiary, isZtcFlow],
  );

  React.useEffect(
    () => () => {
      if (keywordDebounceRef.current) {
        window.clearTimeout(keywordDebounceRef.current);
      }
    },
    [],
  );

  //------------------------map helpers----------------------------------------------

  type ConfigMap = Record<string, any>;

  function shouldDisplayZeroAsDashes(key: string, config?: ConfigMap) {
    return (
      key === "Amounts" ||
      key === "WorkersInvolved" ||
      key === "TimeInvolved" ||
      isDefaultConstructionActualQuantityField(config, key)
    );
  }

  function isNumericZero(value: unknown) {
    if (value === null || value === undefined || value === "") return false;
    const numericValue =
      typeof value === "number"
        ? value
        : typeof value === "string"
          ? Number(value.trim().replace(",", "."))
          : NaN;

    return Number.isFinite(numericValue) && numericValue === 0;
  }

  function formatZeroDisplayValue(
    key: string,
    value: unknown,
    config?: ConfigMap,
  ) {
    return shouldDisplayZeroAsDashes(key, config) && isNumericZero(value)
      ? "—"
      : null;
  }

  function formatSiteDiaryDisplayValue(
    key: string,
    value: unknown,
    config: ConfigMap,
  ): string {
    if (key === "TimeInvolved" && (clientDiary || sbStommeReview)) {
      return formatDiaryHours(value, dateLocale);
    }
    return (
      formatZeroDisplayValue(key, value, config) ??
      formatValueByConfig(key, value, config)
    );
  }

  function formatNumberedWork(row: DiaryRow, value = row.Works) {
    const label = formatSiteDiaryDisplayValue("Works", value, defaultMap);
    const position = sbStommeReview
      ? row.sbStommePositionCode
      : row.id ? workPositionCodes?.get(row.id) : undefined;
    if (!position || !value) return label;
    if (sbStommeReview) {
      const normalizedLabel = normalizeForma2PositionCode(label).toLocaleLowerCase("lv");
      const code = normalizeForma2PositionCode(position).replace(/\.$/u, "").toLocaleLowerCase("lv");
      if (
        normalizedLabel === code ||
        normalizedLabel.startsWith(`${code} `) ||
        normalizedLabel.startsWith(`${code}. `) ||
        normalizedLabel.startsWith(`${code}:`)
      ) return label;
    }
    return `${position} · ${label}`;
  }

  function formatSiteDiaryCompactMetric(key: string, value: unknown): string {
    if (key === "TimeInvolved" && (clientDiary || sbStommeReview)) {
      return formatDiaryHours(value, dateLocale);
    }
    if (value === null || value === undefined || value === "") return "—";
    return formatZeroDisplayValue(key, value) ?? String(value);
  }

  function formatSiteDiaryCompactHours(
    value: unknown,
    options?: { withUnit?: boolean },
  ): string {
    const formatted = formatSiteDiaryCompactMetric("TimeInvolved", value);
    if (!options?.withUnit || formatted === "—") return formatted;
    return `${formatted} st`;
  }

  function formatValueByConfig(
    key: string,
    value: any,
    config: ConfigMap,
  ): string {
    if (value === null || value === undefined || value === "") {
      return "";
    }

    const renderAs = config?.[key]?.customSettings?.renderAs;

    // Try to convert to Date
    const d = value instanceof Date ? value : new Date(value);

    if (Number.isNaN(d.getTime())) {
      // Not a valid date → return as string
      return String(value);
    }

    // Day → dd.mm.yyyy
    if (renderAs === "Day") {
      const dd = String(d.getDate()).padStart(2, "0");
      const mm = String(d.getMonth() + 1).padStart(2, "0");
      const yyyy = d.getFullYear();

      return `${dd}.${mm}.${yyyy}`;
    }

    // Time → HH:mm
    if (renderAs === "Time") {
      const hh = String(d.getHours()).padStart(2, "0");
      const min = String(d.getMinutes()).padStart(2, "0");

      return `${hh}:${min}`;
    }

    // Default → just string
    return String(value);
  }

  function formatZtcTimeValue(value: any): string {
    if (value === null || value === undefined || value === "") {
      return "";
    }

    const d = value instanceof Date ? value : new Date(value);
    if (Number.isNaN(d.getTime())) {
      return String(value);
    }

    const hh = String(d.getHours()).padStart(2, "0");
    const min = String(d.getMinutes()).padStart(2, "0");
    return `${hh}:${min}`;
  }

  function getTypeByKey(key: string) {
    return defaultMap[key]?.Type ?? null;
  }

  function getDisplayNameByKey(key: string) {
    if (sbStommeReview && key === "Works") {
      const label = defaultMap[key]?.DisplayName;
      if (label === "Darbi" || (language === "lv" && (!label || label === "Works"))) {
        return diaryWorkLabel;
      }
    }
    if (isSbStommeDiaryQuantityField(key, defaultMap)) {
      const label = defaultMap[key]?.DisplayName;
      if (typeof label === "string" && /^Daudzums\b/u.test(label)) {
        return label.replace(/^Daudzums\b/u, diaryQuantityLabel);
      }
      if (key === "Amounts" && language === "lv" && (!label || label === "Amounts" || label === "Quantity")) {
        return diaryQuantityLabel;
      }
    }
    if (
      defaultMap[key]?.customSettings?.forceDisplayName === true &&
      defaultMap[key]?.DisplayName
    ) {
      return defaultMap[key].DisplayName;
    }

    if (
      defaultMap?.otherSettings?.preferConfigDisplayNames === true &&
      defaultMap[key]?.DisplayName
    ) {
      return defaultMap[key].DisplayName;
    }

    if (Object.hasOwn(localizedHeaderMap, key))
      return localizedHeaderMap[key as keyof typeof localizedHeaderMap];
    return defaultMap[key]?.DisplayName ?? key;
  }

  const localizedHeaderMap =
    language === "lv"
      ? {
          Works: diaryWorkLabel,
          Location: "Lokācija",
          Comments: "Komentāri",
          NumberOfWorkers: "Darbinieku skaits",
          Hours: "Stundas",
          CreatedBy: "Izveidoja",
        }
      : {};

  function isSbStommeDiaryQuantityField(key: string, map: ConfigMap) {
    return (
      sbStommeReview &&
      (key === "Amounts" || isDefaultConstructionActualQuantityField(map, key))
    );
  }

  function getCellWidthByKey(
    key: string,
    map: Record<string, any>,
    fallback = 200,
  ): number {
    if (key === "diaryNumber") return 104;
    if (key === "Photos" && map?.otherSettings?.inlineDiaryPhotos) return 144;
    if (isSbStommeDiaryQuantityField(key, map)) {
      const configuredWidth = Number(map?.[key]?.customSettings?.displayinSiteListWidth);
      return Number.isFinite(configuredWidth)
        ? Math.max(SB_STOMME_DIARY_QUANTITY_WIDTH, configuredWidth)
        : SB_STOMME_DIARY_QUANTITY_WIDTH;
    }
    return map?.[key]?.customSettings?.displayinSiteListWidth ?? fallback;
  }

  type TextAlign = "left" | "center" | "right";

  function getSiteListTextAlignmentByKey(
    key: string,
    map: Record<string, any>,
    fallback: TextAlign = "left",
  ): TextAlign {
    if (compactDiaryTable && (compactDiaryNumericFields.has(key) || isDefaultConstructionActualQuantityField(map, key))) {
      return "right";
    }
    const v = map?.[key]?.customSettings?.displayinSiteListTextAlignment;
    return v === "left" || v === "center" || v === "right" ? v : fallback;
  }

  // PDF loading per day (key = yyyy-mm-dd)
  const [pdfLoadingKey, setPdfLoadingKey] = React.useState<string | null>(null);
  const [bisSendingRowId, setBisSendingRowId] = React.useState<string | null>(
    null,
  );

  const [bisSentRowIds, setBisSentRowIds] = React.useState<Set<string>>(
    new Set(),
  );
  const [bisPickerOpen, setBisPickerOpen] = React.useState(false);
  const [selectedRowForBis, setSelectedRowForBis] =
    React.useState<DiaryRow | null>(null);
  const [legacyBisMaterialOptions, setBisMaterialOptions] = React.useState<
    BisMaterialOption[]
  >([]);
  const [legacyGalleryAttachmentOptions, setGalleryAttachmentOptions] =
    React.useState<GalleryAttachmentOption[]>([]);
  const [selectedAttachmentUrls, setSelectedAttachmentUrls] = React.useState<
    string[]
  >([]);
  const materialQuantitiesRef = React.useRef<Record<string, string>>({});
  const [bisPickerLoading, setBisPickerLoading] = React.useState(false);
  const [attachmentGalleryOpen, setAttachmentGalleryOpen] =
    React.useState(false);
  const [approverDialogOpen, setApproverDialogOpen] = React.useState(false);
  const [approvalLoading, setApprovalLoading] = React.useState(false);
  const [approverOptions, setApproverOptions] = React.useState<BisApprover[]>(
    [],
  );
  const [selectedApproverKeys, setSelectedApproverKeys] = React.useState<
    string[]
  >([]);
  const [approvalRow, setApprovalRow] = React.useState<DiaryRow | null>(null);
  const [bisApprovalStatusByRowId, setBisApprovalStatusByRowId] =
    React.useState<Record<string, string>>({});
  const [copyDialogOpen, setCopyDialogOpen] = React.useState(false);
  const [copyTargetRow, setCopyTargetRow] = React.useState<DiaryRow | null>(
    null,
  );
  const [copyTargetDate, setCopyTargetDate] = React.useState<Date | null>(null);
  const [copyLoading, setCopyLoading] = React.useState(false);
  const [bisSubmitDate, setBisSubmitDate] = React.useState<Date | null>(null);
  const [bisMultipleDayJob, setBisMultipleDayJob] = React.useState(false);
  const [bisSubmitDateTo, setBisSubmitDateTo] = React.useState<Date | null>(
    null,
  );
  const bisSubmitWorksRef = React.useRef("");
  const [bisSubmitAmount, setBisSubmitAmount] = React.useState<string>("1");
  const [bisAmountUnit, setBisAmountUnit] = React.useState("");
  const bisParsedAmount = bisSubmitAmount.trim()
    ? Number(bisSubmitAmount.replace(",", "."))
    : null;
  const [bisInputResetKey, setBisInputResetKey] = React.useState(0);
  const [bisSubmitMeasurement, setBisSubmitMeasurement] =
    React.useState<string>("12");
  const [legacyBisMeasurementOptions, setBisMeasurementOptions] = React.useState<
    Array<{ id: string; name: string }>
  >([]);
  const [legacyBisResponsiblePersonOptions, setBisResponsiblePersonOptions] =
    React.useState<BisResponsiblePersonOption[]>([]);
  const [selectedBisResponsiblePersonKey, setSelectedBisResponsiblePersonKey] =
    React.useState<string>("");
  const [recordsRefreshLoading, setRecordsRefreshLoading] =
    React.useState(false);
  const [bisSyncLoading, setBisSyncLoading] = React.useState(false);
  const [galleryAttachmentPage, setGalleryAttachmentPage] = React.useState(1);
  const [showBisUi, setShowBisUi] = React.useState(true);
  const [selectedRecordIds, setSelectedRecordIds] = React.useState<Set<string>>(
    new Set(),
  );
  React.useEffect(() => { if (siteId) setSelectedRecordIds(new Set()); }, [siteId]);
  const [bulkDeleteLoading, setBulkDeleteLoading] = React.useState(false);
  const [projectCopyTargets, setProjectCopyTargets] = React.useState<
    SiteDiaryProjectCopyTarget[]
  >([]);
  const [projectCopyDialogOpen, setProjectCopyDialogOpen] =
    React.useState(false);
  const [projectCopyTargetId, setProjectCopyTargetId] = React.useState("");
  const [projectCopyLoading, setProjectCopyLoading] = React.useState(false);
  const [projectCopyTargetsLoading, setProjectCopyTargetsLoading] =
    React.useState(false);
  const [excelExportLoading, setExcelExportLoading] =
    React.useState<ExcelExportKind | null>(null);
  const bisUiEnabled = bisEnabled && showBisUi;
  const showDiaryBisColumn = bisUiEnabled || prodevBisReview;
  const mergeDiaryBisStatus = compactDiaryTable || fimaDiary;
  const constructionBisEnabled =
    constructionBisTools && bisUiEnabled && !isZtcFlow && !fimaDiary && configSiteId === siteId;
  const bisSendOptions = useBisSendOptions(siteId, constructionBisEnabled, bisConnectionScope);
  const projectCacheScope = useProjectCacheScope();
  const bisScope = `${projectCacheScope}:${siteId}:${constructionBisEnabled}:${bisConnectionScope ?? ""}`;
  const currentBisScope = React.useRef<string | null>(bisScope);
  currentBisScope.current = bisScope;
  const bisSendPending = React.useRef(false);
  const [bisBackgroundSyncCount, setBisBackgroundSyncCount] = React.useState(0);
  const bisReferences = useBisDiaryReferences(siteId, constructionBisEnabled, bisConnectionScope);
  const bisMaterialOptions = constructionBisEnabled
    ? bisSendOptions.materials.data ?? [] : legacyBisMaterialOptions;
  const galleryAttachmentOptions = constructionBisEnabled
    ? bisSendOptions.attachments.data ?? [] : legacyGalleryAttachmentOptions;
  const bisMeasurementOptions = constructionBisEnabled
    ? bisSendOptions.measurements.data ?? [] : legacyBisMeasurementOptions;
  const bisResponsiblePersonOptions = constructionBisEnabled
    ? bisSendOptions.responsiblePeople.data ?? [] : legacyBisResponsiblePersonOptions;
  React.useEffect(() => {
    currentBisScope.current = bisScope;
    setBisBackgroundSyncCount(0);
    setBisPickerOpen(false);
    setSelectedRowForBis(null);
    return () => {
      currentBisScope.current = null;
    };
  }, [bisScope]);
  React.useEffect(() => {
    setBisSentRowIds(new Set());
    setBisApprovalStatusByRowId({});
  }, [bisConnectionScope]);
  React.useEffect(() => {
    if (!constructionBisEnabled || !bisSendOptions.measurements.data) return;
    const options = bisSendOptions.measurements.data;
    const matching = options.find(option =>
      normalizeDiaryQuantityUnit(option.name) === normalizeDiaryQuantityUnit(bisAmountUnit),
    );
    setBisSubmitMeasurement(current => bisAmountUnit
      ? matching?.id ?? ""
      : options.some(option => option.id === current) ? current : options[0]?.id ?? "",
    );
  }, [constructionBisEnabled, bisSendOptions.measurements.data, bisAmountUnit]);
  React.useEffect(() => {
    if (!constructionBisEnabled || !bisSendOptions.responsiblePeople.data) return;
    const options = bisSendOptions.responsiblePeople.data;
    setSelectedBisResponsiblePersonKey(current => {
      if (options.some(person => `${person.responsiblePersonId}:${person.responsiblePersonType}` === current)) return current;
      const first = options[0];
      return first ? `${first.responsiblePersonId}:${first.responsiblePersonType}` : "";
    });
  }, [constructionBisEnabled, bisSendOptions.responsiblePeople.data]);
  const [bisProjectDocumentIds, setBisProjectDocumentIds] = React.useState<string[]>([]);
  const [bisEstimatePositionId, setBisEstimatePositionId] = React.useState("");
  const selectedEstimate = bisReferences.data?.estimates.find(
    (position) => position.id === bisEstimatePositionId,
  );
  const selectedEstimateMeasurementId = selectedEstimate?.measurementId;
  const bisEstimateMeasurement = selectedEstimateMeasurementId
    ? (bisMeasurementOptions.find(
        (option) => option.id === selectedEstimateMeasurementId,
      ) ?? {
        id: selectedEstimateMeasurementId,
        name:
          selectedEstimate?.measurementUnit ??
          `BIS (${selectedEstimateMeasurementId})`,
      })
    : undefined;
  const bisQuantityUnit =
    bisEstimateMeasurement?.name ??
    bisMeasurementOptions.find((option) => option.id === bisSubmitMeasurement)
      ?.name ??
    bisAmountUnit;
  const applyBisQuantityUnit = (targetUnit: string | undefined) => {
    const patch = reconcileDiaryQuantityUnit(
      {
        Units: bisAmountUnit,
        Amounts: bisSubmitAmount,
        Comments: bisSubmitWorksRef.current,
      },
      targetUnit,
    );
    if (Object.hasOwn(patch, "Amounts"))
      setBisSubmitAmount(String(patch.Amounts ?? ""));
    if (!prodevBisReview && patch.Comments !== undefined) {
      bisSubmitWorksRef.current = patch.Comments.slice(0, 200);
      setBisInputResetKey((value) => value + 1);
    }
    if (targetUnit) setBisAmountUnit(targetUnit);
  };
  const handleBisEstimateChange = (id: string) => {
    const estimate = bisReferences.data?.estimates.find((item) => item.id === id);
    const measurementId = estimate?.measurementId ?? bisSubmitMeasurement;
    const unit =
      estimate?.measurementUnit ??
      bisMeasurementOptions.find((item) => item.id === measurementId)?.name;
    applyBisQuantityUnit(unit);
    setBisEstimatePositionId(id);
  };
  const isZtcSite = isZtcFlow;
  const siteDiaryFlowId = isZtcSite ? "ztc" : "default";
  React.useEffect(() => {
    if (!projectCopyDialogOpen || !siteId || isZtcSite) {
      setProjectCopyTargets([]);
      setProjectCopyTargetId("");
      setProjectCopyTargetsLoading(false);
      return;
    }

    let cancelled = false;
    setProjectCopyTargetsLoading(true);

    getSiteDiaryProjectCopyTargets(siteId, { flowId: siteDiaryFlowId })
      .then((targets) => {
        if (cancelled) return;
        setProjectCopyTargets(targets);
        setProjectCopyTargetId((current) =>
          current && targets.some((target) => target.id === current)
            ? current
            : "",
        );
      })
      .catch((error: any) => {
        if (cancelled) return;
        setProjectCopyTargets([]);
        setProjectCopyTargetId("");
        toast.error(
          error?.message ?? toastMessages.failedLoadProjectCopyTargets,
        );
      })
      .finally(() => {
        if (!cancelled) {
          setProjectCopyTargetsLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [
    isZtcSite,
    projectCopyDialogOpen,
    siteDiaryFlowId,
    siteId,
    toastMessages.failedLoadProjectCopyTargets,
  ]);

  const ztcQualityDisplayStateByRowId = React.useMemo(
    () => (isZtcSite ? buildZtcQualityDisplayStateByRowId(rows) : new Map()),
    [isZtcSite, rows],
  );
  const ztcDatePickerProps = React.useMemo(() => {
    const year = new Date().getFullYear();
    return isZtcSite
      ? {
          captionLayout: "dropdown" as const,
          startMonth: new Date(year - 10, 0),
          endMonth: new Date(year + 5, 11),
        }
      : {};
  }, [isZtcSite]);
  const ztc = useZtcSiteDiaryFlow({
    enabled: isZtcSite,
    managedRates: isZtcSite,
    ratesData: ztcWorkspace.data,
    onRatesSaved: ztcWorkspace.resource?.updateRates,
    onPayrollSaved: ztcWorkspace.resource?.updatePayroll,
    siteId,
    rows,
    setRows,
    setViewMode,
    setProjectFilter: setFloorFilter,
    setElementFilter,
    setWorkerFilter,
  });

  const ztcFilters = React.useMemo(() => ({
    projectName: floorFilter,
    elementName: elementFilter,
    workerName: workerFilter,
    workName: workFilter,
    keyword: keywordFilter,
    dateFrom,
    dateTo,
  }), [floorFilter, elementFilter, workerFilter, workFilter, keywordFilter, dateFrom, dateTo]);
  const ztcDiaryView = React.useMemo(
    () => isZtcSite ? createZtcDiaryView(rows, ztc.defaultRates) : null,
    [isZtcSite, rows, ztc.defaultRates],
  );
  const ztcSelection = React.useMemo(
    () => ztcDiaryView?.select(ztcFilters),
    [ztcDiaryView, ztcFilters],
  );
  const ztcFilterOptions = ztcSelection?.options ?? EMPTY_ZTC_FILTER_OPTIONS;
  const ztcSummaryFilterKey = JSON.stringify({
    projectName: floorFilter,
    elementName: elementFilter,
    workerName: workerFilter,
    workName: workerFilter !== "__ALL__" ? workFilter : null,
    keyword: workerFilter !== "__ALL__" ? keywordFilter : null,
    dateFrom: workerFilter !== "__ALL__" ? dateFrom : null,
    dateTo: workerFilter !== "__ALL__" ? dateTo : null,
  });
  const ztcSelectedScopeSummary = React.useMemo(
    () => ztcDiaryView?.summary(JSON.parse(ztcSummaryFilterKey)) ?? null,
    [ztcDiaryView, ztcSummaryFilterKey],
  );
  const clientSummaryData=React.useMemo(() => clientDiary && defaultMap ? {rows,config:defaultMap as Record<string,unknown>} : undefined,[clientDiary,rows,defaultMap]);
  const defaultConstructionSummary = useDefaultConstructionSiteDiarySummary({
    clientData:clientSummaryData,
    enabled: !isZtcSite && ancillaryDiaryEnabled,
    showProjectSummary: !sbStommeReview,
    siteId,
    organizationLanguage,
    refreshKey: rows,
    optionsRevision,
    locationFilter: floorFilters.length === 1 ? floorFilter : "__ALL__",
    workFilter: workFilters.length === 1 ? workFilter : "__ALL__",
    setViewMode,
    setLocationFilter: setFloorFilter,
    setWorkFilter,
  });
  const renderZtcWorkName = React.useCallback(
    (row: DiaryRow, fallback: string) => {
      const display = getZtcRateTaskDisplayForRow(row, ztc.defaultRates);
      const primary = display.rateTask || fallback;
      const extracted = display.extractedTask;

      return (
        <span className="block min-w-0">
          <span className="block line-clamp-2">{primary}</span>
          {extracted ? (
            <span
              className="mt-0.5 block truncate text-[10px] font-normal leading-tight text-muted-foreground"
              title={`Bilde: ${extracted}`}
            >
              Bilde: {extracted}
            </span>
          ) : null}
        </span>
      );
    },
    [ztc.defaultRates],
  );
  const handleZtcWorkerFilterChange = React.useCallback((value: string) => {
    setWorkerFilter(value);
  }, []);
  const openZtcWorkerDetails = React.useCallback(
    (workerName: string | null | undefined) => {
      const normalizedWorker = String(workerName ?? "").trim();
      if (!normalizedWorker || normalizedWorker === "N/A") return;

      setViewMode("list");
      setWorkerFilter(normalizedWorker);
    },
    [],
  );
  const reloadFilledDays = React.useCallback(() => {
    if (!siteId || viewMode !== "calendar") {
      setFilledDays([]);
      return;
    }
    if (clientDiary) {
      const cachedRows = linkedBisRows?.length ? rows : limeniProjectSeed.current?.diary.rows ?? rows;
      setFilledDays([...new Set(cachedRows.flatMap(row => {
        const date = row.Date ? new Date(row.Date) : null;
        return date && date.getFullYear() === currentYear && date.getMonth() === currentMonth ? [date.getDate()] : [];
      }))]);
      return;
    }
    if (isZtcSite) {
      setFilledDays(getZtcWorkspaceFilledDays(ztcWorkspace.data, currentYear, currentMonth));
      return;
    }
    if (fimaClientData) {
      setFilledDays([...new Set(fimaClientData.rows.flatMap(row => {
        const date = row.Date ? new Date(row.Date) : null;
        return date && date.getFullYear() === currentYear && date.getMonth() === currentMonth ? [date.getDate()] : [];
      }))]);
      return;
    }
    getFilledDays({
      siteId,
      year: currentYear,
      month: currentMonth,
      flowId: siteDiaryFlowId,
    }).then(setFilledDays);
  }, [siteId, currentMonth, currentYear, siteDiaryFlowId, viewMode, fimaClientData, isZtcSite, ztcWorkspace.data,clientDiary,rows,initialLimeniProject,linkedBisRows]);

  const fimaFilterKey = JSON.stringify({
    dateFrom: dateFrom ? toLocalDateKey(dateFrom) : null,
    dateTo: dateTo ? toLocalDateKey(dateTo) : null,
    workFilter,
    floorFilter,
    keyword: keywordFilter.trim(),
    ...Object.fromEntries(Object.entries(fimaFilters).filter(([, value]) => Boolean(value))),
  });
  const hasFimaFilters = Boolean(
    dateFrom || dateTo || workFilter !== "__ALL__" || floorFilter !== "__ALL__" ||
    keywordFilter.trim() || Object.values(fimaFilters).some(Boolean)
  );
  const diarySelectionFilters = React.useMemo(
    () => ({
      ...(multiSelectDiaryFilters ? { workFilters, floorFilters } : { workFilter, floorFilter }),
      ...(sbStommeReview ? { sbStommeWorkerFilters: sbStommeWorkerKeys } : {}),
      ...(includesDeviations && deviationStatus !== "all" ? { sbStommeDeviationStatus: deviationStatus } : {}),
      ...(includesInspections && inspectionStatus !== "all" ? { sbStommeInspectionStatus: inspectionStatus } : {}),
    }),
    [
      multiSelectDiaryFilters,
      workFilter,
      workFilters,
      floorFilter,
      floorFilters,
      sbStommeReview,
      sbStommeWorkerKeys,
      includesDeviations,
      deviationStatus,
      includesInspections,
      inspectionStatus,
    ],
  );
  const remoteQueryKey = JSON.stringify(clientDiary || isZtcSite ? {} : {
    ...diarySelectionFilters,
    dateFrom: dateFrom ? toLocalDateKey(dateFrom) : undefined,
    dateTo: dateTo ? toLocalDateKey(dateTo) : undefined,
    elementFilter: isZtcSite ? elementFilter : undefined,
    workerFilter: isZtcSite ? workerFilter : undefined,
    keyword: keywordFilter, page: listPage,
    ...(fimaDiary ? fimaFilters : {}),
  });
  const refreshRowsWithBisSync = React.useCallback(
    async (options?: { skipSync?: boolean; useCache?: boolean; invalidateCache?: boolean }) => {
      const requestId = ++diaryRowsRequestRef.current;
      sbStommeApprovalsDuringLoad.current.clear();
      deviationResolutionsDuringLoad.current.clear();
      inspectionUpdatesDuringLoad.current.clear();
      ++mediaOnlyRequestRef.current;
      if (!siteId) {
        setMediaOnlyDays([]);
        return [];
      }
      if (fimaClientData) {
        const snapshot = !options?.useCache && onFimaSync ? (await onFimaSync()) ?? fimaClientData : fimaClientData;
        const filters = JSON.parse(remoteQueryKey);
        const page = selectFimaDiaryPage(snapshot, filters);
        setRows(page.rows);
        setListTotalCount(page.totalCount);
        setListTotalPages(page.totalPages);
        if (page.page !== filters.page) setListPage(page.page);
        setBisApprovalStatusByRowId(Object.fromEntries(page.rows.map(row => [row.id,row.bisStatus ?? ""])));
        setLoadedFimaQuery(`${siteId}:${remoteQueryKey}`);
        setMediaOnlyDays([]);
        return page.rows;
      }
      if (isZtcSite) {
        const resource = ztcWorkspace.resource;
        if (!resource) return [];
        if (options?.invalidateCache) resource.invalidate();
        const cached = resource.getSnapshot().data;
        const snapshot = options?.useCache && cached ? cached : await resource.refresh();
        return snapshot.rows as DiaryRow[];
      }
      const isFima = !sbStommeReview && !isZtcSite && fimaConfig.current?.key === `${siteId}:${siteDiaryFlowId}:${optionsRevision}` && fimaConfig.current.enabled;
      if (bisUiEnabled && !options?.skipSync && !isFima) {
        await syncDeletedSiteDiaryBisRecords(siteId);
      }
      if (clientDiary) {
        const seed = limeniProjectSeed.current;
        const readSnapshot = seed && seed.settings.organizationId !== LIMENI_ORGANIZATION_ID ? getConstructionDiarySnapshot : getLimeniDiarySnapshot;
        const cachedDiary = options?.useCache && seed?.settings.siteId === siteId &&
          (!seed.bootstrap || (!loadDiaryHistory && completeDiarySiteId.current !== siteId)) ? seed : null;
        const result = cachedDiary ? cachedDiary.diary : await readSnapshot(siteId);
        if (diaryRowsRequestRef.current !== requestId) return result.rows;
        if (!cachedDiary?.bootstrap) {
          completeDiarySiteId.current = siteId;
          setHistoryLoadedSiteId(siteId);
        }
        diaryLastLoaded.current = Date.now();
        setRows(result.rows);
        setClientMediaPhotos(result.mediaPhotos);
        setDiarySnapshotSiteId(siteId);
        setBisApprovalStatusByRowId(Object.fromEntries(result.rows.map((row) => [row.id, row.bisStatus ?? ""])));
        return result.rows;
      }
      const remoteFilters = JSON.parse(remoteQueryKey);
      const commonOptions = {
        flowId: siteDiaryFlowId,
        ...remoteFilters,
        ...(sbStommeReview ? { sbStommeReview: true } : {}),
      };
      const canShowMediaOnlyDays =
        !remoteFilters.workFilters?.length && (!remoteFilters.workFilter || remoteFilters.workFilter === "__ALL__") &&
        !remoteFilters.sbStommeWorkerFilters?.length &&
        (!isZtcSite || remoteFilters.elementFilter === "__ALL__") &&
        (!isZtcSite || remoteFilters.workerFilter === "__ALL__") &&
        (!isZtcSite || remoteFilters.floorFilter === "__ALL__");
      const pageKey = `${siteId}:${remoteQueryKey}`;
      const pageScope = `${siteId}:${siteDiaryFlowId}:${optionsRevision}`;
      if (fimaPageScope.current !== pageScope) {
        fimaPages.clear();
        if (fimaPrefetchTimer.current) clearTimeout(fimaPrefetchTimer.current);
        fimaPageScope.current = pageScope;
      }
      if (!options?.useCache) {
        fimaPages.clear();
        if (fimaPrefetchTimer.current) clearTimeout(fimaPrefetchTimer.current);
      }
      const bootstrap = initialFimaPage.current;
      if (bootstrap) {
        initialFimaPage.current = null;
        if (isFima && options?.useCache && optionsRevision === 0 && bootstrap.siteId === siteId && remoteFilters.page === 1 && !remoteFilters.dateFrom && !remoteFilters.dateTo && !remoteFilters.keyword && remoteFilters.workFilter === "__ALL__" && remoteFilters.floorFilter === "__ALL__" && !remoteFilters.review && !remoteFilters.bis && !remoteFilters.bisStatus && !remoteFilters.materials && !remoteFilters.examples) {
          fimaPages.seed(pageKey, bootstrap.page);
        }
      }
      const fimaParams = (page: number) => {
        const params = new URLSearchParams({ project: siteId, view: "project", page: String(page) });
        for (const [key, value] of Object.entries({ q: remoteFilters.keyword, from: remoteFilters.dateFrom, to: remoteFilters.dateTo, work: remoteFilters.workFilter, floor: remoteFilters.floorFilter, review: remoteFilters.review, bis: remoteFilters.bis, bisStatus: remoteFilters.bisStatus, materials: remoteFilters.materials, examples: remoteFilters.examples })) {
          if (typeof value === "string" && value && value !== "__ALL__") params.set(key, value);
        }
        return params;
      };
      const cachedPage = options?.useCache && sbClient?.read("journal", remoteQueryKey).data;
      const result = sbClient
        ? cachedPage || await sbClient.load("journal", remoteQueryKey, !options?.useCache)
        : isFima
          ? await fimaPages.load(pageKey, signal => fetchFimaPage<Awaited<ReturnType<typeof getSiteDiaryRecordsPage>>>(fimaParams(remoteFilters.page), signal))
          : await getSiteDiaryRecordsPage(siteId, {
              ...commonOptions,
              page: remoteFilters.page,
              pageSize: SITE_DIARY_LIST_PAGE_SIZE,
            });
      const fimaLoaded = !isZtcSite && (isFima || (fimaConfig.current?.key === pageScope && fimaConfig.current.enabled));
      if (fimaLoaded && !sbStommeReview) {
        if (!isFima) fimaPages.seed(pageKey, result);
        if (fimaPrefetchTimer.current) clearTimeout(fimaPrefetchTimer.current);
        if (result.page < result.totalPages) {
          fimaPrefetchTimer.current = setTimeout(() => {
            if (document.visibilityState === "hidden") return;
            const nextFilters = { ...remoteFilters, page: result.page + 1 };
            void fimaPages.load(`${siteId}:${JSON.stringify(nextFilters)}`, signal => fetchFimaPage<Awaited<ReturnType<typeof getSiteDiaryRecordsPage>>>(fimaParams(result.page + 1), signal)).catch(() => {});
          }, 400);
        }
      }
      const data: DiaryRow[] = result.rows || [];
      if (diaryRowsRequestRef.current !== requestId) return data;
      if (sbClient?.editing() && !options?.useCache) {
        sbClient.invalidate("journal");
        return data;
      }
      const approvalPatches = sbStommeApprovalsDuringLoad.current;
      const deviationPatches = deviationResolutionsDuringLoad.current;
      const inspectionPatches = inspectionUpdatesDuringLoad.current;
      const nextRows = approvalPatches.size || deviationPatches.size || inspectionPatches.size
        ? data.map((row) => applyInspectionUpdate(
            applyDeviationResolution(
              applySbStommeApproval(row, row.id ? approvalPatches.get(row.id) : undefined),
              row.id ? deviationPatches.get(row.id) : undefined,
            ),
            row.id ? inspectionPatches.get(row.id) : undefined,
          ))
        : data;
      approvalPatches.clear();
      deviationPatches.clear();
      inspectionPatches.clear();
      if (fimaLoaded) setLoadedFimaQuery(pageKey);
      if (fimaLoaded && result.page !== remoteFilters.page) setListPage(result.page);
      if (sbStommeReview) {
        diaryLastLoaded.current = Date.now();
        if (sbClient) {
          appliedSbPage.current = result;
          if (sbClient.read("config").data) {
            setError(null);
            setHasLoadedRowsOnce(true);
          }
        }
        if (remoteFilters.page > result.totalPages) setListPage(result.totalPages);
      }
      setRows(nextRows);
      setListTotalCount(result.totalCount ?? 0);
      setListTotalPages(result.totalPages ?? 1);
      setBisApprovalStatusByRowId(
        Object.fromEntries(
          (data || [])
            .filter((row) => row.id)
            .map((row) => [row.id as string, row.bisStatus ?? ""]),
        ),
      );

      const mediaRequestId = ++mediaOnlyRequestRef.current;
      if (!canShowMediaOnlyDays || fimaLoaded) {
        setMediaOnlyDays([]);
      } else {
        const cachedMedia = sbClient?.read("media", remoteQueryKey).data;
        if (cachedMedia) setMediaOnlyDays(cachedMedia);
        void (sbClient ? sbClient.load("media", remoteQueryKey, !options?.useCache) : getSiteDiaryMediaOnlyDays(siteId, commonOptions))
          .then((mediaOnlyResult) => {
            if (mediaOnlyRequestRef.current === mediaRequestId) {
              setMediaOnlyDays(mediaOnlyResult);
            }
          })
          .catch((mediaError) => {
            console.warn(
              "[site-diary] deferred media summary failed",
              mediaError,
            );
          });
      }
      return nextRows;
    },
    [
      bisUiEnabled,
      clientDiary,
      loadDiaryHistory,
      remoteQueryKey,
      isZtcSite,
      siteDiaryFlowId,
      siteId,
      optionsRevision,
      fimaPages,
      fimaClientData,
      onFimaSync,
      sbStommeReview,
      sbClient,
      ztcWorkspace.resource,
    ],
  );

  function showOrdinaryDiaryActions(row: DiaryRow) {
    return !sbStommeReview && !row.externalBisRecordUrl &&
      (!row.sbStommeReview || Boolean(row.sbStommeReview.revision));
  }

  function renderDiaryRowMenuItems(
    row: DiaryRow,
    date: Date,
    layout: "desktop" | "mobile",
  ) {
    const fullMenu = layout === "desktop" || bisUiEnabled;
    return (
      <>
        {fullMenu && !isZtcSite && defaultMap?.otherSettings?.inlineDiaryPhotos ? (
          <DiaryPhotoUploadMenuItem
            siteId={siteId}
            recordId={row.id}
            language={language}
            onUploaded={(photos) =>
              setRows((current) =>
                current.map((item) =>
                  item.id === row.id
                    ? {
                        ...item,
                        Photos: [...new Set([...(item.Photos ?? []), ...photos])],
                      }
                    : item,
                ),
              )
            }
          />
        ) : null}
        {fullMenu && !row.sbStommeReview ? (
          <DropdownMenuItem onClick={() => openRecordDialog(row, date)}>
            {t.edit}
          </DropdownMenuItem>
        ) : null}
        <DropdownMenuItem onClick={() => openCopyDialog(row)} disabled={!row.id}>
          {t.copyToDate}
        </DropdownMenuItem>
        {fullMenu && !isZtcSite ? (
          <DropdownMenuItem
            onClick={() => selectRecordForProjectCopy(row)}
            disabled={!row.id}
          >
            {t.copyToProject}
          </DropdownMenuItem>
        ) : null}
        {fullMenu ? (
          <DropdownMenuItem
            onClick={() => handleDeleteRecord(row)}
            disabled={!row.id}
          >
            Delete
          </DropdownMenuItem>
        ) : null}
        {bisUiEnabled ? (
          <DropdownMenuItem
            onClick={() => handleOpenRecordInBis(row)}
            disabled={!row.BISId}
          >
            <ExternalLink
              className={layout === "mobile" ? "mr-2 h-3 w-3" : "mr-2 h-3.5 w-3.5"}
            />
            {t.openInBis}
          </DropdownMenuItem>
        ) : null}
      </>
    );
  }

  function renderSbStommeRowActions(
    row: DiaryRow,
    date: Date,
    layout: "desktop" | "mobile",
  ) {
    const { id, sbStommeReview: review } = row;
    const asCells = layout === "desktop";
    const fallback = asCells ? <SbStommeDiaryActions asCells /> : null;
    if (!sbStommeReview || !siteId || !id || row.externalBisRecordUrl) return fallback;
    if (row.sbStommeDeviation) {
      return (
        <React.Suspense fallback={fallback}>
          <SbStommeDeviationDiaryActions
            asCells={asCells}
            siteId={siteId}
            report={row.sbStommeDeviation}
            language={language}
            onResolved={(resolvedAt) => {
              sbClient?.invalidate("journal", "owner");
              deviationResolutionsDuringLoad.current.set(id, resolvedAt);
              setRows((current) => current.map((item) =>
                item.id === id ? applyDeviationResolution(item, resolvedAt) : item,
              ));
              if (includesDeviations && deviationStatus === "open") {
                void refreshRowsWithBisSync({ skipSync: true }).catch(() => {
                  toast.error("Neizdevās atjaunot ierakstus.");
                });
              }
            }}
          />
        </React.Suspense>
      );
    }
    if (row.sbStommeInspection) {
      const report = row.sbStommeInspection;
      const reload = () => {
        void refreshRowsWithBisSync({ skipSync: true }).catch(() => {
          toast.error("Neizdevās atjaunot ierakstus.");
        });
      };
      return (
        <React.Suspense fallback={fallback}>
          <SbStommeInspectionDiaryActions
            asCells={asCells}
            siteId={siteId}
            report={report}
            onReload={reload}
            onUpdated={(updated) => {
              inspectionUpdatesDuringLoad.current.set(id, updated);
              sbStommeCache.inspections.invalidate(siteId);
              setRows((current) => current.map(item =>
                item.id === id ? applyInspectionUpdate(item, updated) : item,
              ));
              const next = updated.sbStommeInspection;
              if (
                new Date(report.inspectionDate).getTime() !== new Date(next.inspectionDate).getTime() ||
                (includesInspections && inspectionStatus !== "all" &&
                  Boolean(next.approvedAt) !== (inspectionStatus === "approved")) ||
                (keywordFilter && !diaryRowMatchesKeyword(updated, keywordFilter))
              ) reload();
            }}
          />
        </React.Suspense>
      );
    }
    const canManage = review ? Boolean(review.revision) : Boolean(sbStommeRole);
    return (
      <React.Suspense fallback={fallback}>
        <SbStommeLegacyReviewActions
          asCells={asCells}
          siteId={siteId}
          entryId={id}
          review={review}
          language={language}
          menuItems={
            canManage
              ? renderDiaryRowMenuItems(row, date, layout)
              : undefined
          }
          onApproved={(previousRevision, revision) => {
            const approval = { previousRevision, revision };
            sbStommeApprovalsDuringLoad.current.set(id, approval);
            setRows((current) => current.map((item) =>
              item.id === id ? applySbStommeApproval(item, approval) : item,
            ));
            sbStommeCache.diary.invalidate(siteId);
            sbStommeCache.forma2.invalidate(siteId);
            sbStommeCache.workAnalysis.invalidate(siteId);
          }}
          onSaved={() => {
            sbStommeCache.diary.invalidate(siteId);
            sbStommeCache.forma2.invalidate(siteId);
            sbStommeCache.workAnalysis.invalidate(siteId);
            sbStommeCache.gallery.invalidate(siteId);
            setFilterOptionsRevision((revision) => revision + 1);
            void refreshRowsWithBisSync({ skipSync: true }).catch(() => {
              toast.error(language === "lv"
                ? "Ieraksts saglabāts. Atjaunojiet ierakstus, lai redzētu labojumus."
                : "Record saved. Refresh the records to see the changes.");
            });
          }}
        />
      </React.Suspense>
    );
  }

  function renderSbStommeDiaryAuthor(row: DiaryRow) {
    if (!sbStommeReview) return null;
    const author = row.createdBy?.trim();
    return author && author !== "N/A" ? (
      <span className="mt-1 block text-xs text-muted-foreground">{author}</span>
    ) : null;
  }

  function formatSbStommePlanValue(row: DiaryRow, field: keyof SbStommeWorkPlan) {
    const value = row.sbStommePlan?.[field];
    if (value == null) return "—";
    return field === "hourlyCost"
      ? costFormatter.format(value)
      : timeNormFormatter.format(value);
  }

  React.useEffect(() => {
    if (!clientDiary || !initialLimeniProject || initialLimeniProject.version === limeniProjectSeed.current?.version || diarySaveSnapshot.items.length || dialogOpen) return;
    limeniProjectSeed.current = initialLimeniProject;
    void refreshRowsWithBisSync({ skipSync: true, useCache: true }).catch(() => {});
  }, [initialLimeniProject, clientDiary, diarySaveSnapshot.revision, diarySaveSnapshot.items.length, dialogOpen, refreshRowsWithBisSync]);

  const queueAcknowledgedRevision = React.useRef(0);
  React.useLayoutEffect(() => {
    if (!diarySaveSnapshot.revision || diarySaveSnapshot.revision === queueAcknowledgedRevision.current) return;
    const acknowledged = {
      ...diarySaveSnapshot.confirmed,
      rows: diarySaveSnapshot.confirmed.rows.filter(row => diarySaveSnapshot.confirmedRevisions[row.id] > queueAcknowledgedRevision.current),
    };
    queueAcknowledgedRevision.current = diarySaveSnapshot.revision;
    ++diaryRowsRequestRef.current;
    diaryLastLoaded.current = Date.now();
    setRows(current => mergeDiaryEditChanges(current, acknowledged));
    onFimaRowsChange?.(acknowledged.rows as unknown as ConstructionDiaryListRow[], acknowledged.deletedIds);
    reloadFilledDays();
    const awaitingHistory = loadDiaryHistory && completeDiarySiteId.current !== siteId;
    if (awaitingHistory || (!clientDiary && !fimaClientData)) {
      void refreshRowsWithBisSync({ skipSync: true }).catch((error) => {
        if (awaitingHistory) setError(error instanceof Error ? error.message : language === "lv" ? "Neizdevās ielādēt vecākus ierakstus." : "Could not load older records.");
      });
    }
  }, [diarySaveSnapshot.revision, diarySaveSnapshot.confirmed, diarySaveSnapshot.confirmedRevisions, clientDiary, reloadFilledDays, refreshRowsWithBisSync, onFimaRowsChange, fimaClientData, loadDiaryHistory, siteId, language]);
  React.useEffect(() => {
    const reload = () => { void refreshRowsWithBisSync({ skipSync: true }).catch(() => {}); };
    window.addEventListener("construction-diary-queue-discarded", reload);
    return () => window.removeEventListener("construction-diary-queue-discarded", reload);
  }, [refreshRowsWithBisSync]);

  React.useEffect(() => {
    if (fimaDiary) return;
    setListPage(1);
  }, [
    dateFrom,
    dateTo,
    workFilters,
    deviationStatus,
    inspectionStatus,
    floorFilters,
    elementFilter,
    workerFilter,
    sbStommeWorkerFilters,
    keywordFilter,
    fimaFilters,
    fimaDiary,
  ]);

  React.useLayoutEffect(() => {
    if (!fimaDiary) {
      previousFimaView.current = null;
      return;
    }
    const previous = previousFimaView.current;
    if (previous?.siteId === siteId && previous.key !== fimaFilterKey) {
      setListPage(changeFimaFilters(previous.filtered, hasFimaFilters, previous.page));
    }
    previousFimaView.current = {
      siteId,
      key: fimaFilterKey,
      filtered: hasFimaFilters,
      page: listPage,
    };
  }, [fimaDiary, siteId, fimaFilterKey, hasFimaFilters, listPage, changeFimaFilters]);

  React.useLayoutEffect(() => {
    if (
      fimaDiary && !hasFimaFilters && !loading && !error &&
      loadedFimaQuery === `${siteId}:${remoteQueryKey}`
    ) restoreFimaPosition();
  }, [fimaDiary, hasFimaFilters, loading, error, siteId, remoteQueryKey, loadedFimaQuery, restoreFimaPosition]);

  React.useEffect(() => {
    setHasLoadedRowsOnce(false);
    setShowDelayedListSkeleton(false);
  }, [siteId]);

  React.useEffect(() => {
    if (!fimaDiary && !isZtcSite && listPage > serverListTotalPages) {
      setListPage(Math.max(1, serverListTotalPages));
    }
  }, [fimaDiary, isZtcSite, listPage, serverListTotalPages]);

  React.useEffect(() => {
    if (!loading || !hasLoadedRowsOnce) {
      setShowDelayedListSkeleton(false);
      return;
    }

    const timeout = window.setTimeout(() => {
      setShowDelayedListSkeleton(true);
    }, 250);

    return () => {
      window.clearTimeout(timeout);
    };
  }, [hasLoadedRowsOnce, loading]);

  // Load filled days for calendar
  React.useEffect(() => {
    let cancelled = false;
    async function fetchFilledDays() {
      if (!siteId || viewMode !== "calendar") {
        setFilledDays([]);
        return;
      }
      if (fimaClientData || isZtcSite || clientDiary) {
        reloadFilledDays();
        return;
      }
      const days = await getFilledDays({
        siteId,
        year: currentYear,
        month: currentMonth,
        flowId: siteDiaryFlowId,
      });
      if (!cancelled) setFilledDays(days);
    }
    fetchFilledDays();
    return () => {
      cancelled = true;
    };
  }, [siteId, currentMonth, currentYear, siteDiaryFlowId, viewMode, fimaClientData, reloadFilledDays, isZtcSite,clientDiary]);

  React.useEffect(() => {
    if (!isZtcSite) return;
    const snapshot = ztcWorkspace.data;
    if (!snapshot) {
      ztcRowsScope.current = null;
      appliedZtcSnapshot.current = null;
      setRows([]);
      setMediaOnlyDays([]);
      setHasLoadedRowsOnce(false);
      setLoading(ztcWorkspace.hydrating || ztcWorkspace.refreshing);
      setError(ztcWorkspace.error);
      return;
    }
    setLoading(false);
    setError(null);
    if (dialogOpen || appliedZtcSnapshot.current === snapshot) return;
    appliedZtcSnapshot.current = snapshot;
    ztcRowsScope.current = ztcWorkspace.key;
    ztc.applyLoadedRows(snapshot.rows as DiaryRow[]);
    const cfg = snapshot.config;
    setMap(cfg);
    setConfigSiteId(siteId);
    setScreenWidth((cfg.otherSettings as Record<string, number>)?.displaySiteListWidth ?? 140);
    const fields = getRenderableFieldsOrdered(cfg);
    const settings = cfg.otherSettings as Record<string, unknown> | undefined;
    setTableHeads(settings?.hideCreatedAtInSiteList === true ? fields : ["createdAt", ...fields]);
    setMediaOnlyDays(snapshot.mediaOnlyDays);
    setHasLoadedRowsOnce(true);
  }, [isZtcSite, siteId, ztcWorkspace.key, ztcWorkspace.data, ztcWorkspace.hydrating, ztcWorkspace.refreshing, ztcWorkspace.error, dialogOpen, ztc.applyLoadedRows]);

  const ztcOptionsRevision = React.useRef({ resource: ztcWorkspace.resource, revision: optionsRevision });
  React.useEffect(() => {
    const previous = ztcOptionsRevision.current;
    ztcOptionsRevision.current = { resource: ztcWorkspace.resource, revision: optionsRevision };
    if (previous.resource === ztcWorkspace.resource && previous.revision !== optionsRevision && ztcWorkspace.resource) {
      ztcWorkspace.resource.invalidate();
      void ztcWorkspace.resource.refresh().catch(() => {});
    }
  }, [optionsRevision, ztcWorkspace.resource]);

  // Load list rows once
  React.useEffect(() => {
    let cancelled = false;
    async function run() {
      if (isZtcSite) return;
      if (!siteId) {
        setRows([]);
        setListTotalCount(0);
        setListTotalPages(1);
        setHasLoadedRowsOnce(false);
        setShowDelayedListSkeleton(false);
        return;
      }
      setLoading(!fimaClientData);
      setError(null);
      try {
        // Load the display configuration and the first page together. BIS cleanup
        // is intentionally not on the critical path for the initial screen.
        const configKey = `${siteId}:${siteDiaryFlowId}:${optionsRevision}`;
        if (fimaClientData) fimaConfig.current = { key: configKey, enabled: true, promise: Promise.resolve(fimaClientData.config) };
        if (fimaConfig.current?.key !== configKey) {
          const bootstrap = limeniProjectSeed.current ? { siteId: limeniProjectSeed.current.settings.siteId, config: limeniProjectSeed.current.config } : initialFimaPage.current;
          const useInitialConfig = bootstrap?.siteId === siteId && optionsRevision === 0 && !isZtcSite;
          const entry = { key: configKey, enabled: useInitialConfig, promise: sbClient
            ? sbConfig.data ? Promise.resolve(sbConfig.data) : sbClient.load("config")
            : useInitialConfig ? Promise.resolve(bootstrap.config) : getConfig(siteId, { flowId: siteDiaryFlowId }) };
          fimaConfig.current = entry;
          void entry.promise.then(value => { entry.enabled = !isZtcSite && value?.otherSettings?.fimaCollaboration === true; }).catch(() => {
            if (fimaConfig.current === entry) fimaConfig.current = null;
          });
        }
        const configEntry = fimaConfig.current;
        const [loadedConfig, data] = await Promise.all([
          configEntry.promise,
          refreshRowsWithBisSync({ skipSync: true, useCache: true }),
        ]);
        if (!configEntry.enabled && fimaConfig.current === configEntry) fimaConfig.current = null;
        const cfg = (loadedConfig ?? defaultConfig) as ConfigMap;
        if (cancelled) return;

        const screenWidth = cfg?.otherSettings?.displaySiteListWidth ?? 140;
        setScreenWidth(screenWidth);

        setMap(cfg);
        setConfigSiteId(siteId);

        const renderableFields = getRenderableFieldsOrdered(cfg);
        if (cfg.otherSettings?.inlineDiaryPhotos && !renderableFields.includes("Photos")) {
          const commentsIndex = renderableFields.indexOf("Comments");
          renderableFields.splice(commentsIndex < 0 ? renderableFields.length : commentsIndex + 1, 0, "Photos");
        }
        const showCreatedAtColumn =
          cfg?.otherSettings?.hideCreatedAtInSiteList !== true;
        const tableFields = showCreatedAtColumn
          ? ["createdAt", ...renderableFields]
          : renderableFields;
        setTableHeads(tableFields);

        setHasLoadedRowsOnce(true);

        function pickRenderableRows(
          rows: Record<string, any>[],
          renderableFields: string[],
        ) {
          return rows.map((row) => ({
            createdAt: row.createdAt ?? undefined,
            originalUserComment: row.originalUserComment ?? "",
            originalAudioUrl: row.originalAudioUrl ?? "",
            ...Object.fromEntries(
              renderableFields.map((field) => [field, row[field] ?? ""]),
            ),
          }));
        }

        //formatting data according to the config
        const formattedRows = pickRenderableRows(data, renderableFields);

        setTableRows(formattedRows);

        if (cancelled) return;

        if (bisUiEnabled && !limeniProjectSeed.current && !cfg.otherSettings?.fimaCollaboration && initialBisSyncSiteRef.current !== siteId) {
          initialBisSyncSiteRef.current = siteId;
          void syncDeletedSiteDiaryBisRecords(siteId)
            .then(async () => {
              if (cancelled) return;
              await refreshRowsWithBisSync({ skipSync: true });
            })
            .catch((syncError) => {
              console.warn(
                "[site-diary] deferred BIS cleanup failed",
                syncError,
              );
            });
        }
      } catch (e: any) {
        if (e?.name === "AbortError") return;
        if (!cancelled) {
          setError(e?.message ?? "Failed to load site diary");
          if (!fimaConfig.current?.enabled) setRows([]);
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    run();
    return () => {
      cancelled = true;
    };
  }, [bisUiEnabled, optionsRevision, refreshRowsWithBisSync, siteId, siteDiaryFlowId, isZtcSite, sbClient, sbConfig.data]);

  const backgroundRefresh = React.useCallback(() => fimaClientData && onFimaSync ? onFimaSync() : refreshRowsWithBisSync({ skipSync: true }), [refreshRowsWithBisSync, fimaClientData, onFimaSync]);
  const revalidationFailed = useDiaryRevalidation({
    siteId: siteId ?? undefined,
    enabled: !sbClient && (limeniClientDiary || workspaceManaged) && !isZtcFlow && hasLoadedRowsOnce && !initialLimeniProject && !fimaClientData,
    active,
    blocked: loading || dialogOpen,
    lastLoaded: diaryLastLoaded,
    refresh: backgroundRefresh,
  });
  const restoreSbPage = React.useCallback(() => {
    const page = sbClient?.read("journal", remoteQueryKey);
    if (!sbClient?.editing() && page?.data && page.data !== appliedSbPage.current && page.freshUntil > Date.now()) {
      void refreshRowsWithBisSync({ skipSync: true, useCache: true }).catch(() => {});
    }
  }, [sbClient, remoteQueryKey, refreshRowsWithBisSync]);
  useSbJournalRefresh(remoteQueryKey, active && !loading && !dialogOpen && !diarySaveSnapshot.items.length, backgroundRefresh, restoreSbPage);

  const hasFilledDays = filledDays.length > 0;
  const hasRecords = rows.length > 0;
  const GALLERY_PAGE_SIZE = 20;

  const projectFilterOptions = constructionFilterOptions?.siteId === siteId &&
    constructionFilterOptions.sbStommeReview === sbStommeReview &&
    (!clientDiary || historyLoadedSiteId !== siteId) ? constructionFilterOptions.options : null;

  const sbStommeLocations = React.useMemo(
    () => sbStommeReview && siteId && configSiteId === siteId
      ? getDefaultConstructionDiaryLocations(defaultMap)
      : [],
    [sbStommeReview, siteId, configSiteId, defaultMap],
  );

  // Works filter options
  const pageWorksOptions = React.useMemo(() => {
    const set = new Set<string>();
    if (!isZtcSite && planner.showAny) {
      planner.diaryRows.forEach((row) => { if (row.plan) set.add(row.plan.work); });
    }
    rows.forEach((r) => {
      if (
        isZtcSite &&
        floorFilter !== "__ALL__" &&
        String(r.Location ?? "").trim() !== floorFilter
      ) {
        return;
      }
      if (
        isZtcSite &&
        elementFilter !== "__ALL__" &&
        String(r.Location_Custom_1 ?? "").trim() !== elementFilter
      ) {
        return;
      }
      if (r.Works && String(r.Works).trim()) set.add(String(r.Works).trim());
    });
    return sortDefaultConstructionSiteDiaryWorks(Array.from(set));
  }, [rows, isZtcSite, floorFilter, elementFilter, planner.showAny, planner.diaryRows]);

  const worksOptions = React.useMemo(
    () => {
      if (isZtcSite) return ztcFilterOptions.works;
      if (fimaDiary) return withSelectedOption(fimaFilterOptions?.works ?? pageWorksOptions, workFilter);
      if (multiSelectDiaryFilters) return sortDefaultConstructionSiteDiaryWorks([...new Set([
        ...(projectFilterOptions?.works ?? []), ...pageWorksOptions, ...workFilters,
      ])]);
      return pageWorksOptions;
    },
    [isZtcSite, fimaDiary, fimaFilterOptions, pageWorksOptions, multiSelectDiaryFilters, projectFilterOptions, workFilter, workFilters, ztcFilterOptions.works],
  );
  const groupedWorksOptions = React.useMemo(
    () => groupDefaultConstructionSiteDiaryWorks(
      sbStommeReview
        ? worksOptions.filter((work) => !SB_STOMME_REPORT_WORK_TYPES.includes(work))
        : worksOptions,
      (work) => work,
    ),
    [worksOptions, sbStommeReview],
  );

  React.useEffect(() => {
    if (!isZtcSite || workFilter === "__ALL__") return;
    if (!worksOptions.includes(workFilter)) {
      setWorkFilter("__ALL__");
    }
  }, [isZtcSite, workFilter, worksOptions]);

  // Floor filter options (based on Location)
  const pageFloorOptions = React.useMemo(() => {
    const set = new Set<string>();
    if (!isZtcSite && planner.showAny) {
      planner.diaryRows.forEach((row) => { if (row.plan) set.add(row.plan.location); });
    }
    rows.forEach((r) => {
      if (r.Location && String(r.Location).trim()) {
        set.add(String(r.Location).trim());
      }
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [rows, isZtcSite, planner.showAny, planner.diaryRows]);

  const floorOptions = React.useMemo(
    () => {
      if (isZtcSite) return withSelectedOption(ztcFilterOptions.projects, floorFilter);
      if (fimaDiary) return withSelectedOption(fimaFilterOptions?.locations ?? pageFloorOptions, floorFilter);
      if (sbStommeReview) return [...new Set([...sbStommeLocations, ...floorFilters])]
        .sort((a, b) => a.localeCompare(b, dateLocale, { numeric: true, sensitivity: "base" }));
      if (multiSelectStandardFilters) return [...new Set([
        ...(projectFilterOptions?.locations ?? []), ...pageFloorOptions, ...floorFilters,
      ])].sort((a, b) => a.localeCompare(b, dateLocale));
      return pageFloorOptions;
    },
    [floorFilter, floorFilters, isZtcSite, fimaDiary, fimaFilterOptions, pageFloorOptions, multiSelectStandardFilters, sbStommeReview, sbStommeLocations, projectFilterOptions, dateLocale, ztcFilterOptions.projects],
  );

  const pageElementOptions = React.useMemo(() => {
    const set = new Set<string>();
    if (isZtcSite && elementFilter !== "__ALL__") {
      set.add(elementFilter);
    }
    rows.forEach((r) => {
      if (
        isZtcSite &&
        floorFilter !== "__ALL__" &&
        String(r.Location ?? "").trim() !== floorFilter
      ) {
        return;
      }
      if (r.Location_Custom_1 && String(r.Location_Custom_1).trim()) {
        set.add(String(r.Location_Custom_1).trim());
      }
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b, "lv"));
  }, [rows, isZtcSite, floorFilter, elementFilter]);

  const elementOptions = React.useMemo(
    () =>
      isZtcSite
        ? withSelectedOption(ztcFilterOptions.elements, elementFilter)
        : pageElementOptions,
    [elementFilter, isZtcSite, pageElementOptions, ztcFilterOptions.elements],
  );

  React.useEffect(() => {
    if (!isZtcSite || elementFilter === "__ALL__") return;
    if (!elementOptions.includes(elementFilter)) {
      setElementFilter("__ALL__");
    }
  }, [isZtcSite, elementFilter, elementOptions]);

  const pageWorkerOptions = React.useMemo(() => {
    const set = new Set<string>();
    rows.forEach((r) => {
      if (r.createdBy && String(r.createdBy).trim()) {
        set.add(String(r.createdBy).trim());
      }
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b, "lv"));
  }, [rows]);

  const workerOptions = React.useMemo(
    () =>
      isZtcSite
        ? withSelectedOption(ztcFilterOptions.workers, workerFilter)
        : pageWorkerOptions,
    [isZtcSite, pageWorkerOptions, workerFilter, ztcFilterOptions.workers],
  );
  const sbStommeWorkerOptions = React.useMemo(() => sbStommeReview ? workDiaryLabelOptions([
    ...sbStommeWorkerFilters,
    ...rows.flatMap((row) => row.sbStommePerson ? [row.sbStommePerson] : []),
    ...(projectFilterOptions?.workers ?? []),
  ]) : [], [sbStommeReview, sbStommeWorkerFilters, rows, projectFilterOptions]);

  // Rows after applying structured filters (date, works, floor)
  const filteredRows: DiaryRow[] = React.useMemo(() => {
    if (ztcSelection) return ztcSelection.rows as DiaryRow[];
    const startMs = dateFrom
      ? new Date(new Date(dateFrom).setHours(0, 0, 0, 0)).getTime()
      : null;
    const endMs = dateTo
      ? new Date(new Date(dateTo).setHours(23, 59, 59, 999)).getTime()
      : null;

    return rows.filter((r) => {
      const d = new Date(r.Date);
      if (Number.isNaN(d.getTime())) return false;
      const t = d.getTime();
      if (startMs !== null && t < startMs) return false;
      if (endMs !== null && t > endMs) return false;

      if (includesDeviations && r.sbStommeDeviation) {
        if (deviationStatus === "open" && r.sbStommeDeviation.resolvedAt) return false;
        if (deviationStatus === "resolved" && !r.sbStommeDeviation.resolvedAt) return false;
      }
      if (includesInspections && r.sbStommeInspection) {
        if (inspectionStatus === "pending" && r.sbStommeInspection.approvedAt) return false;
        if (inspectionStatus === "approved" && !r.sbStommeInspection.approvedAt) return false;
      }

      if (multiSelectDiaryFilters) {
        const work = String(r.Works ?? "").trim();
        if (workFilters.length && (
          !workFilters.includes(work) ||
          (sbStommeReview && SB_STOMME_REPORT_WORK_TYPES.includes(work) && !isSbStommeRegisterRow(r))
        )) return false;
        if (floorFilters.length && !floorFilters.includes(String(r.Location ?? "").trim())) return false;
      } else {
        if (workFilter !== "__ALL__" && !ztcRowMatchesConfiguredWorkFilter(r, workFilter, ztc.defaultRates)) return false;
        if (floorFilter !== "__ALL__" && r.Location !== floorFilter) return false;
      }

      if (isZtcSite && elementFilter !== "__ALL__") {
        if (!r.Location_Custom_1 || r.Location_Custom_1 !== elementFilter)
          return false;
      }

      if (isZtcSite && workerFilter !== "__ALL__") {
        if (!r.createdBy || r.createdBy !== workerFilter) return false;
      }
      if (sbStommeReview && sbStommeWorkerKeys.length && !sbStommeWorkerKeys.includes(r.sbStommePerson?.key ?? "")) return false;

      return true;
    });
  }, [
    ztcSelection,
    rows,
    dateFrom,
    dateTo,
    multiSelectDiaryFilters,
    workFilter,
    workFilters,
    includesDeviations,
    includesInspections,
    deviationStatus,
    inspectionStatus,
    sbStommeReview,
    floorFilter,
    floorFilters,
    elementFilter,
    workerFilter,
    sbStommeWorkerKeys,
    isZtcSite,
    ztc.defaultRates,
  ]);

  const listTotalCount = isZtcSite ? filteredRows.length : serverListTotalCount;
  const listTotalPages = isZtcSite
    ? Math.max(1, Math.ceil(listTotalCount / SITE_DIARY_LIST_PAGE_SIZE))
    : serverListTotalPages;
  const ztcPageRows = React.useMemo(
    () => isZtcSite
      ? filteredRows.slice(
          (listPage - 1) * SITE_DIARY_LIST_PAGE_SIZE,
          listPage * SITE_DIARY_LIST_PAGE_SIZE,
        )
      : filteredRows,
    [isZtcSite, filteredRows, listPage],
  );
  React.useEffect(() => {
    if (isZtcSite && listPage > listTotalPages) setListPage(listTotalPages);
  }, [isZtcSite, listPage, listTotalPages]);
  const mediaOnlyDays = React.useMemo(() => isZtcSite
    ? (workFilter === "__ALL__" && floorFilter === "__ALL__" && elementFilter === "__ALL__" && workerFilter === "__ALL__"
      ? (ztcWorkspace.data?.mediaOnlyDays ?? []).filter(day => (!dateFrom || day.key >= toLocalDateKey(dateFrom)) && (!dateTo || day.key <= toLocalDateKey(dateTo)))
      : [])
    : sbStommeReview && sbStommeWorkerKeys.length ? []
    : clientDiary
    ? getClientDiaryMediaDays(clientMediaPhotos, filteredRows.filter(row => diaryRowMatchesKeyword(row, keywordFilter)).map(row => row.Date), { dateFrom, dateTo, work: workFilter, location: multiSelectStandardFilters ? floorFilters : floorFilter, keyword: keywordFilter })
    : serverMediaOnlyDays,
    [isZtcSite, ztcWorkspace.data, elementFilter, workerFilter, sbStommeReview, sbStommeWorkerKeys, clientDiary, clientMediaPhotos, filteredRows, keywordFilter, dateFrom, dateTo, workFilter, floorFilter, floorFilters, multiSelectStandardFilters, serverMediaOnlyDays]);

  // Group filtered rows by day
  const dayGroups: DayGroup[] = React.useMemo(() => {
    const res: Record<string, DayGroup> = {};
    const photoCountsByDay = new Map(
      mediaOnlyDays.map((day) => [day.key, day.photoCount]),
    );
    for (const r of ztcPageRows) {
      const d = new Date(r.Date);
      if (Number.isNaN(d.getTime())) continue;
      const key = toLocalDateKey(d);
      if (!res[key]) {
        res[key] = {
          key,
          date: d,
          rows: [],
          photoCount: photoCountsByDay.get(key),
        };
      }
      res[key].rows.push(r);
    }
    Object.values(res).forEach((group) => {
      group.rows.sort((a, b) => {
        if (isZtcSite) {
          const ztcTime = (value: unknown) => {
            const parsed = new Date(value as any).getTime();
            return Number.isNaN(parsed) ? Number.NEGATIVE_INFINITY : parsed;
          };
          const dateDiff = ztcTime(b.Date) - ztcTime(a.Date);
          if (dateDiff !== 0) return dateDiff;
          const customDateDiff =
            ztcTime(b.Date_Custom_1) - ztcTime(a.Date_Custom_1);
          if (customDateDiff !== 0) return customDateDiff;
          const createdDiff = ztcTime(b.createdAt) - ztcTime(a.createdAt);
          if (createdDiff !== 0) return createdDiff;
          return String(b.id ?? "").localeCompare(String(a.id ?? ""));
        }

        const timeA = new Date(a.createdAt ?? a.Date).getTime();
        const timeB = new Date(b.createdAt ?? b.Date).getTime();

        if (Number.isNaN(timeA) && Number.isNaN(timeB)) return 0;
        if (Number.isNaN(timeA)) return 1;
        if (Number.isNaN(timeB)) return -1;

        return timeB - timeA;
      });
    });
    return Object.values(res).sort(
      (a, b) => b.date.getTime() - a.date.getTime(),
    );
  }, [ztcPageRows, isZtcSite, mediaOnlyDays]);

  const mediaOnlyDayGroups: DayGroup[] = React.useMemo(
    () =>
      mediaOnlyDays
        .filter((day) => !day.hasDiaryRecords)
        .map((day) => ({
          key: day.key,
          date: new Date(day.date),
          rows: [],
          mediaOnly: true,
          photoCount: day.photoCount,
          mediaSearchableText: day.searchableText.toLowerCase(),
        })),
    [mediaOnlyDays],
  );

  const visiblePlanRows = planner.diaryRows.filter((row) =>
    (!dateFrom || row.date >= toLocalDateKey(dateFrom)) &&
    (!dateTo || row.date <= toLocalDateKey(dateTo)) &&
    (!workFilters.length || workFilters.includes(row.plan?.work ?? "")) &&
    (!floorFilters.length || floorFilters.includes(row.location ?? "")) &&
    (!keywordFilter.trim() || `${row.plan?.work} ${row.location} ${row.unit}`.toLowerCase().includes(keywordFilter.trim().toLowerCase()))
  );
  const planByRecordId = React.useMemo(() => {
    const result = new Map<string, (typeof planner.diaryRows)[number]>();
    for (const row of planner.diaryRows) for (const id of row.actualIds) result.set(id, row);
    return result;
  }, [planner.diaryRows]);

  const allKeywordMatchedDayGroups: DayGroup[] = React.useMemo(() => {
    const normalizedKeyword = keywordFilter.trim().toLowerCase();
    const recordGroups = !normalizedKeyword || fimaDiary || (multiSelectStandardFilters && !clientDiary)
      ? dayGroups
      : dayGroups
          .map((group) => ({
            ...group,
            rows: group.rows.filter((r) => {
              return diaryRowMatchesKeyword(r, normalizedKeyword);
            }),
          }))
          .filter((group) => group.rows.length > 0);

    const mediaGroups = !normalizedKeyword
      ? mediaOnlyDayGroups
      : mediaOnlyDayGroups.filter((group) =>
          group.mediaSearchableText?.includes(normalizedKeyword),
        );

    const combinedGroups = [...recordGroups, ...mediaGroups];
    if (!isZtcSite && planner.show && listPage === 1) {
      for (const row of visiblePlanRows) {
        if (row.actualIds.length || combinedGroups.some((group) => group.key === row.date)) continue;
        combinedGroups.push({ key: row.date, date: new Date(`${row.date}T12:00:00`), rows: [] });
      }
    }
    if (beginHours.enabled && listPage === 1 && workFilter === "__ALL__" && floorFilter === "__ALL__") {
      for (const day of beginHours.days) {
        if (!day.entries.length || beginHours.diaryDates.includes(day.date) || combinedGroups.some(group => group.key === day.date)) continue;
        if (dateFrom && day.date < toLocalDateKey(dateFrom)) continue;
        if (dateTo && day.date > toLocalDateKey(dateTo)) continue;
        if (normalizedKeyword && !day.entries.some(entry => `${entry.worker} ${entry.comment} ${entry.object}`.toLowerCase().includes(normalizedKeyword))) continue;
        combinedGroups.push({ key: day.date, date: new Date(`${day.date}T12:00:00`), rows: [] });
      }
    }
    return combinedGroups.sort(
      (a, b) => b.date.getTime() - a.date.getTime(),
    );
  }, [dayGroups, keywordFilter, mediaOnlyDayGroups, beginHours.enabled, beginHours.days, beginHours.diaryDates, listPage, workFilter, floorFilter, dateFrom, dateTo, isZtcSite, fimaDiary, multiSelectStandardFilters, clientDiary, planner.show, visiblePlanRows]);

  const clientPagination = useDiaryDayPagination(allKeywordMatchedDayGroups, JSON.stringify([siteId, dateFrom, dateTo, workFilters, floorFilters, keywordFilter, planner.show]), undefined, constructionClientDiary ? 3 : undefined);
  const clientPaginationRecordCount = React.useMemo(
    () => allKeywordMatchedDayGroups.reduce((total, group) => total + group.rows.length, 0),
    [allKeywordMatchedDayGroups],
  );
  const loadOlderDiaryDays = React.useCallback(async () => {
    if (!siteId || olderDaysLoading) return;
    setOlderDaysLoading(true);
    try {
      if (onRefreshCachedProject && !constructionClientDiary)
        await onRefreshCachedProject();
      else
        await refreshRowsWithBisSync({ skipSync: true });
      setHistoryLoadedSiteId(siteId);
      clientPagination.expandFirstPage();
    } catch {
      toast.error(language === "lv" ? "Neizdevās ielādēt vecākus ierakstus." : "Could not load older records.");
    } finally {
      setOlderDaysLoading(false);
    }
  }, [clientPagination, constructionClientDiary, language, olderDaysLoading, onRefreshCachedProject, refreshRowsWithBisSync, siteId]);
  const keywordMatchedDayGroups = clientDiary ? clientPagination.groups : allKeywordMatchedDayGroups;
  const diaryPagePhotoUrls = React.useMemo(
    () => clientDiary && !constructionClientDiary ? getDiaryPagePhotoUrls(allKeywordMatchedDayGroups, clientMediaPhotos, clientPagination.page) : [],
    [clientDiary, constructionClientDiary, allKeywordMatchedDayGroups, clientMediaPhotos, clientPagination.page],
  );
  const { progress: diaryImageProgress, loading: pageImagesLoading } = useDiaryImagePreload(
    diaryPagePhotoUrls, siteId ?? "", clientDiary && !constructionClientDiary && diarySnapshotSiteId === siteId,
  );
  const imagesPreloading = clientDiary && (diarySnapshotSiteId !== siteId || (!constructionClientDiary && !limeniClientDiary && pageImagesLoading));
  useProjectPreparationStep(siteId ?? "", "settings", configSiteId === siteId, !!error);
  useProjectPreparationStep(siteId ?? "", "diary", hasLoadedRowsOnce && !imagesPreloading, !!error);
  const showInitialListSkeleton = ((loading && !hasLoadedRowsOnce) || imagesPreloading || (filterNeedsDiaryHistory && historyLoadedSiteId !== siteId)) && !error;
  const showUpdatingListSkeleton =
    loading && hasLoadedRowsOnce && showDelayedListSkeleton && !error;

  const visibleRecordIds = React.useMemo(
    () =>
      keywordMatchedDayGroups.flatMap((group) =>
        group.rows
          .filter((row) => !row.externalBisRecordUrl && !isSbStommeRegisterRow(row))
          .map((row) => row.id)
          .filter((id): id is string => Boolean(id)),
      ),
    [keywordMatchedDayGroups],
  );

  const selectedVisibleCount = React.useMemo(
    () => visibleRecordIds.filter((id) => selectedRecordIds.has(id)).length,
    [selectedRecordIds, visibleRecordIds],
  );

  const allVisibleSelected =
    visibleRecordIds.length > 0 &&
    selectedVisibleCount === visibleRecordIds.length;

  React.useEffect(() => {
    if (fimaDiary) return;
    const knownIds = new Set(
      rows.filter(row => !isSbStommeRegisterRow(row)).map((row) => row.id).filter((id): id is string => Boolean(id)),
    );
    setSelectedRecordIds((prev) => {
      let changed = false;
      const next = new Set<string>();
      prev.forEach((id) => {
        if (knownIds.has(id)) {
          next.add(id);
        } else {
          changed = true;
        }
      });
      return changed ? next : prev;
    });
  }, [rows, fimaDiary]);

  const [sourceRow, setSourceRow] = React.useState<DiaryRow | null>(null);
  const sourceTrigger = React.useRef<HTMLButtonElement | null>(null);
  const showSource = (row: DiaryRow, button: HTMLButtonElement) => {
    sourceTrigger.current = button;
    setSourceRow(row);
  };
  const sourcePopoverClassName =
    "w-[calc(100vw-1.5rem)] max-w-lg max-h-[70vh] overflow-y-auto break-words text-xs leading-relaxed sm:text-sm";

  const toggleRecordSelection = (recordId: string, checked: boolean) => {
    setSelectedRecordIds((prev) => {
      const next = new Set(prev);
      if (checked) {
        next.add(recordId);
      } else {
        next.delete(recordId);
      }
      return next;
    });
  };

  const handleToggleSelectAllVisible = (checked: boolean) => {
    setSelectedRecordIds((prev) => {
      const next = new Set(prev);
      if (checked) {
        visibleRecordIds.forEach((id) => next.add(id));
      } else {
        visibleRecordIds.forEach((id) => next.delete(id));
      }
      return next;
    });
  };

  const handleToggleSelectForDay = (recordIds: string[], checked: boolean) => {
    setSelectedRecordIds((prev) => {
      const next = new Set(prev);
      if (checked) {
        recordIds.forEach((id) => next.add(id));
      } else {
        recordIds.forEach((id) => next.delete(id));
      }
      return next;
    });
  };

  const selectRecordForProjectCopy = (row: DiaryRow) => {
    if (!row.id) {
      toast.error(toastMessages.missingSelectedRecordId);
      return;
    }

    setSelectedRecordIds((prev) => {
      const next = new Set(prev);
      next.add(row.id as string);
      return next;
    });
    setProjectCopyDialogOpen(true);
  };

  const handleBulkDeleteRecords = async () => {
    if ([...selectedRecordIds].some(id => diarySaveQueue?.hasPending(id))) {
      toast.error("Vispirms sagaidiet saglabāšanu vai atceliet gaidošās izmaiņas.");
      return;
    }
    if (selectedRecordIds.size === 0) {
      toast.error(toastMessages.noRecordsSelected);
      return;
    }

    const confirmed = window.confirm(
      `Delete ${selectedRecordIds.size} selected site diary record(s)? This action cannot be undone.`,
    );
    if (!confirmed) return;

    try {
      setBulkDeleteLoading(true);
      const recordIds = Array.from(selectedRecordIds);
      const results = await Promise.allSettled(
        recordIds.map((id) =>
          deleteSiteDiaryRecord({ id, siteId, flowId: siteDiaryFlowId }),
        ),
      );
      const deletedIds = recordIds.filter(
        (_, index) => results[index].status === "fulfilled",
      );
      const failedCount = results.length - deletedIds.length;

      if (deletedIds.length > 0) {
        if (fimaRecordId && deletedIds.includes(fimaRecordId)) {
          setFimaRecordId(null);
          setFimaSelectedRow(null);
        }
        setSelectedRecordIds((prev) => {
          const next = new Set(prev);
          deletedIds.forEach((id) => next.delete(id));
          return next;
        });
        setBisSentRowIds((prev) => {
          const next = new Set(prev);
          deletedIds.forEach((id) => next.delete(id));
          return next;
        });
      }

      await refreshRowsWithBisSync({ invalidateCache: isZtcSite });
      reloadFilledDays();

      if (deletedIds.length > 0 && failedCount === 0) {
        toast.success(toastMessages.deletedRecords(deletedIds.length));
      } else if (deletedIds.length > 0) {
        toast.warning(
          toastMessages.deletedRecordsPartial(deletedIds.length, failedCount),
        );
      } else {
        toast.error(toastMessages.failedDeleteSelectedRecords);
      }
    } catch (e: any) {
      toast.error(e?.message ?? toastMessages.failedDeleteSelectedRecords);
    } finally {
      setBulkDeleteLoading(false);
    }
  };

  const handleCopySelectedRecordsToProject = async () => {
    if ([...selectedRecordIds].some(id => diarySaveQueue?.hasPending(id))) {
      toast.error("Vispirms sagaidiet ierakstu saglabāšanu.");
      return;
    }
    if (!siteId) {
      toast.error(toastMessages.missingSiteId);
      return;
    }
    if (selectedRecordIds.size === 0) {
      toast.error(toastMessages.noRecordsSelected);
      return;
    }
    if (!projectCopyTargetId) {
      toast.error(toastMessages.selectProjectCopyTarget);
      return;
    }

    const target = projectCopyTargets.find(
      (project) => project.id === projectCopyTargetId,
    );
    if (!target) {
      toast.error(toastMessages.selectProjectCopyTarget);
      return;
    }

    try {
      setProjectCopyLoading(true);
      const recordIds = Array.from(selectedRecordIds);
      const result = await copySiteDiaryRecordsToProject({
        sourceSiteId: siteId,
        targetSiteId: target.id,
        recordIds,
        flowId: siteDiaryFlowId,
      });

      setSelectedRecordIds((prev) => {
        const next = new Set(prev);
        recordIds.forEach((id) => next.delete(id));
        return next;
      });
      toast.success(
        toastMessages.recordsCopiedToProject(result.count, target.name),
      );
      setProjectCopyDialogOpen(false);
    } catch (e: any) {
      toast.error(e?.message ?? toastMessages.failedCopyRecordsToProject);
    } finally {
      setProjectCopyLoading(false);
    }
  };

  const clearKeywordFilter = () => {
    setKeywordFilter("");
    if (keywordDebounceRef.current) {
      window.clearTimeout(keywordDebounceRef.current);
    }
    if (keywordInputRef.current) {
      keywordInputRef.current.value = "";
    }
  };
  const clearFilters = () => {
    setFimaFilters({});
    setDateFrom(null);
    setDateTo(null);
    setWorkFilter("__ALL__");
    setFloorFilter("__ALL__");
    setElementFilter("__ALL__");
    setWorkerFilter("__ALL__");
    setSbStommeWorkerFilters([]);
    clearKeywordFilter();
    if (sbStommeReview) setListPage(1);
    defaultConstructionSummary.clearSummary();
  };
  const dailyWorkLabel = language === "lv" ? "Darbs" : "Work";
  const dailyLocationLabel = language === "lv" ? "Darba lokācija" : "Work location";
  const dailyWorkerLabel = language === "lv" ? "Darbinieks" : "Worker";
  const dailyKeywordLabel = language === "lv" ? "Atslēgvārds" : "Keyword";
  const dailyFilterField = sbStommeReview ? "min-w-0 max-w-full flex-1 basis-[calc(50%_-_0.25rem)] sm:flex-none sm:basis-auto" : "contents";
  const activeDailyFilters: DiaryActiveFilter[] = [];
  if (sbStommeReview) {
    if (dateFrom) {
      activeDailyFilters.push({
        key: "from",
        label: t.fromDate,
        value: dateFrom.toLocaleDateString(dateLocale),
        onRemove: () => { setDateFrom(null); setListPage(1); },
      });
    }
    if (dateTo) {
      activeDailyFilters.push({
        key: "to",
        label: t.toDate,
        value: dateTo.toLocaleDateString(dateLocale),
        onRemove: () => { setDateTo(null); setListPage(1); },
      });
    }
    if (workFilters.length) {
      activeDailyFilters.push({
        key: "work",
        label: dailyWorkLabel,
        value: workFilters.join(", "),
        onRemove: () => { setWorkFilter("__ALL__"); setListPage(1); },
      });
    }
    if (floorFilters.length) {
      activeDailyFilters.push({
        key: "floor",
        label: dailyLocationLabel,
        value: floorFilters.join(", "),
        onRemove: () => { setFloorFilter("__ALL__"); setListPage(1); },
      });
    }
    if (sbStommeWorkerFilters.length) {
      activeDailyFilters.push({
        key: "worker",
        label: dailyWorkerLabel,
        value: sbStommeWorkerFilters.map((person) =>
          sbStommeWorkerOptions.find(({ value }) => value === person.key)?.label ?? person.label,
        ).join(", "),
        onRemove: () => { setSbStommeWorkerFilters([]); setListPage(1); },
      });
    }
    if (includesDeviations && deviationStatus !== "all") {
      activeDailyFilters.push({
        key: "deviation",
        label: "Neatbilstību statuss",
        value: deviationStatus === "open" ? "Atvērtas" : "Atrisinātas",
        onRemove: () => { setDeviationStatus("all"); setListPage(1); },
      });
    }
    if (includesInspections && inspectionStatus !== "all") {
      activeDailyFilters.push({
        key: "inspection",
        label: "Pārbaudes statuss",
        value: inspectionFilters.find(({ key }) => key === inspectionStatus)?.label ?? inspectionStatus,
        onRemove: () => { setInspectionStatus("all"); setListPage(1); },
      });
    }
    if (keywordFilter.trim()) {
      activeDailyFilters.push({
        key: "keyword",
        label: dailyKeywordLabel,
        value: keywordFilter,
        onRemove: () => { clearKeywordFilter(); setListPage(1); },
      });
    }
  }

  const loadAllFilteredRowsForExport = React.useCallback(async () => {
    if (!siteId) return [];
    if (fimaClientData) return selectFimaDiaryPage(fimaClientData, JSON.parse(remoteQueryKey), true).rows as DiaryRow[];
    const allRows = (await getSitediaryRecordsBySiteIdForExcel(siteId, {
      ...(fimaDiary ? fimaFilters : {}),
      flowId: siteDiaryFlowId,
      dateFrom: dateFrom ? toLocalDateKey(dateFrom) : undefined,
      dateTo: dateTo ? toLocalDateKey(dateTo) : undefined,
      ...diarySelectionFilters,
      elementFilter: isZtcSite ? elementFilter : undefined,
      workerFilter: isZtcSite ? workerFilter : undefined,
      keyword: keywordFilter || undefined,
      ...(sbStommeReview ? { sbStommeReview: true } : {}),
    })) as DiaryRow[];
    if (multiSelectStandardFilters) return allRows;
    const normalizedKeyword = keywordFilter.trim().toLowerCase();
    return allRows.filter((row) => {
      if (
        !sbStommeReview &&
        workFilter !== "__ALL__" &&
        !ztcRowMatchesConfiguredWorkFilter(row, workFilter, ztc.defaultRates)
      )
        return false;
      if (!sbStommeReview && floorFilter !== "__ALL__" && row.Location !== floorFilter)
        return false;
      if (
        isZtcSite &&
        elementFilter !== "__ALL__" &&
        row.Location_Custom_1 !== elementFilter
      )
        return false;
      if (
        isZtcSite &&
        workerFilter !== "__ALL__" &&
        row.createdBy !== workerFilter
      )
        return false;
      if (!normalizedKeyword || fimaDiary) return true;
      return diaryRowMatchesKeyword(row, normalizedKeyword);
    });
  }, [
    dateFrom,
    dateTo,
    diarySelectionFilters,
    elementFilter,
    floorFilter,
    isZtcSite,
    keywordFilter,
    siteDiaryFlowId,
    siteId,
    ztc.defaultRates,
    workFilter,
    multiSelectStandardFilters,
    workerFilter,
    fimaDiary,
    fimaFilters,
    fimaClientData,
    remoteQueryKey,
    sbStommeReview,
  ]);

  const runExcelExport = React.useCallback(
    async (kind: ExcelExportKind, exportAction: () => Promise<void>) => {
      if (excelExportLoading) return;

      try {
        setExcelExportLoading(kind);
        await exportAction();
      } catch (error: any) {
        toast.error(error?.message ?? "Neizdevās sagatavot Excel eksportu.");
      } finally {
        setExcelExportLoading(null);
      }
    },
    [excelExportLoading],
  );

  // Export all rows matching the active filters, not just the currently loaded page.
  const exportToExcel = async () => {
    await runExcelExport("siteDiary", async () => {
      const XLSX = await import("xlsx");
      const exportFilteredRows = await loadAllFilteredRowsForExport();
      const ztcDefaultRates =
        isZtcSite && siteId ? await getZtcDefaultTaskRates(siteId) : [];
      const exportRows = isZtcSite
        ? formatZtcRowsForExcel(exportFilteredRows, {
            defaultRates: ztcDefaultRates,
          })
        : formatDefaultConstructionQuantityRowsForExcel(
            exportFilteredRows.map(({ diaryNumber, sbStommeDeviation, sbStommeInspection, sbStommePerson, ...row }) => {
              if (sbStommeDeviation) {
                return {
                  ID: deviationNumber(sbStommeDeviation.number),
                  ...row,
                  "Neatbilstības statuss": deviationDiaryStatusLabels.lv[
                    sbStommeDeviation.resolvedAt ? "resolved" : "open"
                  ],
                  "Forma 2 neatbilstība": sbStommeDeviation.forma2NonconformityDescription ?? "",
                  "Iespējamais risinājums": sbStommeDeviation.proposedFix,
                  "Aptuvenās izmaksas": sbStommeDeviation.estimatedCost ?? "Tiks precizētas",
                  Valūta: sbStommeDeviation.currency,
                  "Projekta adrese": sbStommeDeviation.projectAddress ?? "",
                };
              }
              if (sbStommeInspection) {
                return {
                  ID: inspectionNumber(sbStommeInspection.number),
                  ...row,
                  "Pārbaudes statuss": sbStommeInspection.approvedAt ? "Apstiprināta" : "Gaida apstiprinājumu",
                  Piegādātājs: sbStommeInspection.supplier,
                  "Pārbaudes rezultāts": inspectionProblemNames(sbStommeInspection.problems),
                  "Pārbaudes apraksts": sbStommeInspection.description,
                  "Foto saites": sbStommeInspection.photos.join("\n"),
                };
              }
              return recordIdsEnabled ? { ID: formatDiaryRecordId(diaryNumber), ...row } : row;
            }),
            defaultMap,
            language,
          );
      const worksheet = XLSX.utils.json_to_sheet(exportRows);
      if (isZtcSite) {
        applyZtcExcelNumberFormats(XLSX, worksheet);
      }
      const workbook = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(workbook, worksheet, "Site diary records");
      XLSX.writeFile(workbook, "SiteDiaryRecords.xlsx");
    });
  };

  const exportZtcProductivity = async () => {
    await runExcelExport("ztcProductivity", async () => {
      const visibleRows = await loadAllFilteredRowsForExport();
      await exportZtcProductivityToExcel({ rows: visibleRows });
    });
  };

  const exportZtcPayroll = async () => {
    await runExcelExport("ztcPayroll", async () => {
      await exportZtcPayrollToExcel({
        rows: await loadAllFilteredRowsForExport(),
      });
    });
  };

  const exportZtcElements = async () => {
    await runExcelExport("ztcElements", async () => {
      await exportZtcElementsToExcel({
        rows: await loadAllFilteredRowsForExport(),
      });
    });
  };

  const openDayDialog = (date: Date) => {
    const dateKey = toLocalDateKey(date);
    const cachedRows = rows.filter((row) => {
      const rowDate = new Date(row.Date);
      return (
        !row.externalBisRecordUrl && !isSbStommeRegisterRow(row) &&
        !Number.isNaN(rowDate.getTime()) && toLocalDateKey(rowDate) === dateKey
      );
    });
    const hasMediaOnlyDay = mediaOnlyDays.some((day) => day.key === dateKey);

    setDialogInitialRows(cachedRows.length ? cachedRows : null);
    setDialogRecordId(null);
    setDialogInitialTab(
      !cachedRows.length && hasMediaOnlyDay ? "media" : "records",
    );
    setDialogDate(date);
    setCalendarDate(date);
    setDialogOpen(true);
  };

  const openRecordDialog = (row: DiaryRow, fallbackDate: Date) => {
    if (!row.id || row.externalBisRecordUrl || isSbStommeRegisterRow(row)) return;
    const rowDate = new Date(row.Date);
    const date = Number.isNaN(rowDate.getTime()) ? fallbackDate : rowDate;

    setDialogInitialRows([row]);
    setDialogRecordId(row.id);
    setDialogInitialTab("records");
    setDialogDate(date);
    setCalendarDate(date);
    setDialogOpen(true);
  };

  const openPhotos = (date: Date) => {
    setPhotosDate(date);
    setPhotosDialogOpen(true);
  };

  const openWeather = async (date: Date) => {
    if (!siteId) return;
    const request = ++weatherRequest.current;
    const dayISO = toLocalDateKey(date);
    setWeatherDate(date);
    setWeatherDialogOpen(true);
    setWeatherLoading(true);
    setWeatherError(null);
    setWeatherHours([]);
    setWeatherLocation(null);

    try {
      let weather = await getSiteDayWeather({ siteId, dayISO });
      if (request !== weatherRequest.current) return;
      const address = weather?.address;
      if (weather?.unavailableReason === "location" && address) {
        const addressLocation = await import("@/lib/site-diary/weather-address-client")
          .then(({ geocodeWeatherAddress }) => geocodeWeatherAddress(address))
          .catch(() => null);
        if (request !== weatherRequest.current) return;
        if (addressLocation) weather = await getSiteDayWeather({ siteId, dayISO, addressLocation });
      }
      if (request !== weatherRequest.current) return;
      if (weather?.unavailableReason) {
        setWeatherError(weather.unavailableReason === "location"
          ? t.weatherMissingGeofence
          : t.weatherLoadFailed);
        return;
      }
      setWeatherHours(weather?.hours ?? []);
      setWeatherLocation(weather?.location ? {
        ...weather.location,
        address: weather.address,
        addressFromRegistry: weather.addressFromRegistry,
      } : null);
    } catch {
      if (request === weatherRequest.current) setWeatherError(t.weatherLoadFailed);
    } finally {
      if (request === weatherRequest.current) setWeatherLoading(false);
    }
  };

  const dayLabel = (d: Date) =>
    d.toLocaleDateString(dateLocale, {
      year: "numeric",
      month: "long",
      day: "numeric",
      weekday: "short",
    });

  const renderListPagination = () => {
    if (clientDiary) return <DiaryDayPagination {...clientPagination} totalRecords={clientPaginationRecordCount} hasMoreUnknown={initialLimeniProject?.bootstrap === true && historyLoadedSiteId !== siteId} loadingMore={olderDaysLoading} onLoadMore={loadOlderDiaryDays} onPageChange={clientPagination.setPage} onExpandFirstPage={clientPagination.expandFirstPage} language={language} disabled={loading} />;
    if (listTotalPages <= 1 && listTotalCount <= SITE_DIARY_LIST_PAGE_SIZE)
      return null;
    const pageWindow = 2;
    const startPage = Math.max(1, listPage - pageWindow);
    const endPage = Math.min(listTotalPages, listPage + pageWindow);
    const pages = Array.from(
      { length: endPage - startPage + 1 },
      (_, index) => startPage + index,
    );
    const firstRecord =
      listTotalCount === 0 ? 0 : (listPage - 1) * SITE_DIARY_LIST_PAGE_SIZE + 1;
    const lastRecord = Math.min(
      listTotalCount,
      listPage * SITE_DIARY_LIST_PAGE_SIZE,
    );

    if (fimaDiary) return (
      <FimaPagination
        page={listPage}
        totalPages={listTotalPages}
        summary={t.listPaginationSummary(firstRecord, lastRecord, listTotalCount)}
        onPageChange={setListPage}
        disabled={loading}
        language={language}
        previous={t.previous}
        next={t.next}
        label={t.recordsPagination}
      />
    );

    return (
      <div className="flex flex-col gap-2 rounded-md border bg-background px-3 py-2 text-sm sm:flex-row sm:items-center sm:justify-between">
        <div className="text-xs text-muted-foreground sm:text-sm">
          {t.listPaginationSummary(firstRecord, lastRecord, listTotalCount)}
        </div>
        <Pagination
          aria-label={t.recordsPagination}
          className="mx-0 w-auto justify-start sm:justify-end"
        >
          <PaginationContent>
            <PaginationItem>
              <PaginationLink
                href="#"
                size="default"
                aria-label={t.previous}
                aria-disabled={listPage <= 1 || loading}
                className={cn(
                  "gap-1 px-2.5 sm:pl-2.5",
                  (listPage <= 1 || loading) &&
                    "pointer-events-none opacity-50",
                )}
                onClick={(event) => {
                  event.preventDefault();
                  if (listPage <= 1 || loading) return;
                  setListPage((page) => Math.max(1, page - 1));
                }}
              >
                <ChevronLeft className="size-4" />
                <span className="hidden sm:block">{t.previous}</span>
              </PaginationLink>
            </PaginationItem>
            {startPage > 1 ? (
              <PaginationItem>
                <PaginationLink
                  href="#"
                  onClick={(event) => {
                    event.preventDefault();
                    if (!loading) setListPage(1);
                  }}
                >
                  1
                </PaginationLink>
              </PaginationItem>
            ) : null}
            {pages.map((page) => (
              <PaginationItem key={page}>
                <PaginationLink
                  href="#"
                  isActive={page === listPage}
                  onClick={(event) => {
                    event.preventDefault();
                    if (!loading) setListPage(page);
                  }}
                >
                  {page}
                </PaginationLink>
              </PaginationItem>
            ))}
            {endPage < listTotalPages ? (
              <PaginationItem>
                <PaginationLink
                  href="#"
                  onClick={(event) => {
                    event.preventDefault();
                    if (!loading) setListPage(listTotalPages);
                  }}
                >
                  {listTotalPages}
                </PaginationLink>
              </PaginationItem>
            ) : null}
            <PaginationItem>
              <PaginationLink
                href="#"
                size="default"
                aria-label={t.next}
                aria-disabled={listPage >= listTotalPages || loading}
                className={cn(
                  "gap-1 px-2.5 sm:pr-2.5",
                  (listPage >= listTotalPages || loading) &&
                    "pointer-events-none opacity-50",
                )}
                onClick={(event) => {
                  event.preventDefault();
                  if (listPage >= listTotalPages || loading) return;
                  setListPage((page) => Math.min(listTotalPages, page + 1));
                }}
              >
                <span className="hidden sm:block">{t.next}</span>
                <ChevronRight className="size-4" />
              </PaginationLink>
            </PaginationItem>
          </PaginationContent>
        </Pagination>
      </div>
    );
  };

  // Call server action and download PDF

  const openBisPicker = async (row: DiaryRow) => {
    if (bisSendPending.current || !bisUiEnabled || !canSendToBis(row)) {
      return;
    }

    if (!row.id) {
      toast.error(toastMessages.recordCannotBeSentNoId);
      return;
    }

    if (!siteId) {
      toast.error(toastMessages.missingSiteId);
      return;
    }

    setBisProjectDocumentIds([]);
    setBisEstimatePositionId("");
    setSelectedRowForBis(row);
    setBisSubmitDate(row.Date ? new Date(row.Date) : new Date());
    setBisMultipleDayJob(false);
    setBisSubmitDateTo(null);
    bisSubmitWorksRef.current = getBisWorkDescription(row, defaultMap);
    setBisSubmitAmount(String(row.Amounts ?? (constructionBisEnabled ? "" : 1)));
    setBisAmountUnit(String(row.Units ?? ""));
    if (constructionBisEnabled) {
      const measurement = bisMeasurementOptions.find(option =>
        normalizeDiaryQuantityUnit(option.name) === normalizeDiaryQuantityUnit(row.Units),
      );
      if (measurement) setBisSubmitMeasurement(measurement.id);
    }
    setBisInputResetKey((value) => value + 1);
    setBisPickerOpen(true);
    if (constructionBisEnabled) {
      setBisPickerLoading(false);
      setSelectedAttachmentUrls([]);
      setGalleryAttachmentPage(1);
      materialQuantitiesRef.current = {};
      for (const resource of Object.values(bisSendOptions)) {
        if (!resource.data || !resource.loadedAt || Date.now() - resource.loadedAt > 60_000) {
          void resource.refresh();
        }
      }
      return;
    }
    setBisPickerLoading(true);

    try {
      const [materials, attachments, measurements, responsiblePeople, preparedState] =
        await Promise.all([
          getBisCaseAvailableMaterials(siteId),
          getSiteGalleryAttachments(siteId),
          getBisCharacterMeasures(siteId),
          getBisAvailableResponsiblePersons(siteId),
          fimaDiary ? getFimaDiaryCollaboration({ siteId, recordId: row.id }) : Promise.resolve(null),
        ]);

      const materialOptions = materials.filter(
        (material): material is NonNullable<(typeof materials)[number]> =>
          material !== null,
      );
      setBisMaterialOptions(materialOptions);
      setGalleryAttachmentOptions(attachments);
      setGalleryAttachmentPage(1);
      setSelectedAttachmentUrls([]);
      materialQuantitiesRef.current = Object.fromEntries(
        materialOptions.map((material) => [material.id, fimaDiary ? String(preparedState?.materials.find((m) => m.id === material.id)?.quantity ?? "") : ""]),
      );
      setBisMeasurementOptions(measurements);
      setBisResponsiblePersonOptions(responsiblePeople);
      const defaultResponsible = responsiblePeople[0];
      setSelectedBisResponsiblePersonKey(
        defaultResponsible
          ? `${defaultResponsible.responsiblePersonId}:${defaultResponsible.responsiblePersonType}`
          : "",
      );
      if (measurements.length > 0) {
        const current = measurements.find(
          (item) => item.id === bisSubmitMeasurement,
        );
        setBisSubmitMeasurement(current?.id ?? measurements[0]?.id ?? "12");
      }
    } catch (e: any) {
      toast.error(e?.message ?? toastMessages.failedLoadBisOptions);
      setBisPickerOpen(false);
    } finally {
      setBisPickerLoading(false);
    }
  };

  const toggleAttachment = (attachmentUrl: string, checked: boolean) => {
    setSelectedAttachmentUrls((prev) =>
      checked
        ? Array.from(new Set([...prev, attachmentUrl]))
        : prev.filter((url) => url !== attachmentUrl),
    );
  };

  const approverKey = React.useCallback(
    (approver: BisApprover) =>
      `${approver.memberId}:${approver.memberType ?? ""}:${approver.level ?? ""}`,
    [],
  );

  const defaultApproverKeys = React.useCallback(
    (approvers: BisApprover[]) => {
      const firstPerLevel = new Map<string, string>();
      for (const approver of approvers) {
        const levelKey = String(approver.level ?? "");
        if (!firstPerLevel.has(levelKey)) {
          firstPerLevel.set(levelKey, approverKey(approver));
        }
      }
      return Array.from(firstPerLevel.values());
    },
    [approverKey],
  );

  const normalizeApprovalStatus = React.useCallback(
    (status: string | null | undefined) => {
      return (status ?? "").trim().toLowerCase();
    },
    [],
  );

  const isApprovedStatus = React.useCallback(
    (status: string | null | undefined) => {
      return normalizeApprovalStatus(status) === "approved";
    },
    [normalizeApprovalStatus],
  );

  const isApprovalPendingStatus = React.useCallback(
    (status: string | null | undefined) => {
      const normalized = normalizeApprovalStatus(status);
      return [
        "approving",
        "submitted_to_approve",
        "submitted",
        "pending",
        "pending_approval",
        "on_approval",
        "approval_in_progress",
        "ready_for_approval",
      ].includes(normalized);
    },
    [normalizeApprovalStatus],
  );

  const getBisStatusLabel = React.useCallback(
    (status: string | null | undefined) => {
      const normalized = normalizeApprovalStatus(status);
      if (!normalized) return "WorksRecorded";
      if (normalized === "approved") return t.bisApproved;
      if (isApprovalPendingStatus(status)) return t.bisPending;
      if (["sent", "draft", "created"].includes(normalized)) return t.bisDraft;
      return t.bisDraft;
    },
    [isApprovalPendingStatus, normalizeApprovalStatus, t],
  );

  const getBisStatusClassName = React.useCallback(
    (status: string | null | undefined) => {
      const normalized = normalizeApprovalStatus(status);
      if (!normalized)
        return "border border-slate-200 bg-slate-50 text-slate-700";
      if (normalized === "approved")
        return "border border-emerald-200 bg-emerald-50 text-emerald-700";
      if (isApprovalPendingStatus(status))
        return "border border-sky-200 bg-sky-50 text-sky-700";
      if (["sent", "draft", "created"].includes(normalized))
        return "border border-blue-200 bg-blue-50 text-blue-700";
      return "border border-blue-200 bg-blue-50 text-blue-700";
    },
    [isApprovalPendingStatus, normalizeApprovalStatus],
  );

  const sortedGalleryAttachmentOptions = React.useMemo(
    () =>
      [...galleryAttachmentOptions].sort((a, b) => {
        const aTime = a.date ? new Date(a.date).getTime() : 0;
        const bTime = b.date ? new Date(b.date).getTime() : 0;
        return bTime - aTime;
      }),
    [galleryAttachmentOptions],
  );

  const galleryTotalPages = Math.max(
    1,
    Math.ceil(sortedGalleryAttachmentOptions.length / GALLERY_PAGE_SIZE),
  );

  const pagedGalleryAttachments = React.useMemo(() => {
    const safePage = Math.min(galleryAttachmentPage, galleryTotalPages);
    const start = (safePage - 1) * GALLERY_PAGE_SIZE;
    return sortedGalleryAttachmentOptions.slice(
      start,
      start + GALLERY_PAGE_SIZE,
    );
  }, [
    GALLERY_PAGE_SIZE,
    galleryAttachmentPage,
    galleryTotalPages,
    sortedGalleryAttachmentOptions,
  ]);

  React.useEffect(() => {
    if (galleryAttachmentPage > galleryTotalPages) {
      setGalleryAttachmentPage(galleryTotalPages);
    }
  }, [galleryAttachmentPage, galleryTotalPages]);

  const openApprovalDialog = async (row: DiaryRow) => {
    if (!bisApprovalEnabled) return;
    if (!row.id || !row.BISId) {
      toast.error(toastMessages.sendSiteDiaryToBisFirst);
      return;
    }

    try {
      const currentStatus = await getSiteDiaryBisApprovalStatus(row.id);
      if (currentStatus) {
        setBisApprovalStatusByRowId((prev) => ({
          ...prev,
          [row.id as string]: currentStatus,
        }));
      }
      if (
        isApprovedStatus(currentStatus) ||
        isApprovalPendingStatus(currentStatus)
      ) {
        return;
      }

      setApprovalRow(row);
      setApproverDialogOpen(true);
      const approvers = await getPossibleSiteDiaryBisApprovers(row.id);
      setApproverOptions(approvers);
      setSelectedApproverKeys(defaultApproverKeys(approvers));
    } catch (e: any) {
      toast.error(e?.message ?? toastMessages.failedLoadBisApprovers);
      setApproverDialogOpen(false);
    }
  };

  const submitApproval = async () => {
    if (!approvalRow?.id) {
      toast.error(toastMessages.noRecordSelectedForApproval);
      return;
    }

    const selectedApprovers = approverOptions.filter((approver) =>
      selectedApproverKeys.includes(approverKey(approver)),
    );

    if (selectedApprovers.length === 0) {
      toast.error(toastMessages.selectAtLeastOneApprover);
      return;
    }

    try {
      setApprovalLoading(true);
      const result = await submitSiteDiaryRecordToBisApproval(
        approvalRow.id,
        selectedApprovers.map((approver) => ({
          memberId: approver.memberId,
          memberType: approver.memberType,
          level: approver.level,
        })),
      );
      setBisApprovalStatusByRowId((prev) => ({
        ...prev,
        [approvalRow.id as string]: result.status,
      }));
      await refreshRowsWithBisSync({ skipSync: true });
      toast.success(toastMessages.siteDiarySubmittedForApproval);
      setApproverDialogOpen(false);
    } catch (e: any) {
      toast.error(e?.message ?? toastMessages.failedSubmitApproval);
    } finally {
      setApprovalLoading(false);
    }
  };

  const openCopyDialog = (row: DiaryRow) => {
    setCopyTargetRow(row);
    setCopyTargetDate(row.Date ? new Date(row.Date) : new Date());
    setCopyDialogOpen(true);
  };

  const handleCopyRecord = async () => {
    if (copyTargetRow?.id && diarySaveQueue?.hasPending(copyTargetRow.id)) {
      toast.error("Vispirms sagaidiet ieraksta saglabāšanu.");
      return;
    }
    if (!copyTargetRow?.id || !copyTargetDate) {
      toast.error(toastMessages.selectRecordAndTargetDate);
      return;
    }

    try {
      setCopyLoading(true);
      await copySiteDiaryRecordToDate(
        copyTargetRow.id,
        copyTargetDate.toISOString(),
        siteId,
        { flowId: siteDiaryFlowId },
      );
      if (!siteId) return;
      if (sbStommeReview) sbStommeCache.gallery.invalidate(siteId);
      await refreshRowsWithBisSync({ invalidateCache: isZtcSite });
      reloadFilledDays();
      toast.success(toastMessages.recordCopiedLocally);
      setCopyDialogOpen(false);
    } catch (e: any) {
      toast.error(e?.message ?? toastMessages.failedCopyRecord);
    } finally {
      setCopyLoading(false);
    }
  };

  const handleDeleteRecord = async (row: DiaryRow) => {
    if (!row.id) return;
    if (diarySaveQueue?.hasPending(row.id)) {
      toast.error("Vispirms sagaidiet saglabāšanu vai atceliet gaidošās izmaiņas.");
      return;
    }
    const confirmed = window.confirm(
      "Delete this site diary record? This action cannot be undone.",
    );
    if (!confirmed) return;

    try {
      await deleteSiteDiaryRecord({
        id: row.id,
        siteId,
        flowId: siteDiaryFlowId,
      });
      if (sbStommeReview && siteId) sbStommeCache.gallery.invalidate(siteId);
      if (fimaRecordId === row.id) {
        setFimaRecordId(null);
        setFimaSelectedRow(null);
      }
      setSelectedRecordIds(previous => {
        const next = new Set(previous);
        next.delete(row.id as string);
        return next;
      });
      await refreshRowsWithBisSync({ skipSync: true, invalidateCache: isZtcSite });
      reloadFilledDays();
      toast.success(toastMessages.recordDeleted);
    } catch (e: any) {
      toast.error(e?.message ?? toastMessages.failedDeleteRecord);
    }
  };

  const handleSyncBisRecords = async () => {
    if (!siteId) {
      toast.error(toastMessages.missingSiteId);
      return;
    }

    try {
      setBisSyncLoading(true);
      const result = await syncDeletedSiteDiaryBisRecords(siteId, true);
      await refreshRowsWithBisSync({ skipSync: true });

      if (result.cleared > 0) {
        setBisSentRowIds((prev) => {
          const next = new Set(prev);
          result.clearedRecordIds.forEach((id) => next.delete(id));
          return next;
        });
        setBisApprovalStatusByRowId((prev) => {
          const next = { ...prev };
          result.clearedRecordIds.forEach((id) => {
            delete next[id];
          });
          return next;
        });
        toast.success(toastMessages.bisLinksRemoved(result.cleared));
      } else {
        toast.success(toastMessages.bisSyncNoDeletedRecords);
      }
    } catch (e: any) {
      toast.error(e?.message ?? toastMessages.failedSyncBisRecords);
    } finally {
      setBisSyncLoading(false);
    }
  };

  const handleRefreshRecords = async () => {
    if (!siteId) {
      toast.error(toastMessages.missingSiteId);
      return;
    }

    try {
      setRecordsRefreshLoading(true);
      setError(null);
      if (sbStommeReview) {
        sbStommeCache.gallery.invalidate(siteId);
        sbStommeCache.diaryCreateOptions.invalidate(siteId);
      }
      if (onRefreshCachedProject) await onRefreshCachedProject();
      else await refreshRowsWithBisSync({ skipSync: true });
      if (sbStommeReview) setFilterOptionsRevision((revision) => revision + 1);
      reloadFilledDays();
    } catch (e: any) {
      const message = e?.message ?? "Failed to refresh site diary records";
      setError(message);
      toast.error(message);
    } finally {
      setRecordsRefreshLoading(false);
    }
  };

  const handleSendRowToBis = async () => {
    if (bisSendPending.current) return;
    if (!selectedRowForBis?.id) {
      toast.error(toastMessages.missingSelectedRecordId);
      return;
    }

    const selectedMaterials = bisMaterialOptions
      .map((material) => {
        const available = Number(material.availableQuantity ?? 0);
        const requested = Number.parseFloat(
          materialQuantitiesRef.current[material.id] ?? "",
        );
        const normalizedRequested = Number.isFinite(requested) ? requested : 0;
        return {
          constructionMaterialId: material.id,
          quantity: Math.max(0, Math.min(normalizedRequested, available)),
        };
      })
      .filter((material) => material.quantity > 0);

    const selectedResponsiblePerson = bisResponsiblePersonOptions.find(
      (item) =>
        `${item.responsiblePersonId}:${item.responsiblePersonType}` ===
        selectedBisResponsiblePersonKey,
    );
    if (
      !selectedResponsiblePerson?.responsiblePersonId ||
      !selectedResponsiblePerson?.responsiblePersonType
    ) {
      toast.error(toastMessages.selectResponsiblePerson);
      return;
    }

    if (bisMultipleDayJob) {
      if (!bisSubmitDateTo) {
        toast.error(t.pickBisEventDateTo);
        return;
      }
      if (bisSubmitDate) {
        const start = new Date(bisSubmitDate);
        start.setHours(0, 0, 0, 0);
        const end = new Date(bisSubmitDateTo);
        end.setHours(0, 0, 0, 0);
        if (end <= start) {
          toast.error(t.bisEventDateToMustBeAfterStart);
          return;
        }
      }
    }

    const recordId = selectedRowForBis.id;
    try {
      bisSendPending.current = true;
      setBisSendingRowId(recordId);
      setBisPickerOpen(false);

      const result = await sendSiteDiaryRecordToBis(recordId, {
        projectDocumentIds: bisProjectDocumentIds,
        estimatePositionId: bisEstimatePositionId || null,
        materials: selectedMaterials,
        attachments: selectedAttachmentUrls.map((url) => ({ url })),
        eventDate: bisSubmitDate ? toLocalDateKey(bisSubmitDate) : undefined,
        eventDateTo:
          bisMultipleDayJob && bisSubmitDateTo
            ? toLocalDateKey(bisSubmitDateTo)
            : undefined,
        worksDescription: bisSubmitWorksRef.current,
        amount: bisParsedAmount !== null && Number.isFinite(bisParsedAmount) ? bisParsedAmount : null,
        measurement: bisEstimateMeasurement?.id ?? bisSubmitMeasurement,
        quantityUnit: bisAmountUnit,
        responsiblePersonId: selectedResponsiblePerson.responsiblePersonId,
        responsiblePersonType: selectedResponsiblePerson.responsiblePersonType,
      });

      if (!result.bisId) {
        throw new Error(toastMessages.bisRecordIdUnconfirmed);
      }
      toast.success(toastMessages.siteDiarySentToBis);
      if (currentBisScope.current !== bisScope) return;
      const bisStatus = String(result.response?.data?.attributes?.status ?? (constructionBisEnabled ? "sent" : "draft"));
      const confirmed = { id: recordId, BISId: result.bisId, bisStatus };
      setRows(current => current.map(row =>
        row.id === recordId ? { ...row, ...confirmed } : row,
      ));
      setBisApprovalStatusByRowId(current => ({ ...current, [recordId]: bisStatus }));
      setBisSentRowIds(current => new Set(current).add(recordId));

      if (constructionBisEnabled && siteId) {
        const baseline = fimaCurrentRows.current.filter(row => row.id).map(row => ({
          id: row.id!, BISId: row.BISId ?? null, bisStatus: row.bisStatus ?? null,
        }));
        const syncBaseline = baseline.map(row => row.id === recordId ? confirmed : row);
        setBisBackgroundSyncCount(count => count + 1);
        void Promise.resolve()
          .then(() => fetch(`/api/sites/${encodeURIComponent(siteId)}/bis-diary`, { method: "POST" }))
          .then(async response => {
            if (!response.ok) throw new Error("BIS sync failed");
            const data = await response.json();
            if (!Array.isArray(data.records)) throw new Error("Invalid BIS sync response");
            if (currentBisScope.current !== bisScope) return;
            const records = data.records as BisDiaryLink[];
            setRows(current => mergeBisDiaryLinks(current, syncBaseline, records));
            setBisApprovalStatusByRowId(current => {
              const merged = { ...current };
              const previous = new Map(syncBaseline.map(row => [row.id, row]));
              const currentRows = new Map(fimaCurrentRows.current.map(row => [row.id, row]));
              for (const row of records) {
                const before = previous.get(row.id);
                if (before &&
                  (currentRows.get(row.id)?.BISId ?? null) === before.BISId &&
                  (current[row.id] ?? "") === (before.bisStatus ?? "")) {
                  merged[row.id] = row.bisStatus ?? "";
                }
              }
              return merged;
            });
            setBisSentRowIds(current => {
              const remaining = new Set(current);
              const previous = new Map(syncBaseline.map(row => [row.id, row]));
              const currentRows = new Map(fimaCurrentRows.current.map(row => [row.id, row]));
              for (const record of records) {
                const before = previous.get(record.id);
                const row = currentRows.get(record.id);
                if (!record.BISId && before &&
                  (row?.BISId ?? null) === before.BISId &&
                  (row?.bisStatus ?? null) === before.bisStatus) {
                  remaining.delete(record.id);
                }
              }
              return remaining;
            });
          })
          .catch(() => {
            if (currentBisScope.current === bisScope) toast.info("Ieraksts ir saglabāts BIS. Žurnāla sinhronizāciju neizdevās pabeigt; izmantojiet BIS atjaunošanas pogu.");
          })
          .finally(() => {
            if (currentBisScope.current === bisScope) setBisBackgroundSyncCount(count => Math.max(0, count - 1));
          });
        void bisSendOptions.materials.refresh();
        return;
      }

      if (fimaDiary && siteId) {
        try {
          const state = await refreshFimaBisMaterials({ siteId, recordId });
          if (currentBisScope.current !== bisScope) return;
          updateFimaCollaboration(recordId, state);
        } catch {
          toast.info("Ieraksts izveidots BIS. Materiālu sarakstu var atjaunot kolonnā ‘Materiāli’.");
        }
      }
      try {
        if (currentBisScope.current === bisScope) await refreshRowsWithBisSync({ invalidateCache: isZtcSite });
      } catch {
        if (currentBisScope.current === bisScope) toast.info(toastMessages.failedSyncBisRecords);
      }
    } catch (e: any) {
      toast.error(e?.message ?? toastMessages.failedSendSiteDiaryToBis);
    } finally {
      bisSendPending.current = false;
      setBisSendingRowId(null);
    }
  };

  const handleOpenRecordInBis = async (row: DiaryRow) => {
    if (!row?.id || !row.BISId) {
      toast.error(toastMessages.recordNotSentToBisYet);
      return;
    }

    try {
      const url = await getSiteDiaryRecordBisUrl(row.id);
      if (!url) {
        toast.error(toastMessages.bisUrlUnavailable);
        return;
      }
      window.open(url, "_blank", "noopener,noreferrer");
    } catch (e: any) {
      toast.error(e?.message ?? toastMessages.failedOpenRecordInBis);
    }
  };
  const renderExternalBisRecord = (href: string) => (
    <Button asChild size="sm" variant="outline" className="h-8">
      <a href={href} target="_blank" rel="noopener noreferrer">
        {t.openInBis}
        <ExternalLink aria-hidden="true" className="h-3 w-3" />
      </a>
    </Button>
  );
  const renderProdevBisStatus = (row: DiaryRow) => {
    const status = row.prodevBisWorkLink?.status
      ?? (row.id ? bisApprovalStatusByRowId[row.id] : undefined)
      ?? row.bisStatus
      ?? (row.BISId ? "draft" : null);
    return <FimaBisState status={status} language={language} />;
  };

  const renderProdevMaterialDraftLink = (draft: ProdevMaterialDraftLink) =>
    siteId ? (
      <a
        key={draft.id}
        href={`/dashboard/sites/${siteId}/BIS?materialId=${draft.id}`}
        target="_blank"
        rel="noopener noreferrer"
        className="block rounded px-1 text-xs leading-snug text-blue-700 underline-offset-2 hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-600"
      >
        {draft.label}
      </a>
    ) : null;

  const renderDiaryBisLink = (row: DiaryRow) => {
    if (row.externalBisRecordUrl) return renderExternalBisRecord(row.externalBisRecordUrl);
    if (prodevBisReview && row.prodevMaterialDeliveryDraft) {
      return renderProdevMaterialDraftLink(row.prodevMaterialDeliveryDraft);
    }
    const work = prodevBisReview ? row.prodevBisWorkLink : undefined;
    const receipt = prodevBisReview ? row.prodevBisMaterialReceiptLink : undefined;
    const link = work ?? receipt;
    const linkUrl = work
      ? getProdevBisWorkUrl(work)
      : receipt && getProdevBisMaterialReceiptUrl(receipt);
    const className = "inline-flex min-h-6 max-w-full items-center gap-1 rounded px-1 text-left text-xs font-medium text-blue-700 dark:text-blue-300 hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600";
    if (link && linkUrl) {
      return (
        <>
          <a
            href={linkUrl}
            target="_blank"
            rel="noopener noreferrer"
            className={className}
            aria-label={`${t.openInBis} · Nr. ${link.number}`}
          >
            Nr. {link.number}
            <ExternalLink aria-hidden="true" className="h-3 w-3 shrink-0" />
          </a>
          {work?.materialDrafts?.map(renderProdevMaterialDraftLink)}
        </>
      );
    }
    if (row.id && row.BISId) {
      return (
        <button type="button" className={className} onClick={() => handleOpenRecordInBis(row)}>
          {t.openInBis}
          <ExternalLink aria-hidden="true" className="h-3 w-3 shrink-0" />
        </button>
      );
    }
    return null;
  };

  const renderDiaryBisAction = (row: DiaryRow) => {
    if (row.externalBisRecordUrl) return compactDiaryTable ? null : renderExternalBisRecord(row.externalBisRecordUrl);
    if (prodevBisReview && row.prodevBisMaterialReceiptLink) {
      return compactDiaryTable ? null : renderDiaryBisLink(row);
    }
    if (prodevBisReview && (row.prodevBisWorkLink || row.prodevMaterialDeliveryDraft)) return null;

    const approvalStatus = (row.id ? bisApprovalStatusByRowId[row.id] : undefined)
      ?? (compactDiaryTable ? row.bisStatus : null);
    const isPendingApproval = isApprovalPendingStatus(approvalStatus);
    const isApproved = isApprovedStatus(approvalStatus);
    const isSent = Boolean(row.BISId || (row.id && bisSentRowIds.has(row.id)));
    if (!isSent) {
      return (
        <Button
          size="sm"
          variant="outline"
          className="h-8 bg-green-600 text-white hover:bg-green-700"
          disabled={!row.id || !canSendToBis(row) || bisSendingRowId !== null}
          title={!canSendToBis(row) ? "Izvēlieties atzīmi “Sūtīt uz BIS”." : undefined}
          onClick={() => openBisPicker(row)}
        >
          {bisSendingRowId && bisSendingRowId === row.id ? (
            <><Loader2 className="h-3 w-3 animate-spin" />{t.sending}</>
          ) : t.sendToBis}
        </Button>
      );
    }

    if (!bisApprovalEnabled) {
      return compactDiaryTable ? null : <span className="text-sm text-muted-foreground">{t.sentToBis}</span>;
    }
    if (compactDiaryTable && (isPendingApproval || isApproved)) return null;

    return (
      <Button
        size="sm"
        variant="outline"
        className={cn(
          "h-auto min-h-8 max-w-full whitespace-normal px-2 py-1 text-center leading-tight [overflow-wrap:anywhere]",
          isApproved
            ? "bg-green-600 text-white hover:bg-green-600"
            : isPendingApproval
              ? "cursor-not-allowed border border-border bg-muted text-muted-foreground hover:bg-muted"
              : "bg-blue-600 text-white hover:bg-blue-700",
        )}
        disabled={!row.id || isPendingApproval || isApproved}
        onClick={() => openApprovalDialog(row)}
      >
        {isApproved ? <><ShieldCheck className="h-3 w-3" />{t.approved}</>
          : isPendingApproval ? t.sentForApproval : t.sendForApproval}
      </Button>
    );
  };

  const renderGroupedDiaryBis = (row: DiaryRow) => {
    const status = (row.id ? bisApprovalStatusByRowId[row.id] : undefined)
      ?? row.bisStatus
      ?? (row.BISId || (row.id && bisSentRowIds.has(row.id)) ? "draft" : null);
    return (
      <div className="flex min-w-0 flex-col items-start gap-1">
        {prodevBisReview ? renderProdevBisStatus(row) : (
          <Badge className={cn("max-w-full whitespace-normal rounded-full px-2 py-0.5 font-medium", getBisStatusClassName(status))}>
            {getBisStatusLabel(status)}
          </Badge>
        )}
        {renderDiaryBisLink(row)}
        {bisUiEnabled ? renderDiaryBisAction(row) : null}
      </div>
    );
  };

  const handleDownloadPdf = async (groupKey: string, date: Date) => {
    if (!siteId) return;

    try {
      setPdfLoadingKey(groupKey);

      const res = await generateSiteDiaryPdf({
        siteId,
        dateISO: date.toISOString(),
      });

      const { fileName, base64 } = res;

      const byteChars = atob(base64);
      const byteNumbers = new Array(byteChars.length);
      for (let i = 0; i < byteChars.length; i++) {
        byteNumbers[i] = byteChars.charCodeAt(i);
      }
      const byteArray = new Uint8Array(byteNumbers);

      const blob = new Blob([byteArray], { type: "application/pdf" });
      const url = window.URL.createObjectURL(blob);

      const a = document.createElement("a");
      a.href = url;
      a.download =
        fileName || `SiteDiary_${date.toISOString().slice(0, 10)}.pdf`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.URL.revokeObjectURL(url);
    } catch (err) {
      console.error("Error generating PDF via server action", err);
    } finally {
      setPdfLoadingKey(null);
    }
  };

  // this flag is reset on every render – used to mark only the first green day / first card
  let firstFilledMarked = false;
  const DayListContainer = sbStommeReview ? React.Fragment : isZtcSite ? ScrollArea : "div";
  const dayListProps = sbStommeReview ? {} : {
    className: cn(
      "rounded-md border bg-background",
      isZtcSite && "h-[60vh] sm:h-[70vh]",
      Toolbar && "border-0 [&>div]:p-0",
    ),
  };
  const sbStommeDailyView = sbStommeReview && viewMode === "list";
  const refreshRecordsButton = (
    <Button
      type="button"
      size={sbStommeDailyView ? "sm" : "default"}
      variant="outline"
      onClick={handleRefreshRecords}
      disabled={recordsRefreshLoading}
    >
      <RefreshCw
        aria-hidden="true"
        className={cn(
          "h-4 w-4",
          !sbStommeDailyView && "mr-2",
          recordsRefreshLoading && "animate-spin",
        )}
      />
      {recordsRefreshLoading ? t.refreshing : t.refreshRecords}
    </Button>
  );

  const createDiaryEntry = sbStommeDailyView && sbStommeRole && siteId && (
    <SbStommeCreateDiaryEntry
      key={siteId}
      siteId={siteId}
      language={language}
      onSaved={() => {
        sbStommeCache.diary.invalidate(siteId);
        sbStommeCache.forma2.invalidate(siteId);
        sbStommeCache.workAnalysis.invalidate(siteId);
        sbStommeCache.reportPeople.invalidate(siteId);
        sbStommeCache.gallery.invalidate(siteId);
        setFilterOptionsRevision((revision) => revision + 1);
        void refreshRowsWithBisSync({ skipSync: true }).catch(() => {
          toast.error(language === "lv"
            ? "Neizdevās atjaunot ierakstus."
            : "Could not refresh the records.");
        });
      }}
    />
  );

  const registerButton = (
    !isZtcSite ? (
      <button
        type="button"
        onClick={() =>
          window.open("https://wa.me/37127445304", "_blank")
        }
        aria-label={sbToolbar ? t.recordViaWhatsAppShort : undefined}
        className={sbToolbar
          ? "inline-flex items-center gap-2 rounded-md text-sm"
          : Toolbar
          ? "inline-flex h-9 items-center justify-center gap-2 rounded-md bg-emerald-700 px-3 text-sm font-medium text-white hover:bg-emerald-800"
          : "inline-flex items-center justify-center gap-2 rounded-md border border-green-100 bg-white px-3 py-1.5 text-sm font-medium text-green-600 shadow-sm transition hover:bg-green-50 hover:text-green-700"}
        data-tour="calendar"
      >
        <WhatsAppIcon size={sbToolbar ? 16 : undefined} />
        {sbToolbar ? "WhatsApp" : (
          <>
            <span className="hidden sm:inline">
              {Toolbar ? "Reģistrēt WhatsApp" : t.recordViaWhatsApp}
            </span>
            <span className="sm:hidden">{t.recordViaWhatsAppShort}</span>
          </>
        )}
      </button>
    ) : null
  );
  const excelAction = !workAnalysisActive && (sbStommeReview && siteId ? (
    <SbStommeDiaryExcelAction
      key={`${siteId}:${sbStommeRole ?? "read"}`}
      siteId={siteId}
      managerRole={sbStommeRole}
      language={language}
      onExportFiltered={exportToExcel}
      exportingFiltered={Boolean(excelExportLoading)}
      onRestoreFocus={sbToolbar ? () => sbDiaryActionsTrigger.current?.focus({ preventScroll: true }) : undefined}
    />
  ) : (
    <Button
      variant="outline"
      onClick={exportToExcel}
      disabled={Boolean(excelExportLoading)}
    >
      {excelExportLoading === "siteDiary" ? (
        <Loader2 className="mr-2 h-4 w-4 animate-spin" />
      ) : null}
      {t.exportToExcel}
    </Button>
  ));
  const refreshDiaryOptions = () => {
    setOptionsRevision((revision) => revision + 1);
    if (sbStommeReview && siteId) {
      sbStommeCache.workAnalysis.invalidate(siteId);
      sbStommeCache.diaryCreateOptions.invalidate(siteId);
    }
    void onFimaSync?.();
  };
  const diaryOptions = !isZtcSite && siteId ? (
    <SiteDiaryOptionsManager
      siteId={siteId}
      organizationLanguage={organizationLanguage}
      sbStommePlanning={sbStommeReview}
      onSaved={refreshDiaryOptions}
    />
  ) : null;
  const diaryFeedback = !isZtcSite && siteId ? (
    <DiaryFeedbackBrain key={siteId} siteId={siteId} organizationLanguage={organizationLanguage} />
  ) : null;
  const diaryTools = (
    !isZtcSite && siteId ? (
      <>
        {diaryFeedback}
        <PlannerControls
          planner={planner}
          includeWeeklyExport={!Toolbar}
          organizationLanguage={organizationLanguage}
          onCatalogChanged={refreshDiaryOptions}
          onShow={() => setViewMode("list")}
        />
        {diaryOptions}
      </>
    ) : null
  );
  const syncStatus = (
    constructionBisEnabled && bisBackgroundSyncCount > 0 ? (
      <output className="flex items-center gap-2 text-xs text-muted-foreground">
        <Loader2 aria-hidden="true" className="h-3 w-3 animate-spin" />
        BIS saglabāts · sinhronizē žurnālu…
      </output>
    ) : null
  );
  const refreshActions = (
    <>
      {fimaDiary ? <FimaActsRefreshButton siteId={siteId} onRefreshed={backgroundRefresh} /> : null}
      {bisUiEnabled ? (
        <Button
          variant="outline"
          onClick={handleSyncBisRecords}
          disabled={bisSyncLoading}
        >
          <RefreshCw
            className={cn(
              "mr-2 h-4 w-4",
              bisSyncLoading ? "animate-spin" : "",
            )}
          />
          {bisSyncLoading ? t.refreshing : t.refreshBisSync}
        </Button>
      ) : !workAnalysisActive && (!sbStommeDailyView || sbToolbar) ? refreshRecordsButton : null}
    </>
  );

  return (
    <TooltipProvider>
      <DiaryPhotoUploadProvider>
      {showDiarySourceColumn && sourceSidebar ? (
        <DiarySourceSidebar
          row={active ? sourceRow : null}
          onClose={() => setSourceRow(null)}
          onRestoreFocus={() => sourceTrigger.current?.focus({ preventScroll: true })}
        />
      ) : null}
      {active && siteId && !error && (!hasLoadedRowsOnce || imagesPreloading) ? (
        <ProjectOpeningOverlay label={language === "lv" ? "Ielādē būvdarbu žurnālu…" : "Loading construction diary…"} progress={imagesPreloading && pageImagesLoading ? diaryImageProgress : null} />
      ) : null}
      <div
        ref={fimaTableContainer}
        data-performance-ready={
          hasLoadedRowsOnce && !imagesPreloading ? "project-diary" : undefined
        }
        className={cn("w-full mx-auto px-2 sm:px-4 py-4", fimaDiary && "select-text", compactToolbar && "pt-0", sbToolbar && "sm:px-2")}
        style={{ maxWidth: compactToolbar || fimaDiary ? "none" : `${screenWidth}rem`, minWidth: 0 }}
      >
        <Tabs
          className={compactToolbar ? "gap-0" : undefined}
          value={viewMode}
          onValueChange={(v) => {
            if (v === "entries" || v === "analysis") setWorkAnalysisView(v);
            setViewMode(v as typeof viewMode);
          }}
        >
          {sbToolbar ? (
            <>
              <SbStommeDiaryToolbar
                language={language}
                view={viewMode === "calendar" || viewMode === "gallery" ? viewMode : "list"}
                onViewChange={setViewMode}
                search={{ inputRef: keywordInputRef, value: keywordFilter, onChange: handleKeywordInputChange }}
                open={filtersOpen}
                toggle={() => setFiltersOpen((open) => !open)}
                filters={activeDailyFilters}
                clear={clearFilters}
                recordCount={hasLoadedRowsOnce && !loading ? serverListTotalCount : undefined}
                create={createDiaryEntry}
                actionsTriggerRef={sbDiaryActionsTrigger}
                primaryActions={<>
                  {refreshActions}
                  {excelAction}
                  {diaryOptions}
                </>}
                secondaryActions={<>
                  {registerButton}
                  {diaryFeedback}
                  {beginHours.enabled && siteId ? <BeginHoursImport key={siteId} siteId={siteId} onSaved={beginHours.reload} /> : null}
                </>}
              />
              {beginHours.error ? <span role="alert" className="text-sm text-destructive">{beginHours.error}</span> : null}
              {syncStatus}
            </>
          ) : Toolbar ? (
            <>
              <Toolbar
                title={fimaDiary ? "BIS žurnāls" : t.title}
                view={viewMode === "calendar" || viewMode === "gallery" ? viewMode : "list"}
                onViewChange={setViewMode}
                search={{ inputRef: keywordInputRef, value: keywordFilter, onChange: handleKeywordInputChange }}
                filters={{
                  open: filtersOpen,
                  toggle: () => setFiltersOpen((open) => !open),
                  clear: clearFilters,
                  from: dateFrom,
                  to: dateTo,
                  work: workFilter,
                  location: floorFilter,
                  removeFrom: () => setDateFrom(null),
                  removeTo: () => setDateTo(null),
                  removeWork: () => setWorkFilter("__ALL__"),
                  removeLocation: () => setFloorFilter("__ALL__"),
                  bis: fimaDiary ? fimaFilters : undefined,
                  setBis: setFimaFilters,
                }}
                register={registerButton}
                exports={<>
                  {excelAction}
                  {planner.siteId && <WeeklyPdfExport siteId={planner.siteId} organizationLanguage={organizationLanguage} />}
                </>}
                tools={<>
                  {diaryTools}
                  {beginHours.enabled && siteId ? <BeginHoursImport key={siteId} siteId={siteId} onSaved={beginHours.reload} /> : null}
                </>}
                refresh={refreshActions}
              />
              {beginHours.error ? <span role="alert" className="text-sm text-destructive">{beginHours.error}</span> : null}
              {syncStatus}
            </>
          ) : (
          <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="space-y-1">
              <h2 className="text-xl sm:text-2xl font-semibold tracking-tight">
                {isZtcSite ? t.productionJournalTitle : t.title}
              </h2>
              <p className="text-sm text-muted-foreground">{t.subtitle}</p>
            </div>

            <div className="flex flex-col items-stretch gap-2 sm:items-end">
              <TabsList className={cn("self-start sm:self-end", sbStommeReview && "h-auto max-w-full flex-wrap")}>
                <TabsTrigger value="list">{sbStommeReview ? (language === "lv" ? "Dienas" : "Days") : t.tabList}</TabsTrigger>
                {sbStommeReview && (
                  <>
                    <TabsTrigger value="entries">{language === "lv" ? "Ieraksti" : "Records"}</TabsTrigger>
                    <TabsTrigger value="analysis">{language === "lv" ? "Analīze" : "Analysis"}</TabsTrigger>
                  </>
                )}
                <TabsTrigger value="calendar">{t.tabCalendar}</TabsTrigger>
                <TabsTrigger value="gallery">{t.tabGallery}</TabsTrigger>
              </TabsList>

              <div className="flex flex-col items-stretch gap-2 sm:flex-row sm:flex-wrap sm:items-center sm:justify-end">
                {beginHours.enabled && siteId ? <BeginHoursImport key={siteId} siteId={siteId} onSaved={beginHours.reload} /> : null}
                {beginHours.error ? <span role="alert" className="text-sm text-destructive">{beginHours.error}</span> : null}
                {registerButton}
                {excelAction}
                {diaryTools}
                {isZtcSite ? (
                  <>
                    <Button variant="outline" onClick={ztc.openRateDialog}>
                      Darbu likmes
                    </Button>
                    <Button
                      variant="outline"
                      onClick={exportZtcElements}
                      disabled={Boolean(excelExportLoading)}
                    >
                      {excelExportLoading === "ztcElements" ? (
                        <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                      ) : null}
                      Pa elementiem
                    </Button>
                    <Button
                      variant="outline"
                      onClick={exportZtcPayroll}
                      disabled={Boolean(excelExportLoading)}
                    >
                      {excelExportLoading === "ztcPayroll" ? (
                        <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                      ) : null}
                      Algu Excel
                    </Button>
                    <Button
                      variant="outline"
                      onClick={exportZtcProductivity}
                      disabled={Boolean(excelExportLoading)}
                    >
                      {excelExportLoading === "ztcProductivity" ? (
                        <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                      ) : null}
                      Produktivitāte
                    </Button>
                  </>
                ) : null}
                {syncStatus}
                {refreshActions}
              </div>
            </div>
          </div>
          )}

          {sbStommeReview && siteId && workAnalysisView && (
            <TabsContent value={workAnalysisView} forceMount hidden={!workAnalysisActive} className={cn("mt-0", !workAnalysisActive && "hidden")}>
              <React.Suspense fallback={<Skeleton className="h-48 w-full" />}>
                <SbStommeWorkAnalysis
                  key={`${siteId}:${sbStommeRole ?? "read"}`}
                  siteId={siteId}
                  role={sbStommeRole}
                  language={language}
                  locations={sbStommeLocations}
                  mode={workAnalysisView}
                  active={Boolean(workAnalysisActive && active)}
                  onShowEntries={() => { setWorkAnalysisView("entries"); setViewMode("entries"); }}
                  onChanged={() => {
                    void refreshRowsWithBisSync({ skipSync: true }).catch(() => {
                      toast.error(language === "lv" ? "Neizdevās atjaunot dienu žurnālu." : "Could not refresh the daily diary.");
                    });
                  }}
                />
              </React.Suspense>
            </TabsContent>
          )}

          {/* CALENDAR VIEW */}
          <TabsContent value="calendar" className="mt-0">
            {/* Month Navigation */}
            <div className="mb-4 flex items-center justify-between">
              <Button
                variant="outline"
                size="sm"
                className="p-2 text-sm sm:px-4 sm:py-2"
                onClick={() => {
                  if (currentMonth === 0) {
                    setCurrentMonth(11);
                    setCurrentYear((y) => y - 1);
                  } else setCurrentMonth((m) => m - 1);
                }}
              >
                &lt;
              </Button>
              <div className="px-2 text-center text-lg font-medium sm:text-xl">
                {monthName} {currentYear}
              </div>
              <Button
                variant="outline"
                size="sm"
                className="p-2 text-sm sm:px-4 sm:py-2"
                onClick={() => {
                  if (currentMonth === 11) {
                    setCurrentMonth(0);
                    setCurrentYear((y) => y + 1);
                  } else setCurrentMonth((m) => m + 1);
                }}
              >
                &gt;
              </Button>
            </div>

            {/* Days of Week Header */}
            <div className="mb-1 grid grid-cols-7 gap-1 sm:gap-2">
              {t.daysOfWeek.map((day) => (
                <div
                  key={day}
                  className="truncate text-center text-xs font-medium text-gray-500 sm:text-sm"
                >
                  {day.substring(0, 2)}
                </div>
              ))}
            </div>

            {/* Calendar Grid */}
            <div className="grid grid-cols-7 gap-1 sm:gap-2">
              {weeks.map((week, i) =>
                week.map((dateObj, j) => {
                  const isFilled =
                    !!dateObj && filledDays.includes(dateObj.getDate());

                  let dataTour: string | undefined;
                  if (isFilled && !firstFilledMarked) {
                    dataTour = "first-completed-diary-record";
                    firstFilledMarked = true;
                  }

                  return (
                    <Card
                      key={`${i}-${j}`}
                      data-tour={dataTour}
                      className={cn(
                        "flex aspect-square min-h-[32px] items-center justify-center transition-all sm:min-h-[64px]",
                        !dateObj && "border-0 bg-transparent shadow-none",
                        isFilled && "bg-green-50",
                        dateObj && "cursor-pointer hover:shadow-md",
                      )}
                      onClick={() => {
                        if (dateObj) openDayDialog(dateObj);
                      }}
                    >
                      <CardContent className="flex h-full w-full items-center justify-center p-0">
                        {dateObj && (
                          <span
                            className={cn(
                              "text-xs sm:text-sm",
                              isFilled ? "text-green-700" : "text-gray-700",
                            )}
                          >
                            {dateObj.getDate()}
                            {isFilled && (
                              <span className="ml-1 hidden sm:inline">✓</span>
                            )}
                          </span>
                        )}
                      </CardContent>
                    </Card>
                  );
                }),
              )}
            </div>
          </TabsContent>

          {isZtcSite && ztcWorkspace.data && ztcWorkspace.error ? (
            <p role="status" className="mb-3 text-sm text-muted-foreground">
              {language === "lv" ? "Neizdevās atjaunot ražošanas žurnālu. Redzami saglabātie dati; mēģiniet ‘Atjaunot ierakstus’." : "Could not refresh the production diary. Cached data is shown; try Refresh records."}
            </p>
          ) : null}
          {revalidationFailed ? <p role="status" className="mb-3 text-sm text-muted-foreground">{language === "lv" ? "Neizdevās pārbaudīt jaunākos ierakstus. Redzami iepriekš ielādētie dati; mēģiniet ‘Atjaunot ierakstus’." : "Could not check for new records. Previously loaded data is shown; try Refresh records."}</p> : null}
          {/* LIST VIEW */}
          <TabsContent value="list" className="mt-0">
            {sbStommeReview && !sbToolbar && (
              <div
                role="group"
                aria-label={language === "lv" ? "Žurnāla darbības" : "Diary actions"}
                className="mb-3 flex flex-wrap items-center justify-end gap-2"
              >
                {refreshRecordsButton}
                {createDiaryEntry}
              </div>
            )}
            {/* {t.filters} */}
            {(!compactToolbar || filtersOpen || selectedRecordIds.size > 0) && (
            <DiaryFilterCard sticky={fimaDiary && !Toolbar} className={compactToolbar ? "mb-3 gap-0 bg-muted/20 py-0 shadow-none" : cn("mb-4", sbStommeReview ? "rounded-lg border-border bg-card py-0 shadow-none" : "border-muted bg-muted/30")}>
              <CardContent className="px-3 py-3 sm:px-4">
                <div role={sbStommeReview ? "region" : undefined} aria-label={sbStommeReview ? (language === "lv" ? "Žurnāla filtri" : "Diary filters") : undefined} className={compactToolbar ? "flex flex-wrap items-center gap-2" : cn("flex flex-col gap-3", !sbStommeReview && "md:flex-row md:items-center md:gap-4")}>
                  {(!compactToolbar || filtersOpen) && (<>
                  {!sbToolbar && <div className={cn("inline-flex items-center gap-2 text-sm font-medium text-muted-foreground", sbStommeReview && "flex-wrap text-foreground")}>
                    <Filter className="h-4 w-4" />
                    {t.filters}
                    {sbStommeReview && activeDailyFilters.length > 0 && <Badge variant="secondary">{activeDailyFilters.length}</Badge>}
                    {sbStommeReview && (
                      <div className="ml-auto flex flex-wrap items-center justify-end gap-2">
                        {hasLoadedRowsOnce && !loading && <span className="text-xs font-normal text-muted-foreground">{serverListTotalCount} {language === "lv" ? (serverListTotalCount === 1 ? "ieraksts" : "ieraksti") : (serverListTotalCount === 1 ? "record" : "records")}</span>}
                        <Button type="button" variant="ghost" size="sm" onClick={clearFilters}>{t.clearFilters}</Button>
                      </div>
                    )}
                  </div>}

                  <div className={cn("flex flex-1 flex-wrap gap-2", sbStommeReview && "items-end", sbToolbar && "min-w-0 basis-full")}>
                    {/* Date from */}
                    <div className={cn(dailyFilterField, sbStommeReview && "max-[374px]:basis-full sm:w-44")}>
                      <Popover>
                        <PopoverTrigger asChild>
                          <Button
                            variant="outline"
                            size="sm"
                            aria-label={sbStommeReview ? `${t.fromDate}${dateFrom ? ` ${dateFrom.toLocaleDateString(dateLocale)}` : ""}` : undefined}
                            className={cn(
                              "w-full justify-start text-left font-normal sm:w-auto",
                              !dateFrom && "text-muted-foreground",
                              sbStommeReview && "h-9 w-full min-w-0 sm:w-full",
                            )}
                          >
                            <CalendarIcon className="mr-2 h-4 w-4" />
                            {dateFrom
                              ? dateFrom.toLocaleDateString(dateLocale, {
                                  year: "numeric",
                                  month: "short",
                                  day: "numeric",
                                })
                              : t.fromDate}
                          </Button>
                        </PopoverTrigger>
                        <PopoverContent className="w-auto p-0" align="start">
                          <Calendar
                            mode="single"
                            selected={dateFrom || undefined}
                            onSelect={(d) => setDateFrom(d ?? null)}
                            initialFocus
                            {...ztcDatePickerProps}
                          />
                        </PopoverContent>
                      </Popover>
                    </div>

                    {/* Date to */}
                    <div className={cn(dailyFilterField, sbStommeReview && "max-[374px]:basis-full sm:w-44")}>
                      <Popover>
                        <PopoverTrigger asChild>
                          <Button
                            variant="outline"
                            size="sm"
                            aria-label={sbStommeReview ? `${t.toDate}${dateTo ? ` ${dateTo.toLocaleDateString(dateLocale)}` : ""}` : undefined}
                            className={cn(
                              "w-full justify-start text-left font-normal sm:w-auto",
                              !dateTo && "text-muted-foreground",
                              sbStommeReview && "h-9 w-full min-w-0 sm:w-full",
                            )}
                          >
                            <CalendarIcon className="mr-2 h-4 w-4" />
                            {dateTo
                              ? dateTo.toLocaleDateString(dateLocale, {
                                  year: "numeric",
                                  month: "short",
                                  day: "numeric",
                                })
                              : t.toDate}
                          </Button>
                        </PopoverTrigger>
                        <PopoverContent className="w-auto p-0" align="start">
                          <Calendar
                            mode="single"
                            selected={dateTo || undefined}
                            onSelect={(d) => setDateTo(d ?? null)}
                            initialFocus
                            {...ztcDatePickerProps}
                          />
                        </PopoverContent>
                      </Popover>
                    </div>

                    {isZtcSite ? (
                      <>
                        <SearchableFilterSelect
                          value={floorFilter}
                          onValueChange={(value) => {
                            setFloorFilter(value);
                            setElementFilter("__ALL__");
                            setWorkFilter("__ALL__");
                          }}
                          options={floorOptions.map((value) => ({
                            value,
                            label: value,
                          }))}
                          allLabel="Visi projekti"
                          placeholder="Projekts"
                          searchPlaceholder="Meklēt projektu..."
                          className="sm:w-[190px]"
                        />

                        <SearchableFilterSelect
                          value={elementFilter}
                          onValueChange={setElementFilter}
                          options={elementOptions.map((value) => ({
                            value,
                            label: value,
                          }))}
                          allLabel="Visi elementi"
                          placeholder="Elements"
                          searchPlaceholder="Meklēt elementu..."
                          className="sm:w-[170px]"
                        />

                        <SearchableFilterSelect
                          value={workerFilter}
                          onValueChange={handleZtcWorkerFilterChange}
                          options={workerOptions.map((value) => ({
                            value,
                            label: value,
                          }))}
                          allLabel="Visi darbinieki"
                          placeholder="Darbinieks"
                          searchPlaceholder="Meklēt darbinieku..."
                          className="sm:w-[170px]"
                        />

                        <SearchableFilterSelect
                          value={workFilter}
                          onValueChange={setWorkFilter}
                          options={worksOptions.map((value) => ({
                            value,
                            label: value,
                          }))}
                          allLabel="Visi darbi"
                          placeholder="Darbi"
                          searchPlaceholder="Meklēt darbu..."
                          className="sm:w-[190px]"
                        />
                      </>
                    ) : multiSelectStandardFilters ? (
                      <>
                        <SearchableFilterSelect
                          multiple
                          value={workFilters}
                          onValueChange={(values) => { setWorkFilters(values); setListPage(1); }}
                          options={worksOptions.map((value) => ({ value, label: value }))}
                          allLabel={t.allWorks}
                          placeholder={t.filterByWorks}
                          searchPlaceholder={language === "lv" ? "Meklēt darbu…" : "Search work…"}
                          emptyLabel={language === "lv" ? "Nav atrasts" : "No matches"}
                          className="sm:w-[220px]"
                        />
                        <SearchableFilterSelect
                          multiple
                          value={floorFilters}
                          onValueChange={(values) => { setFloorFilters(values); setListPage(1); }}
                          options={floorOptions.map((value) => ({ value, label: value }))}
                          allLabel={t.allFloorsLocations}
                          placeholder={t.filterByFloorLocation}
                          searchPlaceholder={language === "lv" ? "Meklēt lokāciju…" : "Search location…"}
                          emptyLabel={language === "lv" ? "Nav atrasts" : "No matches"}
                          className="sm:w-[200px]"
                        />
                      </>
                    ) : (
                      <>
                        {/* Works filter */}
                        {sbStommeReview ? (
                          <div className={cn(dailyFilterField, "sm:w-[240px]")}>
                            <SearchableFilterSelect
                              multiple
                              value={workFilters}
                              onValueChange={(values) => { setWorkFilters(values); setListPage(1); }}
                              options={[
                                ...SB_STOMME_REPORT_WORK_TYPES.map((value) => ({ value, label: value })),
                                ...groupedWorksOptions.customWorks.map((value) => ({ value, label: value, group: t.customWorksGroup })),
                                ...groupedWorksOptions.defaultWorks.map((value) => ({ value, label: value, group: t.defaultWorksGroup })),
                              ]}
                              allLabel={t.allWorks}
                              placeholder={dailyWorkLabel}
                              ariaLabel={t.filterByWorks}
                              searchPlaceholder={language === "lv" ? "Meklēt darbu…" : "Search work…"}
                              emptyLabel={language === "lv" ? "Nav atrasts" : "No matches"}
                              highlightSelection
                            />
                          </div>
                        ) : <Select
                          value={workFilter}
                          onValueChange={(val) => setWorkFilter(val)}
                        >
                          <SelectTrigger className="h-9 w-full text-sm sm:w-[220px]">
                            <SelectValue placeholder={t.filterByWorks} />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="__ALL__">
                              {t.allWorks}
                            </SelectItem>
                            {groupedWorksOptions.customWorks.length ? (
                              <SelectGroup>
                                <SelectLabel>{t.customWorksGroup}</SelectLabel>
                                {groupedWorksOptions.customWorks.map((w) => (
                                  <SelectItem key={w} value={w}>
                                    {w}
                                  </SelectItem>
                                ))}
                              </SelectGroup>
                            ) : null}
                            {groupedWorksOptions.defaultWorks.length ? (
                              <SelectGroup>
                                <SelectLabel>{t.defaultWorksGroup}</SelectLabel>
                                {groupedWorksOptions.defaultWorks.map((w) => (
                                  <SelectItem key={w} value={w}>
                                    {w}
                                  </SelectItem>
                                ))}
                              </SelectGroup>
                            ) : null}
                          </SelectContent>
                        </Select>}

                        {includesDeviations ? (
                          <Select value={deviationStatus} onValueChange={(value: "all" | "open" | "resolved") => setDeviationStatus(value)}>
                            <SelectTrigger aria-label="Neatbilstību statuss" className="h-9 w-full text-sm sm:w-40">
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              <SelectItem value="all">Visas</SelectItem>
                              <SelectItem value="open">Atvērtas</SelectItem>
                              <SelectItem value="resolved">Atrisinātas</SelectItem>
                            </SelectContent>
                          </Select>
                        ) : null}
                        {includesInspections ? (
                          <>
                            <Select value={inspectionStatus} onValueChange={(value: "all" | "pending" | "approved") => setInspectionStatus(value)}>
                              <SelectTrigger aria-label="Pārbaudes statuss" className="h-9 w-full text-sm sm:w-48">
                                <SelectValue />
                              </SelectTrigger>
                              <SelectContent>
                                {inspectionFilters.map(({ key, label }) => <SelectItem key={key} value={key}>{label}</SelectItem>)}
                              </SelectContent>
                            </Select>
                            <label htmlFor={inspectionWeekInputId} className="flex items-center gap-2 text-sm">
                              Pārskata nedēļa
                              <Input id={inspectionWeekInputId} type="date" className="h-9 w-36" value={inspectionExportWeek} onChange={(event) => {
                                if (!event.target.value) return;
                                setInspectionExportWeek(inspectionWeek(event.target.value).start.toISOString().slice(0, 10));
                              }} />
                            </label>
                            <Button type="button" size="sm" variant="outline" onClick={() => {
                              const { from, to } = diaryInspectionWeek(inspectionExportWeek);
                              setDateFrom(from);
                              setDateTo(to);
                            }}>Rādīt nedēļu</Button>
                            {sbStommeRole && siteId && (
                              <Button asChild size="sm" variant="outline">
                                <a href={`/api/sites/${siteId}/inspections/export?week=${inspectionExportWeek}`} download>
                                  Apstiprinātās XLSX
                                </a>
                              </Button>
                            )}
                          </>
                        ) : null}

                        {/* Floor filter (Location) */}
                        {sbStommeReview ? (
                          <div className={cn(dailyFilterField, "sm:w-[190px]")}>
                            <SearchableFilterSelect
                              multiple
                              value={floorFilters}
                              onValueChange={(values) => { setFloorFilters(values); setListPage(1); }}
                              options={floorOptions.map((value) => ({ value, label: value }))}
                              allLabel={language === "lv" ? "Visas darba lokācijas" : "All work locations"}
                              placeholder={dailyLocationLabel}
                              ariaLabel={dailyLocationLabel}
                              searchPlaceholder={language === "lv" ? "Meklēt lokāciju…" : "Search location…"}
                              emptyLabel={language === "lv" ? "Nav atrasts" : "No matches"}
                              highlightSelection
                            />
                          </div>
                        ) : <Select
                          value={floorFilter}
                          onValueChange={(val) => setFloorFilter(val)}
                        >
                          <SelectTrigger className="h-9 w-full text-sm sm:w-[200px]">
                            <SelectValue
                              placeholder={t.filterByFloorLocation}
                            />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="__ALL__">
                              {t.allFloorsLocations}
                            </SelectItem>
                            {floorOptions.map((f) => (
                              <SelectItem key={f} value={f}>
                                {f}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>}
                        {sbStommeReview && <div className={cn(dailyFilterField, "sm:w-[200px]")}>
                          <SearchableFilterSelect
                            multiple
                            value={sbStommeWorkerKeys}
                            onValueChange={(values) => {
                              const labels = new Map(sbStommeWorkerOptions.map(({ value, label }) => [value, label]));
                              setSbStommeWorkerFilters(values.map((key) => ({ key, label: labels.get(key) ?? key })));
                              setListPage(1);
                            }}
                            options={sbStommeWorkerOptions}
                            allLabel={language === "lv" ? "Visi darbinieki" : "All workers"}
                            placeholder={dailyWorkerLabel}
                            ariaLabel={dailyWorkerLabel}
                            searchPlaceholder={language === "lv" ? "Meklēt darbinieku…" : "Search workers…"}
                            emptyLabel={language === "lv" ? "Nav atrasts" : "No matches"}
                            highlightSelection
                          />
                        </div>}
                      </>
                    )}

                    {!compactToolbar && (
                    <div className={sbStommeReview ? "w-64 min-w-0 max-w-full flex-none" : "contents"}>
                      <div className={cn("relative w-full", !sbStommeReview && "sm:w-[240px]")}>
                        <Search className="pointer-events-none absolute left-2 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                        <Input
                          ref={keywordInputRef}
                          defaultValue={keywordFilter}
                          onChange={handleKeywordInputChange}
                          placeholder={fimaDiary ? "Meklēt: FIMA, BIS, akta Nr., teksts..." : t.keywordSearchPlaceholder}
                          aria-label={sbStommeReview ? dailyKeywordLabel : undefined}
                          className="h-9 pl-8"
                        />
                      </div>
                    </div>
                    )}
                    {fimaDiary ? <FimaDiaryFilters value={fimaFilters} onChange={setFimaFilters} /> : null}
                  </div>

                  {sbStommeReview && !sbToolbar && <DiaryActiveFilters items={activeDailyFilters} label={language === "lv" ? "Aktīvie filtri" : "Active filters"} removeLabel={language === "lv" ? "Noņemt filtru" : "Remove filter"} />}
                  </>)}
                  <div className="flex flex-wrap items-center gap-2">
                    {keywordMatchedDayGroups.length > 0 ? (
                      <div className="inline-flex items-center gap-2 rounded-md border px-2 py-1 text-xs sm:text-sm">
                        <Checkbox
                          checked={allVisibleSelected}
                          onCheckedChange={(checked) =>
                            handleToggleSelectAllVisible(checked === true)
                          }
                          aria-label={Toolbar ? "Atlasīt visus redzamos ierakstus" : "Select all visible records"}
                        />
                        {Toolbar && !selectedRecordIds.size ? (
                          <span className="text-muted-foreground">Atlasīt visus lapā</span>
                        ) : (
                          <span className="text-muted-foreground">{selectedVisibleCount}/{visibleRecordIds.length}</span>
                        )}
                      </div>
                    ) : null}
                    {(!compactToolbar || filtersOpen) && (<>
                    {bisEnabled ? (
                      <button
                        type="button"
                        role="switch"
                        aria-checked={showBisUi}
                        onClick={() => setShowBisUi((prev) => !prev)}
                        className="inline-flex items-center gap-2 rounded-full border px-2 py-1 text-xs sm:text-sm"
                      >
                        <span className="text-muted-foreground">BIS</span>
                        <span
                          className={cn(
                            "relative inline-flex h-5 w-9 rounded-full transition-colors",
                            showBisUi ? "bg-blue-200" : "bg-slate-300",
                          )}
                        >
                          <span
                            className={cn(
                              "absolute top-0.5 h-4 w-4 rounded-full bg-white shadow transition-transform",
                              showBisUi ? "translate-x-4" : "translate-x-0.5",
                            )}
                          />
                        </span>
                      </button>
                    ) : null}
                    {!sbStommeReview && <Button
                      variant="ghost"
                      size="sm"
                      className="text-xs sm:text-sm"
                      onClick={clearFilters}
                    >
                      {t.clearFilters}
                    </Button>}
                    </>)}
                    {loading && (
                      <div className="inline-flex items-center gap-1 text-xs text-muted-foreground">
                        <Loader2 className="h-3 w-3 animate-spin" />
                        {t.loading}
                      </div>
                    )}
                  </div>
                  {selectedRecordIds.size > 0 ? (
                    <div className={Toolbar ? "flex flex-1 flex-wrap items-center justify-between gap-2" : "mt-3 flex flex-col gap-2 border-t pt-3 lg:flex-row lg:items-center lg:justify-between"}>
                      {bisActCreation && constructionBisTools && bisUiEnabled && !isZtcSite && !fimaDiary && siteId ? (
                        <CreateBisAct
                          siteId={siteId}
                          recordIds={[...selectedRecordIds]}
                          allApproved={[...selectedRecordIds].every((id) => {
                            const row = rows.find((item) => item.id === id);
                            return Boolean(row?.BISId) && isApprovedStatus(
                              bisApprovalStatusByRowId[id] ?? row?.bisStatus,
                            );
                          })}
                          onCreated={() => {
                            void refreshRowsWithBisSync({ invalidateCache: isZtcSite });
                          }}
                        />
                      ) : null}
                      {fimaDiary ? <Button size="sm" variant="outline" onClick={() => setSelectedRecordIds(new Set())}>Notīrīt atlasi ({selectedRecordIds.size})</Button> : null}
                      {!isZtcSite ? (
                        <div className="flex justify-start">
                          <Button
                            size="sm"
                            variant="secondary"
                            className="w-full sm:w-auto"
                            disabled={projectCopyLoading}
                            onClick={() => setProjectCopyDialogOpen(true)}
                          >
                            {projectCopyLoading ? (
                              <>
                                <Loader2 className="mr-1 h-3.5 w-3.5 animate-spin" />
                                {t.copyingToProject}
                              </>
                            ) : (
                              <>
                                <Copy className="mr-1 h-3.5 w-3.5" />
                                {t.copyToProject} ({selectedRecordIds.size})
                              </>
                            )}
                          </Button>
                        </div>
                      ) : (
                        <div />
                      )}
                      <div className="flex justify-end">
                        <Button
                          size="sm"
                          variant="destructive"
                          className="w-full sm:w-auto"
                          disabled={bulkDeleteLoading}
                          onClick={handleBulkDeleteRecords}
                        >
                          {bulkDeleteLoading ? (
                            <>
                              <Loader2 className="mr-1 h-3.5 w-3.5 animate-spin" />
                              {t.deletingSelected}
                            </>
                          ) : (
                            <>
                              <Trash2 className="mr-1 h-3.5 w-3.5" />
                              {t.deleteSelected} ({selectedRecordIds.size})
                            </>
                          )}
                        </Button>
                      </div>
                    </div>
                  ) : null}
                </div>
              </CardContent>
            </DiaryFilterCard>
            )}

            {/* Error / empty */}
            {error && (
              <Card className="mb-4 border-destructive/40 bg-destructive/5">
                <CardContent className="py-3 text-sm text-destructive">
                  {error}
                </CardContent>
              </Card>
            )}

            {compactToolbar ? (
              <div className="mb-2 flex flex-wrap items-center justify-between gap-2 [&>button]:mb-0 [&>button]:border-0 [&>button]:shadow-none [&>nav]:flex-1 [&>nav]:border-0 [&>nav]:px-0 [&>nav]:py-0 [&>nav]:text-xs [&>nav]:text-muted-foreground [&>nav_button]:border-0 [&>nav_button]:shadow-none [&>div]:w-full">
                {defaultConstructionSummary.panel}
                {!showInitialListSkeleton && renderListPagination()}
              </div>
            ) : defaultConstructionSummary.panel}

            {ztcSelectedScopeSummary ? (
              <div className="mb-4 rounded-md border bg-background px-3 py-3 shadow-sm sm:px-4">
                <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
                  <div className="space-y-1">
                    <div className="text-sm font-semibold text-foreground">
                      Kopa atlasitajam
                    </div>
                    <div className="flex flex-wrap gap-2 text-xs text-muted-foreground">
                      {ztcSelectedScopeSummary.project ? (
                        <span className="rounded-md bg-muted px-2 py-1">
                          Projekts: {ztcSelectedScopeSummary.project}
                        </span>
                      ) : null}
                      {ztcSelectedScopeSummary.element ? (
                        <span className="rounded-md bg-muted px-2 py-1">
                          Elements: {ztcSelectedScopeSummary.element}
                        </span>
                      ) : null}
                      {ztcSelectedScopeSummary.worker ? (
                        <span className="rounded-md bg-muted px-2 py-1">
                          Darbinieks: {ztcSelectedScopeSummary.worker}
                        </span>
                      ) : null}
                      <span className="rounded-md bg-muted px-2 py-1">
                        {ztcSelectedScopeSummary.worker
                          ? ztcSelectedScopeSummary.filtered
                            ? "Pēc filtriem"
                            : "Visi ieraksti"
                          : "Viss periods"}
                      </span>
                    </div>
                  </div>
                  <div
                    className={cn(
                      "grid gap-2 text-sm",
                      ztcSelectedScopeSummary.worker &&
                        ztcSelectedScopeSummary.elementM2 != null &&
                        ztcSelectedScopeSummary.laborNormTotal?.actual !=
                          null &&
                        ztcSelectedScopeSummary.productivity
                        ? "grid-cols-1 sm:grid-cols-7 sm:min-w-[1120px]"
                        : ztcSelectedScopeSummary.worker &&
                            ztcSelectedScopeSummary.laborNormTotal?.actual !=
                              null &&
                            ztcSelectedScopeSummary.productivity
                          ? "grid-cols-1 sm:grid-cols-5 sm:min-w-[860px]"
                          : ztcSelectedScopeSummary.worker &&
                              ztcSelectedScopeSummary.productivity
                            ? "grid-cols-1 sm:grid-cols-4 sm:min-w-[700px]"
                            : ztcSelectedScopeSummary.elementM2 != null &&
                                ztcSelectedScopeSummary.laborNormTotal
                                  ?.actual != null &&
                                ztcSelectedScopeSummary.costPerM2 != null &&
                                !ztcSelectedScopeSummary.worker
                              ? "grid-cols-1 sm:grid-cols-6 sm:min-w-[980px]"
                              : ztcSelectedScopeSummary.elementM2 != null &&
                                  ztcSelectedScopeSummary.laborNormTotal
                                    ?.actual != null &&
                                  !ztcSelectedScopeSummary.worker
                                ? "grid-cols-1 sm:grid-cols-5 sm:min-w-[820px]"
                                : ztcSelectedScopeSummary.elementM2 != null &&
                                    ztcSelectedScopeSummary.laborNormTotal
                                      ?.actual != null
                                  ? "grid-cols-1 sm:grid-cols-4 sm:min-w-[620px]"
                                  : ztcSelectedScopeSummary.elementM2 != null &&
                                      ztcSelectedScopeSummary.costPerM2 !=
                                        null &&
                                      !ztcSelectedScopeSummary.worker
                                    ? "grid-cols-1 sm:grid-cols-5 sm:min-w-[820px]"
                                    : ztcSelectedScopeSummary.elementM2 !=
                                          null ||
                                        ztcSelectedScopeSummary.laborNormTotal
                                          ?.actual != null
                                      ? "grid-cols-1 sm:grid-cols-3 sm:min-w-[460px]"
                                      : "grid-cols-1 sm:grid-cols-2 sm:min-w-[320px]",
                    )}
                  >
                    {ztcSelectedScopeSummary.elementM2 != null ? (
                      <div className="rounded-md border bg-muted/30 px-3 py-2">
                        <div className="text-xs text-muted-foreground">
                          Elementa laukums
                        </div>
                        <div className="text-lg font-semibold tabular-nums">
                          {ztcSelectedScopeSummary.elementM2.toLocaleString(
                            dateLocale,
                            {
                              minimumFractionDigits: 2,
                              maximumFractionDigits: 2,
                            },
                          )}{" "}
                          m²
                        </div>
                      </div>
                    ) : null}
                    <div
                      className={cn(
                        "rounded-md border bg-muted/30 px-3 py-2",
                        ztcSelectedScopeSummary.laborNormTotal
                          ?.hoursDifference != null &&
                          ztcSelectedScopeSummary.laborNormTotal
                            .hoursDifference > 0
                          ? "border-red-200 bg-red-50"
                          : ztcSelectedScopeSummary.laborNormTotal
                                ?.hoursDifference != null &&
                              ztcSelectedScopeSummary.laborNormTotal
                                .hoursDifference <= 0
                            ? "border-emerald-200 bg-emerald-50"
                            : "",
                      )}
                    >
                      <div className="text-xs text-muted-foreground">
                        Tehniskās stundas
                      </div>
                      <div className="text-lg font-semibold tabular-nums">
                        {(
                          ztcSelectedScopeSummary.technicalHours ??
                          ztcSelectedScopeSummary.laborNormTotal?.hours ??
                          ztcSelectedScopeSummary.hours
                        ).toLocaleString(dateLocale, {
                          minimumFractionDigits: 2,
                          maximumFractionDigits: 2,
                        })}{" "}
                        st
                      </div>
                      {ztcSelectedScopeSummary.laborNormTotal?.plannedHours !=
                      null ? (
                        <div className="text-xs text-muted-foreground">
                          Plāns{" "}
                          {ztcSelectedScopeSummary.laborNormTotal.plannedHours.toLocaleString(
                            dateLocale,
                            {
                              minimumFractionDigits: 2,
                              maximumFractionDigits: 2,
                            },
                          )}{" "}
                          st
                        </div>
                      ) : null}
                    </div>
                    {ztcSelectedScopeSummary.laborNormTotal?.actual != null ? (
                      <div
                        className={cn(
                          "rounded-md border bg-muted/30 px-3 py-2",
                          ztcSelectedScopeSummary.laborNormTotal?.difference !=
                            null &&
                            ztcSelectedScopeSummary.laborNormTotal.difference >
                              0
                            ? "border-red-200 bg-red-50"
                            : ztcSelectedScopeSummary.laborNormTotal
                                  ?.difference != null &&
                                ztcSelectedScopeSummary.laborNormTotal
                                  .difference <= 0
                              ? "border-emerald-200 bg-emerald-50"
                              : "",
                        )}
                      >
                        <div className="text-xs text-muted-foreground">
                          Faktiskā izstrāde uz m²
                        </div>
                        <div className="text-lg font-semibold tabular-nums">
                          {formatZtcLaborNorm(
                            ztcSelectedScopeSummary.laborNormTotal.actual,
                            dateLocale,
                          )}{" "}
                          st/m²
                        </div>
                        <div className="text-xs text-muted-foreground">
                          {ztcSelectedScopeSummary.laborNormTotal?.planned !=
                          null
                            ? `Plāns ${formatZtcLaborNorm(ztcSelectedScopeSummary.laborNormTotal.planned, dateLocale)} st/m²`
                            : "st/m²"}
                        </div>
                      </div>
                    ) : null}
                    {ztcSelectedScopeSummary.worker &&
                    ztcSelectedScopeSummary.productivity ? (
                      <div className="rounded-md border bg-muted/30 px-3 py-2">
                        <div className="text-xs text-muted-foreground">
                          Produktīvais / kopējais laiks
                        </div>
                        <div className="text-lg font-semibold tabular-nums">
                          {ztcSelectedScopeSummary.productivity.productiveHours.toLocaleString(
                            dateLocale,
                            {
                              minimumFractionDigits: 2,
                              maximumFractionDigits: 2,
                            },
                          )}{" "}
                          /{" "}
                          {ztcSelectedScopeSummary.productivity.totalWorkedHours.toLocaleString(
                            dateLocale,
                            {
                              minimumFractionDigits: 2,
                              maximumFractionDigits: 2,
                            },
                          )}{" "}
                          st
                        </div>
                        <div className="text-xs text-muted-foreground">
                          Neuzskaitīts{" "}
                          {ztcSelectedScopeSummary.productivity.unaccountedHours.toLocaleString(
                            dateLocale,
                            {
                              minimumFractionDigits: 2,
                              maximumFractionDigits: 2,
                            },
                          )}{" "}
                          st · Pauze{" "}
                          {ztcSelectedScopeSummary.productivity.pausedHours.toLocaleString(
                            dateLocale,
                            {
                              minimumFractionDigits: 2,
                              maximumFractionDigits: 2,
                            },
                          )}{" "}
                          st
                        </div>
                      </div>
                    ) : null}
                    {!ztcSelectedScopeSummary.worker ? (
                      <div className="rounded-md border bg-muted/30 px-3 py-2">
                        <div className="text-xs text-muted-foreground">
                          Kopējās stundas
                        </div>
                        <div className="text-lg font-semibold tabular-nums">
                          {ztcSelectedScopeSummary.hours.toLocaleString(
                            dateLocale,
                            {
                              minimumFractionDigits: 2,
                              maximumFractionDigits: 2,
                            },
                          )}{" "}
                          st
                        </div>
                      </div>
                    ) : null}
                    {ztcSelectedScopeSummary.worker ? (
                      <div className="rounded-md border bg-muted/30 px-3 py-2">
                        <div className="text-xs text-muted-foreground">
                          Kopējās nostrādātās stundas
                        </div>
                        <div className="text-lg font-semibold tabular-nums">
                          {(
                            ztcSelectedScopeSummary.productivity
                              ?.totalWorkedHours ??
                            ztcSelectedScopeSummary.hours
                          ).toLocaleString(dateLocale, {
                            minimumFractionDigits: 2,
                            maximumFractionDigits: 2,
                          })}{" "}
                          st
                        </div>
                      </div>
                    ) : null}
                    <div className="rounded-md border bg-muted/30 px-3 py-2">
                      <div className="text-xs text-muted-foreground">
                        {ztcSelectedScopeSummary.worker
                          ? "Kopējās izmaksas"
                          : "Kopējās elementa izmaksas"}
                      </div>
                      <div className="text-lg font-semibold tabular-nums">
                        {formatZtcMoney(ztcSelectedScopeSummary.money)} €
                      </div>
                    </div>
                    {!ztcSelectedScopeSummary.worker &&
                    ztcSelectedScopeSummary.costPerM2 != null ? (
                      <div className="rounded-md border bg-muted/30 px-3 py-2">
                        <div className="text-xs text-muted-foreground">
                          Izmaksas uz m²
                        </div>
                        <div className="text-lg font-semibold tabular-nums">
                          {formatZtcMoney(ztcSelectedScopeSummary.costPerM2)}{" "}
                          €/m²
                        </div>
                      </div>
                    ) : null}
                  </div>
                </div>
                {ztcSelectedScopeSummary.laborNormRows.length ? (
                  <div className="mt-3 overflow-x-auto rounded-md border">
                    <div className="min-w-[850px]">
                      <div className="grid grid-cols-[minmax(0,1fr)_95px_90px_90px_100px_110px_90px] bg-muted/40 px-3 py-2 text-xs font-medium uppercase text-muted-foreground">
                        <div>Darbs</div>
                        <div className="text-right">Daudzums</div>
                        <div className="text-right">Plāna st.</div>
                        <div className="text-right">Fakt. st.</div>
                        <div className="text-right">Plāns</div>
                        <div className="text-right">Fakts</div>
                        <div className="text-right">Starpība</div>
                      </div>
                      {ztcSelectedScopeSummary.laborNormRows.map((row) => (
                        <div
                          key={row.task}
                          className="grid grid-cols-[minmax(0,1fr)_95px_90px_90px_100px_110px_90px] border-t px-3 py-2 text-sm"
                        >
                          <div className="truncate pr-2">{row.task}</div>
                          <div className="text-right tabular-nums">
                            {row.amount.toLocaleString(dateLocale, {
                              minimumFractionDigits: 0,
                              maximumFractionDigits: 2,
                            })}{" "}
                            m²
                          </div>
                          <div className="text-right tabular-nums">
                            {row.plannedHours != null
                              ? row.plannedHours.toLocaleString(dateLocale, {
                                  minimumFractionDigits: 2,
                                  maximumFractionDigits: 2,
                                })
                              : "—"}
                          </div>
                          <div
                            className={cn(
                              "text-right tabular-nums",
                              row.hoursDifference != null &&
                                row.hoursDifference > 0
                                ? "text-red-600"
                                : row.hoursDifference != null &&
                                    row.hoursDifference <= 0
                                  ? "text-emerald-700"
                                  : "",
                            )}
                          >
                            {row.hours.toLocaleString(dateLocale, {
                              minimumFractionDigits: 2,
                              maximumFractionDigits: 2,
                            })}
                          </div>
                          <div className="text-right tabular-nums">
                            {formatZtcLaborNorm(row.planned, dateLocale)}
                          </div>
                          <div className="text-right tabular-nums">
                            {formatZtcLaborNorm(row.actual, dateLocale)}
                          </div>
                          <div
                            className={cn(
                              "text-right tabular-nums",
                              row.difference != null && row.difference > 0
                                ? "text-red-600"
                                : row.difference != null && row.difference < 0
                                  ? "text-emerald-700"
                                  : "",
                            )}
                          >
                            {formatZtcLaborNorm(row.difference, dateLocale)}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                ) : null}
                {ztcSelectedScopeSummary.relatedAdditionalRows.length ? (
                  <div className="mt-3 overflow-x-auto rounded-md border">
                    <div className="min-w-[720px]">
                      <div className="grid grid-cols-[120px_minmax(0,1fr)_95px_80px_90px] bg-muted/40 px-3 py-2 text-xs font-medium uppercase text-muted-foreground">
                        <div>Tips</div>
                        <div>Darbs</div>
                        <div className="text-right">Daudz.</div>
                        <div className="text-right">Stundas</div>
                        <div className="text-right">Summa</div>
                      </div>
                      {ztcSelectedScopeSummary.relatedAdditionalRows.map(
                        (row) => (
                          <div
                            key={`${row.type}-${row.task}-${row.unit}`}
                            className="grid grid-cols-[120px_minmax(0,1fr)_95px_80px_90px] border-t px-3 py-2 text-sm"
                          >
                            <div className="truncate pr-2 font-medium">
                              {row.type}
                            </div>
                            <div className="truncate pr-2">{row.task}</div>
                            <div className="text-right tabular-nums">
                              {row.amount.toLocaleString(dateLocale, {
                                minimumFractionDigits: 0,
                                maximumFractionDigits: 2,
                              })}{" "}
                              {row.unit}
                            </div>
                            <div className="text-right tabular-nums">
                              {row.hours.toLocaleString(dateLocale, {
                                minimumFractionDigits: 2,
                                maximumFractionDigits: 2,
                              })}
                            </div>
                            <div className="text-right tabular-nums">
                              {formatZtcMoney(row.sum)}
                            </div>
                          </div>
                        ),
                      )}
                    </div>
                  </div>
                ) : null}
              </div>
            ) : null}

            {!isZtcSite && planner.showAny ? (
              <div className="mb-3 text-xs text-muted-foreground" aria-live="polite">
                {planner.diaryLoading ? "Ielādē plānu…" : planner.diaryError ? <span role="alert" className="text-destructive">{planner.diaryError}</span> : "Zaļš — plāns pārsniegts; sarkans — plāns nav sasniegts. Salīdzina dienas kopsummu vienam darbam, lokācijai un mērvienībai."}
              </div>
            ) : null}
            {clientDiary && diaryImageProgress ? (
              <div role="status" className="mb-3 text-sm text-muted-foreground">
                {diaryImageProgress.completed < diaryImageProgress.total
                  ? (language === "lv" ? `Ielādē attēlus: ${diaryImageProgress.completed}/${diaryImageProgress.total}` : `Loading images: ${diaryImageProgress.completed}/${diaryImageProgress.total}`)
                  : diaryImageProgress.failed ? (language === "lv" ? `Neizdevās ielādēt ${diaryImageProgress.failed} attēlus. Pārējie attēli ir gatavi.` : `${diaryImageProgress.failed} images could not be loaded. The remaining images are ready.`) : null}
              </div>
            ) : null}
            {showInitialListSkeleton ? (
              <SiteDiaryListSkeleton label={t.loadingRecords} />
            ) : (
              <>
                {!compactToolbar && <div className="mb-3">{renderListPagination()}</div>}

                {showUpdatingListSkeleton ? (
                  <div className="mb-3">
                    <SiteDiaryListUpdatingSkeleton label={t.updatingRecords} />
                  </div>
                ) : null}

                {!loading && keywordMatchedDayGroups.length === 0 && !error && (
                  <Card className="border-dashed">
                    <CardContent className="py-8 text-center text-sm text-muted-foreground">
                      {t.noRecords}
                    </CardContent>
                  </Card>
                )}

                {/* List of days */}
                <DayListContainer {...dayListProps}>
                  <div className={sbStommeReview ? "space-y-3" : "space-y-3 p-2 sm:p-3"}>
                    {keywordMatchedDayGroups.map((group) => {
                      const showDayPlan = !isZtcSite && planner.showDay(group.key);
                      const fullWidthDiaryTable = showDayPlan || clientDiary || fitDiaryTable || compactDiaryTable;
                      const stackDiaryMetrics = compactDiaryTable && !showDayPlan;
                      const stackManHours = stackDiaryMetrics || sbStommeReview;
                      const stackTimeUnderId = (stackDiaryMetrics || (sbStommeReview && recordIdsEnabled)) &&
                        tableHeads.includes("createdAt");
                      const stackUnitUnderQuantity = stackDiaryMetrics && tableHeads.includes("Amounts") && tableHeads.includes("Units");
                      const formatRecordTime = (createdAt: NonNullable<DiaryRow["createdAt"]>) =>
                        new Date(createdAt).toLocaleTimeString(dateLocale, {
                          hour: "2-digit",
                          minute: "2-digit",
                          hour12: false,
                        });
                      const dayTableHeads = tableHeads.filter((head) =>
                        !(fimaDiary && (head === "FimaReviewStatus" || head === "FimaConfidence")) &&
                        !(sbStommeReview && head === "Photos") &&
                        !(showDayPlan && isDefaultConstructionActualQuantityField(defaultMap, head)) &&
                        !(stackTimeUnderId && head === "createdAt") &&
                        !(stackUnitUnderQuantity && head === "Units"),
                      );
                      if (recordIdsEnabled) dayTableHeads.unshift("diaryNumber");
                      if (sbStommeReview) {
                        const commentsIndex = dayTableHeads.indexOf("Comments");
                        dayTableHeads.splice(commentsIndex < 0 ? dayTableHeads.length : commentsIndex + 1, 0, ...sbStommePlanFields);
                      }
                      const showWorkColumn = dayTableHeads.includes("Works");
                      const commentsMinWidth = showWorkColumn ? 147 : 232;
                      const sbStommeColumnWidths: Record<string, number> | undefined = sbStommeReview
                        ? {
                            ...sbStommeReviewWidths,
                            TimeInvolved: Math.max(
                              SB_STOMME_DIARY_HOURS_WIDTH,
                              Number(defaultMap.TimeInvolved?.customSettings?.displayinSiteListWidth) || 0,
                            ),
                            ...Object.fromEntries(
                              dayTableHeads
                                .filter((head) => isSbStommeDiaryQuantityField(head, defaultMap))
                                .map((head) => [
                                  head,
                                  Math.max(
                                    showDayPlan && head === "Amounts" ? 125 : 0,
                                    getCellWidthByKey(head, defaultMap),
                                  ),
                                ]),
                            ),
                          }
                        : undefined;
                      const compactWidths = compactDiaryTable ? {
                        ...Object.fromEntries(dayTableHeads.filter(head => head !== "Comments").map(head => [
                          head,
                          sbStommeColumnWidths?.[head] ??
                            (isDefaultConstructionActualQuantityField(defaultMap, head)
                              ? 80
                              : (compactDiaryFieldWidths[head] ?? getCellWidthByKey(head, defaultMap, 128))),
                        ])),
                        select: 32,
                        ...(sbStommeReview ? sbStommeReviewWidths : { action: 52 }),
                        ...(showDiarySourceColumn ? { source: sourceSidebar ? 108 : 56 } : {}),
                        ...(dayTableHeads.includes("TimeInvolved") ? {
                          cost: 84,
                          ...(!stackManHours ? { "man-hours": 88 } : {}),
                        } : {}),
                        ...(showDiaryBisColumn ? { bis: 146 } : {}),
                        ...(prodevBisReview ? { ProdevBisReview: 120 } : {}),
                        ...(showDayPlan && showWorkColumn ? { "plan-Works": 158 } : {}),
                        ...(showDayPlan && dayTableHeads.includes("Amounts") ? { "plan-Amounts": 90 } : {}),
                      } : undefined;
                      const compactMinWidth = compactWidths
                        ? Object.values(compactWidths).reduce((total, width) => total + width, 0) +
                          (dayTableHeads.includes("Comments") ? commentsMinWidth : 0)
                        : undefined;
                      const unmatchedPlans = showDayPlan ? visiblePlanRows.filter((row) => row.date === group.key && row.actualIds.length === 0) : [];
                      const totalTasks = group.rows.length;
                      const isMediaOnlyGroup = group.mediaOnly === true && unmatchedPlans.length === 0;
                      const totalHours = group.rows.reduce((sum, r) => {
                        const workers = Number(r.WorkersInvolved ?? 0);
                        const hours = Number(r.TimeInvolved ?? 0);
                        return sum + workers * hours;
                      }, 0);
                      const totalWorkers = group.rows.reduce(
                        (sum, r) => sum + Number(r.WorkersInvolved ?? 0),
                        0,
                      );
                      const ztcDayPayrollSum = group.rows.reduce(
                        (sum, r) => sum + getZtcPayrollValues(r).sum,
                        0,
                      );
                      const diaryDayCosts = group.rows
                        .map(calculateDiaryRecordCost)
                        .filter((cost): cost is number => cost != null);
                      const diaryDayCost = diaryDayCosts.length > 0
                        ? diaryDayCosts.reduce((sum, cost) => sum + cost, 0)
                        : null;

                      const dataTour =
                        !firstFilledMarked && totalTasks > 0
                          ? ((firstFilledMarked = true),
                            "first-completed-diary-record")
                          : undefined;

                      const isPdfLoading = pdfLoadingKey === group.key;
                      const hasDisplayableMedia =
                        hasSiteDiaryDisplayableMedia(group);

                      const dayPlanToggle = !isZtcSite ? (
                        <DayPlanToggle date={group.key} checked={showDayPlan} onChange={(value) => planner.setShowDay(group.key, value)} />
                      ) : null;
                      const dayTools = (
                        <>
                          {hasDisplayableMedia ? (
                            <Tooltip>
                              <TooltipTrigger asChild>
                                <Button
                                  size="icon"
                                  variant="ghost"
                                  className="rounded-full"
                                  onClick={() => openPhotos(group.date)}
                                >
                                  <Images className="h-5 w-5" />
                                  {DayActions && t.viewPhotosForDay}
                                </Button>
                              </TooltipTrigger>
                              <TooltipContent>
                                <p>{t.viewPhotosForDay}</p>
                              </TooltipContent>
                            </Tooltip>
                          ) : null}

                          {!isZtcSite ? (
                            <>
                              {!isMediaOnlyGroup ? (
                                <>
                                  <Tooltip>
                                    <TooltipTrigger asChild>
                                      <Button
                                        size="icon"
                                        variant="ghost"
                                        className="rounded-full"
                                        onClick={() =>
                                          openWeather(group.date)
                                        }
                                      >
                                        <CloudSun className="h-5 w-5" />
                                        {DayActions && t.viewWeatherForDay}
                                      </Button>
                                    </TooltipTrigger>
                                    <TooltipContent>
                                      <p>{t.viewWeatherForDay}</p>
                                    </TooltipContent>
                                  </Tooltip>

                                  <Button
                                    size="sm"
                                    variant="secondary"
                                    disabled={isPdfLoading}
                                    onClick={() =>
                                      handleDownloadPdf(
                                        group.key,
                                        group.date,
                                      )
                                    }
                                  >
                                    {isPdfLoading ? (
                                      <>
                                        <Loader2 className="mr-1 h-3 w-3 animate-spin" />
                                        {t.generating}
                                      </>
                                    ) : (
                                      t.pdfReport
                                    )}
                                  </Button>
                                  {sbStommeReview && siteId && (
                                    <Button asChild size="sm" variant="outline">
                                      <a href={clientProgressHref(siteId, { mode: "day", date: group.key })} download>
                                        {language === "lv" ? "Dienas Excel klientam" : "Client daily Excel"}
                                      </a>
                                    </Button>
                                  )}
                                </>
                              ) : null}
                            </>
                          ) : null}
                        </>
                      );
                      return (
                        <Card
                          key={group.key}
                          data-tour={dataTour}
                          className={Toolbar ? "gap-0 rounded-none border-x-0 border-t-0 py-0 shadow-none" : "border-border/80 shadow-sm transition-shadow hover:shadow-md"}
                        >
                          <CardHeader className={Toolbar ? "flex flex-wrap items-center justify-between gap-x-2 gap-y-1 px-0 py-2" : "flex flex-col gap-2 py-3 px-3 sm:flex-row sm:items-center sm:justify-between sm:px-4"}>
                            <div className={Toolbar ? "flex flex-wrap items-center gap-x-5 gap-y-1" : "space-y-1"}>
                              <CardTitle className="text-base font-semibold sm:text-lg">
                                {dayLabel(group.date)}
                              </CardTitle>
                              {!DayActions && dayPlanToggle}
                              <div className="flex flex-wrap gap-2 text-xs text-muted-foreground sm:text-sm">
                                <span>
                                  {totalTasks}{" "}
                                  {totalTasks === 1
                                    ? t.taskSingular
                                    : t.taskPlural}
                                </span>
                                {showDayPlan ? <span>{visiblePlanRows.filter((row) => row.date === group.key).length} plānoti darbi</span> : null}
                                {isMediaOnlyGroup ? (
                                  <Badge
                                    variant="secondary"
                                    className="h-5 rounded-full px-2 text-[11px]"
                                  >
                                    {t.photosOnly}
                                  </Badge>
                                ) : null}
                                {group.photoCount ? (
                                  <button
                                    type="button"
                                    className="cursor-pointer font-medium underline decoration-dotted underline-offset-2"
                                    onClick={() => openPhotos(group.date)}
                                    aria-label={t.viewPhotosForDay}
                                  >
                                    {group.photoCount} {t.photosCount}
                                  </button>
                                ) : null}
                                {isZtcSite ? (
                                  <span>
                                    Dienas summa:{" "}
                                    {formatZtcMoney(ztcDayPayrollSum)}
                                  </span>
                                ) : (
                                  <span>
                                    <span title={defaultMap.otherSettings?.beginSalaryAllocation?.costSource === "begin-report" ? "Begin darba atskaite: Cena kopā (N)." : beginHours.enabled ? "Dienas darbu summu kopsumma pēc esošā aprēķina." : undefined}>{beginHours.enabled && defaultMap.otherSettings?.beginSalaryAllocation?.costSource !== "begin-report" ? "Ieņēmumi" : t.dailyCost}</span>:{" "}
                                    {diaryDayCost == null ? "—" : costFormatter.format(diaryDayCost)}
                                  </span>
                                )}
                                {beginHours.enabled && defaultMap.otherSettings?.beginSalaryAllocation?.costSource !== "begin-report" ? <BeginHoursCost day={beginHours.days.find(day => day.date === group.key)} /> : null}
                              </div>
                            </div>

                            <div className={cn("flex items-center gap-2", DayActions && "ml-auto")}>
                              {!DayActions && dayTools}

                              <Button
                                size="sm"
                                variant={DayActions ? "ghost" : "outline"}
                                className={DayActions ? "text-emerald-700 dark:text-emerald-400" : undefined}
                                onClick={() => openDayDialog(group.date)}
                              >
                                {t.openDiary}
                              </Button>
                              {DayActions && (
                                <DayActions label={`Dienas darbības, ${dayLabel(group.date)}`}>
                                  {dayPlanToggle}
                                  {dayTools}
                                </DayActions>
                              )}
                            </div>
                          </CardHeader>

                          <CardContent className={Toolbar ? "px-0 pb-3" : "px-2 pb-3 sm:px-4"}>
                            {isMediaOnlyGroup ? (
                              <div className="rounded-md border border-dashed bg-muted/30 px-3 py-4 text-sm text-muted-foreground">
                                {t.photosOnlyEmptyRows}
                              </div>
                            ) : null}

                            {/* MOBILE: stacked record cards */}
                            <div
                              className={cn(
                                fullWidthDiaryTable ? "space-y-2 xl:hidden" : "space-y-2 lg:hidden",
                                isMediaOnlyGroup && "hidden",
                              )}
                            >
                              {group.rows.map((r, idx) => isSbStommeRegisterRow(r) ? (
                                <div
                                  key={r.id}
                                  className={cn(
                                    "space-y-1 rounded-md border p-2 text-xs",
                                    sbStommeReview && r.sbStommeDeviation
                                      ? "border-red-200 bg-red-50 dark:border-red-900/50 dark:bg-red-950/30"
                                      : "bg-muted/40",
                                  )}
                                >
                                  <span className="block tabular-nums text-muted-foreground">{registerRowNumber(r)}</span>
                                  <p className="font-semibold">{r.Works}</p>
                                  {renderSbStommeDiaryAuthor(r)}
                                  <p className="whitespace-pre-wrap break-words">{r.Comments}</p>
                                  <div className="pt-1">{renderSbStommeRowActions(r, group.date, "mobile")}</div>
                                </div>
                              ) : (
                                <div
                                  key={r.id ?? `${group.key}-${idx}`}
                                  className={cn(
                                    "rounded-md border bg-muted/40 p-2 text-[11px]",
                                    isZtcSite
                                      ? r.id
                                        ? (ztcQualityDisplayStateByRowId.get(
                                            r.id,
                                          )?.toneClass ?? "")
                                        : getZtcQualityRowToneClass(r)
                                      : showDayPlan ? planTone(planByRecordId.get(r.id ?? "")) : getDefaultConstructionQuantityToneClass(
                                          getDefaultConstructionQuantityComparison(
                                            r,
                                            defaultMap,
                                          ).status,
                                        ),
                                  )}
                                  aria-label={
                                    isZtcSite
                                      ? undefined
                                      : showDayPlan ? planStatusLabels[planByRecordId.get(r.id ?? "")?.status ?? "unplanned"] : (getDefaultConstructionQuantityStatusLabel(
                                          getDefaultConstructionQuantityComparison(
                                            r,
                                            defaultMap,
                                          ).status,
                                          language,
                                        ) ?? undefined)
                                  }
                                >
                                  {recordIdsEnabled && r.diaryNumber ? (
                                    <span className="mb-1 block select-text text-xs tabular-nums text-muted-foreground">
                                      {formatDiaryRecordId(r.diaryNumber)}
                                      {stackTimeUnderId && r.createdAt ? ` · ${formatRecordTime(r.createdAt)}` : null}
                                    </span>
                                  ) : null}
                                  {r.id && !r.externalBisRecordUrl ? (
                                    <div className="mb-2 flex items-center justify-end gap-2">
                                      {fimaDiary ? <FimaOpenRecordButton onOpen={(trigger) => openFimaRecord(r, trigger)} /> : null}
                                      <Checkbox
                                        checked={selectedRecordIds.has(r.id)}
                                        onCheckedChange={(checked) =>
                                          toggleRecordSelection(
                                            r.id as string,
                                            checked === true,
                                          )
                                        }
                                        aria-label={`Select record ${r.id}`}
                                      />
                                    </div>
                                  ) : null}
                                  <div className="flex flex-wrap items-baseline justify-between gap-1">
                                    {isZtcSite && r.Location ? (
                                      <button
                                        type="button"
                                        className="font-medium underline-offset-2 hover:text-blue-700 hover:underline"
                                        onClick={() =>
                                          ztc.openProjectDetails(r.Location)
                                        }
                                      >
                                        {r.Location}
                                      </button>
                                    ) : fimaDiary && r.Location ? (
                                      <span className="font-medium select-text">{r.Location}</span>
                                    ) : r.Location ? (
                                      <button
                                        type="button"
                                        className="font-medium underline-offset-2 hover:text-blue-700 hover:underline"
                                        onClick={() =>
                                          defaultConstructionSummary.openLocationSummary(
                                            r.Location,
                                          )
                                        }
                                      >
                                        {r.Location}
                                      </button>
                                    ) : (
                                      <span className="font-medium">
                                        {t.noLocation}
                                      </span>
                                    )}
                                    <span className="text-[10px] text-muted-foreground">
                                      {(() => {
                                        const comparison =
                                          getDefaultConstructionQuantityComparison(
                                            r,
                                            defaultMap,
                                          );
                                        if (!isZtcSite && comparison.enabled) {
                                          const planned =
                                            formatSiteDiaryCompactMetric(
                                              "Amounts",
                                              comparison.plannedAmount,
                                            );
                                          const actual =
                                            formatSiteDiaryCompactMetric(
                                              "Amounts",
                                              comparison.actualAmount,
                                            );
                                          const unit = r.Units
                                            ? ` ${r.Units}`
                                            : "";
                                          return language === "lv"
                                            ? `Plāns: ${planned}${planned === "—" ? "" : unit} · Fakts: ${actual}${actual === "—" ? "" : unit}`
                                            : `Plan: ${planned}${planned === "—" ? "" : unit} · Actual: ${actual}${actual === "—" ? "" : unit}`;
                                        }
                                        return r.Units && r.Amounts != null
                                          ? `${r.Amounts} ${r.Units}`
                                          : r.Units || r.Amounts || "";
                                      })()}
                                    </span>
                                  </div>
                                  {compactDiaryTable && showDiaryBisColumn ? (
                                    <div className="mt-2 flex flex-wrap items-start gap-3">
                                      {renderGroupedDiaryBis(r)}
                                      {prodevBisReview && siteId && r.id && !r.prodevMaterialDeliveryDraft
                                        ? renderProdevBisReview(r)
                                        : null}
                                    </div>
                                  ) : null}
                                  {fimaDiary && r.id ? <dl className="mt-3 grid grid-cols-2 gap-3 text-xs">{(["Works", "Works_Custom_1", "Location", "Date", "Works_Custom_2", "Amounts", "Units"] as FimaInlineField[]).map(field => <div key={field} className="min-w-0"><dt className="text-muted-foreground">{({ Works: "Darba apraksts", Works_Custom_1: "BIS apraksts", Location: "Balsti", Date: "Datums", Works_Custom_2: "Maiņa", Amounts: "Apjoms", Units: "Mērvienība" })[field]}</dt><dd><FimaInlineCell siteId={siteId!} recordId={r.id!} field={field} value={r[field]} onSaved={updateFimaField} /></dd></div>)}</dl> : null}
                                  {fimaDiary ? <div className="mt-2 grid grid-cols-2 gap-3 border-t pt-2">{fimaVirtualFields.map((field) => <div className={cn("min-w-0", field === "FimaActType" && "col-span-2")} key={field}><p className="text-muted-foreground">{defaultMap[field]?.DisplayName}</p><FimaDiaryCell field={field} siteId={siteId!} row={r} caseNumber={defaultMap.otherSettings?.bisCaseNumber} caseId={defaultMap.otherSettings?.bisCaseId} onOpenRecord={() => openFimaRecord(r)} onChange={updateFimaCollaboration} /></div>)}</div> : null}
                                  {showDayPlan ? <MobilePlan row={planByRecordId.get(r.id ?? "")} actualWork={r.Works} actualQuantity={getDefaultConstructionQuantityComparison(r, defaultMap).enabled ? getDefaultConstructionQuantityComparison(r, defaultMap).actualAmount : r.Amounts} unit={r.Units} quantityLabel={diaryQuantityLabel} workLabel={diaryWorkLabel} /> : null}
                                  {!isZtcSite && !showDayPlan
                                    ? (() => {
                                        const comparison =
                                          getDefaultConstructionQuantityComparison(
                                            r,
                                            defaultMap,
                                          );
                                        const label =
                                          getDefaultConstructionQuantityStatusLabel(
                                            comparison.status,
                                            language,
                                          );
                                        return label &&
                                          comparison.status !== "on-plan" ? (
                                          <div className="mt-1 text-[10px] font-semibold">
                                            {label}
                                          </div>
                                        ) : null;
                                      })()
                                    : null}
                                  {isZtcSite && r.Location_Custom_1 ? (
                                    <button
                                      type="button"
                                      className="mt-1 block text-left text-[10px] font-medium text-blue-700 underline-offset-2 hover:underline"
                                      onClick={() =>
                                        ztc.openElementDetails(
                                          r.Location_Custom_1,
                                          r.Location,
                                        )
                                      }
                                    >
                                      Elements: {r.Location_Custom_1}
                                    </button>
                                  ) : null}

                                  <div className="mt-1 text-[11px]">
                                    {isZtcSite ? (
                                      <button
                                        type="button"
                                        className="block text-left font-semibold underline-offset-2 hover:text-blue-700 hover:underline"
                                        onClick={() => ztc.openRowImages(r)}
                                      >
                                        <span className="inline-flex items-center gap-1">
                                          {renderZtcWorkName(
                                            r,
                                            t.noWorksRecorded,
                                          )}
                                          {r.id &&
                                          ztcQualityDisplayStateByRowId.get(
                                            r.id,
                                          )?.hasResolvedDefect ? (
                                            <span
                                              className="inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-red-600 text-[10px] font-bold leading-none text-white"
                                              title="Iepriekš konstatēts defekts, kas vēlāk novērsts un pieņemts"
                                              aria-label="Iepriekš konstatēts un novērsts defekts"
                                            >
                                              !
                                            </span>
                                          ) : null}
                                        </span>
                                      </button>
                                    ) : fimaDiary && r.Works ? (
                                      <span className="block font-semibold select-text">{r.Works}</span>
                                    ) : r.Works ? (
                                      <button
                                        type="button"
                                        className="block text-left font-semibold underline-offset-2 hover:text-blue-700 hover:underline"
                                        onClick={() =>
                                          defaultConstructionSummary.openWorkSummary(
                                            r.Works,
                                          )
                                        }
                                      >
                                        {workPositionCodes || (sbStommeReview && r.sbStommePositionCode) ? formatNumberedWork(r) : r.Works}
                                      </button>
                                    ) : (
                                      <div className="font-semibold">
                                        {t.noWorksRecorded}
                                      </div>
                                    )}
                                  </div>

                                  {renderSbStommeDiaryAuthor(r)}
                                  <div className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-[10px] text-muted-foreground">
                                    {isZtcSite && r.createdBy ? (
                                      <span>
                                        Darbinieks:{" "}
                                        <button
                                          type="button"
                                          className="font-medium text-foreground underline-offset-2 hover:text-blue-700 hover:underline"
                                          onClick={() =>
                                            openZtcWorkerDetails(r.createdBy)
                                          }
                                        >
                                          {r.createdBy}
                                        </button>
                                      </span>
                                    ) : !isZtcSite && !fimaDiary ? (
                                      <span>
                                        {t.workers}:{" "}
                                        <span className="font-medium text-foreground">
                                          {formatSiteDiaryCompactMetric(
                                            "WorkersInvolved",
                                            r.WorkersInvolved,
                                          )}
                                        </span>
                                      </span>
                                    ) : null}
                                    {!fimaDiary ? <span>
                                      {t.hours}:{" "}
                                      <span className="font-medium text-foreground">
                                        {isZtcSite ? (
                                          <ZtcHoursWithPausePopover
                                            row={r}
                                            value={formatSiteDiaryCompactHours(
                                              r.TimeInvolved,
                                            )}
                                            dateLocale={dateLocale}
                                          />
                                        ) : clientDiary ? (
                                          <BeginRecordHours day={beginHours.days.find(day => day.date === group.key)} recordId={r.id} hours={r.TimeInvolved} workers={r.WorkersInvolved} value={formatSiteDiaryCompactHours(r.TimeInvolved)} />
                                        ) : (
                                          formatSiteDiaryCompactHours(
                                            r.TimeInvolved,
                                          )
                                        )}
                                      </span>
                                    </span> : null}
                                    {!isZtcSite && !fimaDiary ? (
                                      <span>
                                        {t.manHours}:{" "}
                                        <span className="font-medium text-foreground">
                                          {(() => {
                                            const manHours =
                                              calculateDefaultConstructionManHours(
                                                r,
                                              );
                                            return manHours == null
                                              ? "—"
                                              : `${manHours.toLocaleString(
                                                  dateLocale,
                                                  {
                                                    maximumFractionDigits: 2,
                                                  },
                                                )} h`;
                                          })()}
                                        </span>
                                        {sbStommeReview && r.sbStommeTimeRange ? (
                                          <span className="block whitespace-nowrap font-medium tabular-nums text-foreground">
                                            {r.sbStommeTimeRange}
                                          </span>
                                        ) : null}
                                      </span>
                                    ) : null}
                                    {!isZtcSite ? (
                                      <span>
                                        {t.cost}:{" "}
                                        <span className="font-medium text-foreground">
                                          {(() => {
                                            const cost = calculateDiaryRecordCost(r);
                                            return cost == null
                                              ? "—"
                                              : costFormatter.format(cost);
                                          })()}
                                        </span>
                                      </span>
                                    ) : null}
                                    {(() => {
                                      const laborNorm =
                                        getZtcPayrollValues(r).laborNorm;
                                      if (
                                        laborNorm.planned == null &&
                                        laborNorm.actual == null
                                      )
                                        return null;
                                      return (
                                        <span>
                                          Norma:{" "}
                                          <span className="font-medium text-foreground">
                                            {formatZtcLaborNorm(
                                              laborNorm.planned,
                                              dateLocale,
                                            )}{" "}
                                            /{" "}
                                            {formatZtcLaborNorm(
                                              laborNorm.actual,
                                              dateLocale,
                                            )}
                                          </span>
                                        </span>
                                      );
                                    })()}
                                  </div>

                                  {isZtcSite ? (
                                    <div className="mt-2 grid grid-cols-2 gap-2 text-[10px] text-muted-foreground">
                                      <label className="space-y-1">
                                        <span>Likme</span>
                                        {ztc.renderPayrollInput(
                                          r,
                                          "rate",
                                          r.Location_Custom_2,
                                          "w-full",
                                        )}
                                      </label>
                                      <label className="space-y-1">
                                        <span>Koef.</span>
                                        {ztc.renderPayrollInput(
                                          r,
                                          "coefficient",
                                          r.Works_Custom_2,
                                          "w-full",
                                        )}
                                      </label>
                                      <label className="space-y-1">
                                        <span>Sarežģītība</span>
                                        {ztc.renderPayrollInput(
                                          r,
                                          "complexity",
                                          r.WorkersInvolved,
                                          "w-full",
                                        )}
                                      </label>
                                      <div className="space-y-1">
                                        <span>Summa</span>
                                        <div className="flex h-8 items-center justify-end rounded-md border bg-background px-2 font-medium text-foreground">
                                          {formatZtcMoney(
                                            getZtcPayrollValues(r).sum,
                                          )}
                                        </div>
                                      </div>
                                      {r.id &&
                                      ztc.payrollDirtyRowIds.has(r.id) ? (
                                        <Button
                                          size="sm"
                                          className="col-span-2 h-8"
                                          disabled={
                                            ztc.payrollSavingRowId === r.id
                                          }
                                          onClick={() =>
                                            ztc.savePayrollDraft(r)
                                          }
                                        >
                                          {ztc.payrollSavingRowId === r.id ? (
                                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                          ) : (
                                            "Saglabāt"
                                          )}
                                        </Button>
                                      ) : null}
                                    </div>
                                  ) : null}

                                  {!fimaDiary ? <div className="mt-1">
                                    {r.Comments || r.originalAudioUrl ? (
                                      <Popover>
                                        <PopoverTrigger asChild>
                                          <button
                                            type="button"
                                            className="block w-full text-left"
                                          >
                                            <span className={cn("whitespace-pre-wrap break-words text-[11px] leading-snug text-foreground hover:text-blue-700", clientDiary || compactDiaryTable ? "[overflow-wrap:anywhere]" : "line-clamp-2 overflow-hidden")}>
                                              {r.Comments || "Balss ziņa"}
                                            </span>
                                          </button>
                                        </PopoverTrigger>
                                        <PopoverContent className="w-[calc(100vw-2rem)] max-w-2xl">
                                          <ZtcCommentPopoverContent row={r} />
                                        </PopoverContent>
                                      </Popover>
                                    ) : (
                                      <p className="line-clamp-2 overflow-hidden whitespace-pre-wrap break-words text-[11px] leading-snug text-foreground">
                                        {t.noComments}
                                      </p>
                                    )}
                                  </div> : null}

                                  {!sbStommeReview && !isZtcSite && defaultMap?.otherSettings?.inlineDiaryPhotos ? (
                                    <div className="mt-2"><DiaryRecordPhotos photos={r.Photos} language={language} /></div>
                                  ) : null}
                                  {sbStommeReview ? (
                                    <dl className="mt-2 grid grid-cols-2 gap-2 text-xs">
                                      {sbStommePlanFields.map((field) => (
                                        <div key={field}>
                                          <dt className="text-muted-foreground">{sbStommePlanLabels[field]}</dt>
                                          <dd className="tabular-nums">{formatSbStommePlanValue(r, field)}</dd>
                                        </div>
                                      ))}
                                    </dl>
                                  ) : null}
                                  {sbStommeReview && r.id && !r.externalBisRecordUrl ? <div className="mt-2">{renderSbStommeRowActions(r, group.date, "mobile")}</div> : null}
                                  {bisUiEnabled && !(prodevBisReview && (r.prodevBisWorkLink || r.prodevMaterialDeliveryDraft)) ? (
                                    <div className="mt-2 flex flex-wrap gap-2">
                                      {!compactDiaryTable && (r.externalBisRecordUrl ? renderExternalBisRecord(r.externalBisRecordUrl) : (() => {
                                        const approvalStatus = r.id
                                          ? bisApprovalStatusByRowId[r.id]
                                          : null;
                                        const isPendingApproval =
                                          isApprovalPendingStatus(
                                            approvalStatus,
                                          );
                                        const isApproved =
                                          isApprovedStatus(approvalStatus);
                                        const isSent =
                                          Boolean(r.BISId) ||
                                          (r.id
                                            ? bisSentRowIds.has(r.id)
                                            : false);

                                        return (
                                          <>
                                            <Button
                                              size="sm"
                                              variant="outline"
                                              className={cn(
                                                "h-7 text-[10px]",
                                                isSent
                                                  ? "cursor-not-allowed border border-border bg-muted text-muted-foreground hover:bg-muted"
                                                  : "bg-green-600 text-white hover:bg-green-700",
                                              )}
                                              disabled={
                                                !r.id ||
                                                bisSendingRowId !== null ||
                                                isSent ||
                                                !canSendToBis(r)
                                              }
                                              title={!isSent && !canSendToBis(r) ? "Izvēlieties atzīmi “Sūtīt uz BIS”." : undefined}
                                              onClick={() => openBisPicker(r)}
                                            >
                                              {isSent ? (
                                                t.sentToBis
                                              ) : bisSendingRowId === r.id ? (
                                                <>
                                                  <Loader2 className="mr-1 h-3 w-3 animate-spin" />
                                                  {t.sending}
                                                </>
                                              ) : (
                                                t.sendToBis
                                              )}
                                            </Button>

                                            {isSent && bisApprovalEnabled ? (
                                              <Button
                                                size="sm"
                                                variant="outline"
                                                className={cn(
                                                  "h-7 text-[10px]",
                                                  isApproved
                                                    ? "bg-green-600 text-white hover:bg-green-600"
                                                    : isPendingApproval
                                                      ? "cursor-not-allowed border border-border bg-muted text-muted-foreground hover:bg-muted"
                                                      : "bg-blue-600 text-white hover:bg-blue-700",
                                                )}
                                                disabled={
                                                  !r.id ||
                                                  isPendingApproval ||
                                                  isApproved
                                                }
                                                onClick={() =>
                                                  openApprovalDialog(r)
                                                }
                                              >
                                                {isApproved
                                                  ? t.approved
                                                  : isPendingApproval
                                                    ? t.sentForApproval
                                                    : t.sendForApproval}
                                              </Button>
                                            ) : null}
                                          </>
                                        );
                                      })())}

                                      {!compactDiaryTable ? <Badge
                                        className={cn(
                                          "h-7 rounded-full px-3 text-[10px] font-medium",
                                          getBisStatusClassName(
                                            r.id
                                              ? (bisApprovalStatusByRowId[
                                                  r.id
                                                ] ?? r.bisStatus)
                                              : r.bisStatus,
                                          ),
                                        )}
                                      >
                                        {getBisStatusLabel(
                                          r.id
                                            ? (bisApprovalStatusByRowId[r.id] ??
                                                r.bisStatus)
                                            : r.bisStatus,
                                        )}
                                      </Badge> : null}

                                      {showOrdinaryDiaryActions(r) ? <DropdownMenu>
                                        <DropdownMenuTrigger asChild>
                                          <Button
                                            size="sm"
                                            variant="outline"
                                            className="h-7 px-2"
                                          >
                                            <Ellipsis className="h-3 w-3" />
                                          </Button>
                                        </DropdownMenuTrigger>
                                        <DropdownMenuContent align="end">
                                          {renderDiaryRowMenuItems(r, group.date, "mobile")}
                                        </DropdownMenuContent>
                                      </DropdownMenu> : null}
                                    </div>
                                  ) : showOrdinaryDiaryActions(r) ? (
                                    <div className="mt-2">
                                      <Button
                                        size="sm"
                                        variant="secondary"
                                        className="h-7 text-[10px]"
                                        disabled={!r.id}
                                        onClick={() => openCopyDialog(r)}
                                      >
                                        <Copy className="mr-1 h-3 w-3" />
                                        {t.copyToDate}
                                      </Button>
                                    </div>
                                  ) : null}

                                  {!showDiarySourceColumn || r.externalBisRecordUrl ? null : sourceSidebar ? (
                                    <div className="mt-2"><DiarySourceTrigger row={r} onOpen={(button) => showSource(r, button)} /></div>
                                  ) : r.originalUserComment ||
                                  r.originalAudioUrl || r.sectionMapping ? (
                                    <div className="mt-2">
                                      <Popover>
                                        <PopoverTrigger asChild>
                                          <button
                                            type="button"
                                            className="font-bold text-blue-600 hover:text-blue-800"
                                          >
                                            ?
                                          </button>
                                        </PopoverTrigger>
                                        <PopoverContent
                                          className={sourcePopoverClassName}
                                        >
                                          <OriginalSourceContent
                                            sectionMapping={r.sectionMapping}
                                            originalUserComment={
                                              r.originalUserComment
                                            }
                                            originalAudioUrl={
                                              r.originalAudioUrl
                                            }
                                          />
                                        </PopoverContent>
                                      </Popover>
                                    </div>
                                  ) : null}
                                </div>
                              ))}
                              {unmatchedPlans.map((row) => <div key={row.key} className={cn("rounded-md border p-2 text-xs", planTone(row))}>
                                <p className="font-medium">{row.location}</p>
                                <MobilePlan row={row} quantityLabel={diaryQuantityLabel} workLabel={diaryWorkLabel} />
                              </div>)}
                            </div>

                            {/* DESKTOP: table view */}
                            <div
                              className={cn(
                                fullWidthDiaryTable ? "hidden min-w-0 xl:block" : "hidden overflow-x-auto lg:block",
                                clientDiary && !compactDiaryTable && "max-w-full [&>[data-slot=table-container]]:overflow-visible",
                                compactDiaryTable && "max-w-full",
                                isMediaOnlyGroup && "lg:hidden",
                              )}
                            >
                              {(() => {
                                const dayRecordIds = group.rows
                                  .filter((row) => !row.externalBisRecordUrl && !isSbStommeRegisterRow(row))
                                  .map((r) => r.id)
                                  .filter((id): id is string => Boolean(id));
                                const selectedDayCount = dayRecordIds.filter(
                                  (id) => selectedRecordIds.has(id),
                                ).length;
                                const allDaySelected =
                                  dayRecordIds.length > 0 &&
                                  selectedDayCount === dayRecordIds.length;

                                if (isZtcSite) {
                                  return (
                                    <Table className="table-fixed min-w-[1320px] text-sm">
                                      <TableHeader className="sticky top-0 z-10 bg-background">
                                        <TableRow className="hover:bg-transparent">
                                          <TableHead
                                            className="text-center"
                                            style={{ width: 44 }}
                                          >
                                            <Checkbox
                                              checked={allDaySelected}
                                              onCheckedChange={(checked) =>
                                                handleToggleSelectForDay(
                                                  dayRecordIds,
                                                  checked === true,
                                                )
                                              }
                                              aria-label={`Select all records for ${dayLabel(group.date)}`}
                                            />
                                          </TableHead>
                                          <TableHead style={{ width: 235 }}>
                                            Projekts / elements
                                          </TableHead>
                                          <TableHead style={{ width: 175 }}>
                                            Darbi
                                          </TableHead>
                                          <TableHead style={{ width: 105 }}>
                                            Darbinieks
                                          </TableHead>
                                          <TableHead style={{ width: 105 }}>
                                            Sākums / beigas
                                          </TableHead>
                                          <TableHead
                                            className="text-right"
                                            style={{ width: 76 }}
                                          >
                                            Daudz. / mērv.
                                          </TableHead>
                                          <TableHead
                                            className="text-right"
                                            style={{ width: 96 }}
                                          >
                                            Laika norma
                                          </TableHead>
                                          <TableHead
                                            className="px-2 text-right text-[11px]"
                                            style={{ width: 68 }}
                                          >
                                            Likme
                                          </TableHead>
                                          <TableHead
                                            className="px-2 text-right text-[11px]"
                                            style={{ width: 72 }}
                                          >
                                            Koef.
                                          </TableHead>
                                          <TableHead
                                            className="px-2 text-right text-[11px]"
                                            style={{ width: 92 }}
                                          >
                                            Sarežģītība
                                          </TableHead>
                                          <TableHead
                                            className="text-right"
                                            style={{ width: 82 }}
                                          >
                                            Summa
                                          </TableHead>
                                          <TableHead
                                            className="text-center"
                                            style={{ width: 72 }}
                                          >
                                            Saglabāt
                                          </TableHead>
                                          <TableHead style={{ width: 270 }}>
                                            Komentāri
                                          </TableHead>
                                          {bisUiEnabled ? (
                                            <TableHead
                                              className="text-center"
                                              style={{ width: 122 }}
                                            >
                                              BIS
                                            </TableHead>
                                          ) : null}
                                          {bisUiEnabled ? (
                                            <TableHead
                                              className="text-center"
                                              style={{ width: 118 }}
                                            >
                                              {t.status}
                                            </TableHead>
                                          ) : null}
                                          <TableHead
                                            className="text-center"
                                            style={{ width: 72 }}
                                          >
                                            {t.action}
                                          </TableHead>
                                        </TableRow>
                                      </TableHeader>
                                      <TableBody>
                                        {group.rows.map((row, i) => {
                                          const payroll =
                                            getZtcPayrollValues(row);
                                          const workerName =
                                            splitZtcWorkerDisplayName(
                                              row.createdBy,
                                            );
                                          const payrollDirty = row.id
                                            ? ztc.payrollDirtyRowIds.has(row.id)
                                            : false;
                                          const payrollSaving = row.id
                                            ? ztc.payrollSavingRowId === row.id
                                            : false;
                                          const startTime =
                                            formatZtcTimeValue(row.Date) || "—";
                                          const endTime =
                                            formatZtcTimeValue(
                                              row.Date_Custom_2,
                                            ) || "—";
                                          const amount =
                                            formatSiteDiaryCompactMetric(
                                              "Amounts",
                                              row.Amounts,
                                            );
                                          const unit = row.Units || "m2";
                                          const approvalStatus = row.id
                                            ? bisApprovalStatusByRowId[row.id]
                                            : null;
                                          const isPendingApproval =
                                            isApprovalPendingStatus(
                                              approvalStatus,
                                            );
                                          const isApproved =
                                            isApprovedStatus(approvalStatus);
                                          const isSent =
                                            Boolean(row.BISId) ||
                                            (row.id
                                              ? bisSentRowIds.has(row.id)
                                              : false);

                                          return (
                                            <TableRow
                                              key={
                                                row.id ?? `${group.key}-${i}`
                                              }
                                              className={cn(
                                                "align-top hover:bg-muted/30",
                                                isZtcSite
                                                  ? row.id
                                                    ? (ztcQualityDisplayStateByRowId.get(
                                                        row.id,
                                                      )?.toneClass ?? "")
                                                    : getZtcQualityRowToneClass(
                                                        row,
                                                      )
                                                  : "",
                                              )}
                                            >
                                              <TableCell
                                                className="px-2 py-3 text-center"
                                                style={{ width: 44 }}
                                              >
                                                {row.id ? (
                                                  <Checkbox
                                                    checked={selectedRecordIds.has(
                                                      row.id,
                                                    )}
                                                    onCheckedChange={(
                                                      checked,
                                                    ) =>
                                                      toggleRecordSelection(
                                                        row.id as string,
                                                        checked === true,
                                                      )
                                                    }
                                                    aria-label={`Select record ${row.id}`}
                                                  />
                                                ) : null}
                                              </TableCell>
                                              <TableCell
                                                className="px-3 py-3"
                                                style={{ width: 235 }}
                                              >
                                                <div className="space-y-1 leading-snug">
                                                  <div className="line-clamp-2">
                                                    <span className="text-[11px] font-medium text-muted-foreground">
                                                      Projekts:{" "}
                                                    </span>
                                                    {row.Location ? (
                                                      <button
                                                        type="button"
                                                        className="font-medium text-foreground underline-offset-2 hover:text-blue-700 hover:underline"
                                                        onClick={() =>
                                                          ztc.openProjectDetails(
                                                            row.Location,
                                                          )
                                                        }
                                                      >
                                                        {row.Location}
                                                      </button>
                                                    ) : (
                                                      <span className="font-medium text-foreground">
                                                        —
                                                      </span>
                                                    )}
                                                  </div>
                                                  <div className="line-clamp-1">
                                                    <span className="text-[11px] font-medium text-muted-foreground">
                                                      Elements:{" "}
                                                    </span>
                                                    {row.Location_Custom_1 ? (
                                                      <button
                                                        type="button"
                                                        className="font-medium text-foreground underline-offset-2 hover:text-blue-700 hover:underline"
                                                        onClick={() =>
                                                          ztc.openElementDetails(
                                                            row.Location_Custom_1,
                                                            row.Location,
                                                          )
                                                        }
                                                      >
                                                        {row.Location_Custom_1}
                                                      </button>
                                                    ) : (
                                                      <span>—</span>
                                                    )}
                                                  </div>
                                                </div>
                                              </TableCell>
                                              <TableCell
                                                className="px-3 py-3"
                                                style={{ width: 175 }}
                                              >
                                                <div className="flex items-start gap-1">
                                                  <button
                                                    type="button"
                                                    className="min-w-0 whitespace-normal break-words text-left leading-snug underline-offset-2 hover:text-blue-700 hover:underline"
                                                    onClick={() =>
                                                      ztc.openRowImages(row)
                                                    }
                                                  >
                                                    {renderZtcWorkName(
                                                      row,
                                                      "—",
                                                    )}
                                                  </button>
                                                  {row.id &&
                                                  ztcQualityDisplayStateByRowId.get(
                                                    row.id,
                                                  )?.hasResolvedDefect ? (
                                                    <span
                                                      className="inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-red-600 text-[10px] font-bold leading-none text-white"
                                                      title="Iepriekš konstatēts defekts, kas vēlāk novērsts un pieņemts"
                                                      aria-label="Iepriekš konstatēts un novērsts defekts"
                                                    >
                                                      !
                                                    </span>
                                                  ) : null}
                                                </div>
                                              </TableCell>
                                              <TableCell
                                                className="px-3 py-3"
                                                style={{ width: 105 }}
                                              >
                                                <button
                                                  type="button"
                                                  className="block text-left leading-snug underline-offset-2 hover:text-blue-700 hover:underline"
                                                  onClick={() =>
                                                    openZtcWorkerDetails(
                                                      row.createdBy,
                                                    )
                                                  }
                                                >
                                                  <div className="font-medium">
                                                    {workerName.name}
                                                  </div>
                                                  {workerName.surname ? (
                                                    <div>
                                                      {workerName.surname}
                                                    </div>
                                                  ) : null}
                                                </button>
                                              </TableCell>
                                              <TableCell
                                                className="px-3 py-3"
                                                style={{ width: 105 }}
                                              >
                                                <div className="space-y-1 leading-tight">
                                                  <div>
                                                    <span className="text-muted-foreground">
                                                      Sākums:{" "}
                                                    </span>
                                                    {startTime}
                                                  </div>
                                                  <div>
                                                    <span className="text-muted-foreground">
                                                      Beigas:{" "}
                                                    </span>
                                                    {endTime}
                                                  </div>
                                                  <div className="text-[11px] font-medium text-muted-foreground">
                                                    <ZtcHoursWithPausePopover
                                                      row={row}
                                                      value={formatSiteDiaryCompactHours(
                                                        row.TimeInvolved,
                                                        { withUnit: true },
                                                      )}
                                                      dateLocale={dateLocale}
                                                    />
                                                  </div>
                                                </div>
                                              </TableCell>
                                              <TableCell
                                                className="px-3 py-3 text-right"
                                                style={{ width: 76 }}
                                              >
                                                <div className="font-medium tabular-nums">
                                                  {amount}
                                                </div>
                                                <div className="text-[11px] text-muted-foreground">
                                                  {unit}
                                                </div>
                                              </TableCell>
                                              <TableCell
                                                className="px-3 py-3 text-right"
                                                style={{ width: 96 }}
                                              >
                                                <div className="font-medium tabular-nums">
                                                  {formatZtcLaborNorm(
                                                    payroll.laborNorm.actual,
                                                    dateLocale,
                                                  )}
                                                </div>
                                                <div className="text-[11px] text-muted-foreground">
                                                  Plāns{" "}
                                                  {formatZtcLaborNorm(
                                                    payroll.laborNorm.planned,
                                                    dateLocale,
                                                  )}
                                                </div>
                                              </TableCell>
                                              <TableCell
                                                className="px-1.5 py-2 text-right"
                                                style={{ width: 68 }}
                                              >
                                                {ztc.renderPayrollInput(
                                                  row,
                                                  "rate",
                                                  row.Location_Custom_2,
                                                  "w-full",
                                                )}
                                              </TableCell>
                                              <TableCell
                                                className="px-1.5 py-2 text-right"
                                                style={{ width: 72 }}
                                              >
                                                {ztc.renderPayrollInput(
                                                  row,
                                                  "coefficient",
                                                  row.Works_Custom_2,
                                                  "w-full",
                                                )}
                                              </TableCell>
                                              <TableCell
                                                className="px-1.5 py-2 text-right"
                                                style={{ width: 92 }}
                                              >
                                                {ztc.renderPayrollInput(
                                                  row,
                                                  "complexity",
                                                  row.WorkersInvolved,
                                                  "w-full",
                                                )}
                                              </TableCell>
                                              <TableCell
                                                className="px-3 py-3 text-right font-semibold tabular-nums"
                                                style={{ width: 82 }}
                                              >
                                                {formatZtcMoney(payroll.sum)}
                                              </TableCell>
                                              <TableCell
                                                className="px-2 py-2 text-center"
                                                style={{ width: 72 }}
                                              >
                                                {payrollDirty ? (
                                                  <Button
                                                    size="sm"
                                                    className="h-8 px-3"
                                                    disabled={
                                                      !row.id || payrollSaving
                                                    }
                                                    onClick={() =>
                                                      ztc.savePayrollDraft(row)
                                                    }
                                                  >
                                                    {payrollSaving ? (
                                                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                                    ) : (
                                                      "Saglabāt"
                                                    )}
                                                  </Button>
                                                ) : null}
                                              </TableCell>
                                              <TableCell
                                                className="px-3 py-3"
                                                style={{ width: 270 }}
                                              >
                                                {row.Comments ||
                                                row.originalAudioUrl ? (
                                                  <Popover>
                                                    <PopoverTrigger asChild>
                                                      <button
                                                        type="button"
                                                        className="block w-full overflow-hidden text-left leading-snug line-clamp-2 whitespace-normal break-words hover:text-blue-700"
                                                      >
                                                        {row.Comments ||
                                                          "Balss ziņa"}
                                                      </button>
                                                    </PopoverTrigger>
                                                    <PopoverContent className="w-[calc(100vw-2rem)] max-w-2xl">
                                                      <ZtcCommentPopoverContent
                                                        row={row}
                                                      />
                                                    </PopoverContent>
                                                  </Popover>
                                                ) : (
                                                  <span className="text-muted-foreground">
                                                    —
                                                  </span>
                                                )}
                                              </TableCell>
                                              {bisUiEnabled ? (
                                                <TableCell
                                                  className="px-3 py-3 text-center"
                                                  style={{ width: 122 }}
                                                >
                                                  {!isSent ? (
                                                    <Button
                                                      size="sm"
                                                      variant="outline"
                                                      className="h-8 bg-green-600 text-white hover:bg-green-700"
                                                      disabled={
                                                        !row.id ||
                                                        bisSendingRowId !== null
                                                      }
                                                      onClick={() =>
                                                        openBisPicker(row)
                                                      }
                                                    >
                                                      {bisSendingRowId ===
                                                      row.id ? (
                                                        <>
                                                          <Loader2 className="mr-1 h-3 w-3 animate-spin" />
                                                          {t.sending}
                                                        </>
                                                      ) : (
                                                        t.sendToBis
                                                      )}
                                                    </Button>
                                                  ) : bisApprovalEnabled ? (
                                                    <Button
                                                      size="sm"
                                                      variant="outline"
                                                      className={cn(
                                                        "h-8",
                                                        isApproved
                                                          ? "bg-green-600 text-white hover:bg-green-600"
                                                          : isPendingApproval
                                                            ? "cursor-not-allowed border border-border bg-muted text-muted-foreground hover:bg-muted"
                                                            : "bg-blue-600 text-white hover:bg-blue-700",
                                                      )}
                                                      disabled={
                                                        !row.id ||
                                                        isPendingApproval ||
                                                        isApproved
                                                      }
                                                      onClick={() =>
                                                        openApprovalDialog(row)
                                                      }
                                                    >
                                                      {isApproved ? (
                                                        <>
                                                          <ShieldCheck className="mr-1 h-3 w-3" />
                                                          {t.approved}
                                                        </>
                                                      ) : isPendingApproval ? (
                                                        t.sentForApproval
                                                      ) : (
                                                        t.sendForApproval
                                                      )}
                                                    </Button>
                                                  ) : (
                                                    <span className="text-sm text-muted-foreground">{t.sentToBis}</span>
                                                  )}
                                                </TableCell>
                                              ) : null}
                                              {bisUiEnabled ? (
                                                <TableCell
                                                  className="px-3 py-3 text-center"
                                                  style={{ width: 118 }}
                                                >
                                                  <Badge
                                                    className={cn(
                                                      "inline-flex items-center justify-center rounded-full px-3 py-1 font-medium capitalize",
                                                      getBisStatusClassName(
                                                        row.id
                                                          ? (bisApprovalStatusByRowId[
                                                              row.id
                                                            ] ?? row.bisStatus)
                                                          : row.bisStatus,
                                                      ),
                                                    )}
                                                  >
                                                    {getBisStatusLabel(
                                                      row.id
                                                        ? (bisApprovalStatusByRowId[
                                                            row.id
                                                          ] ?? row.bisStatus)
                                                        : row.bisStatus,
                                                    )}
                                                  </Badge>
                                                </TableCell>
                                              ) : null}
                                              <TableCell
                                                className="px-3 py-3 text-center"
                                                style={{ width: 72 }}
                                              >
                                                <DropdownMenu>
                                                  <DropdownMenuTrigger asChild>
                                                    <Button
                                                      size="icon"
                                                      variant="ghost"
                                                      className="h-8 w-8"
                                                      disabled={!row.id}
                                                    >
                                                      <Ellipsis className="h-4 w-4" />
                                                    </Button>
                                                  </DropdownMenuTrigger>
                                                  <DropdownMenuContent align="end">
{!isZtcSite && defaultMap?.otherSettings?.inlineDiaryPhotos ? <DiaryPhotoUploadMenuItem siteId={siteId} recordId={(group.rows[i] ?? row).id} language={language} onUploaded={(photos) => setRows(current => current.map(item => item.id === (group.rows[i] ?? row).id ? { ...item, Photos: [...new Set([...(item.Photos ?? []), ...photos])] } : item))} /> : null}
                                                    <DropdownMenuItem
                                                      onClick={() =>
                                                        openRecordDialog(
                                                          row,
                                                          group.date,
                                                        )
                                                      }
                                                    >
                                                      {t.edit}
                                                    </DropdownMenuItem>
                                                    <DropdownMenuItem
                                                      onClick={() =>
                                                        openCopyDialog(row)
                                                      }
                                                      disabled={!row.id}
                                                    >
                                                      {t.copyToDate}
                                                    </DropdownMenuItem>
                                                    {!isZtcSite ? (
                                                      <DropdownMenuItem
                                                        onClick={() =>
                                                          selectRecordForProjectCopy(
                                                            row,
                                                          )
                                                        }
                                                        disabled={!row.id}
                                                      >
                                                        {t.copyToProject}
                                                      </DropdownMenuItem>
                                                    ) : null}
                                                    <DropdownMenuItem
                                                      onClick={() =>
                                                        handleDeleteRecord(row)
                                                      }
                                                      disabled={!row.id}
                                                    >
                                                      Delete
                                                    </DropdownMenuItem>
                                                    {bisUiEnabled ? (
                                                      <DropdownMenuItem
                                                        onClick={() =>
                                                          handleOpenRecordInBis(
                                                            row,
                                                          )
                                                        }
                                                        disabled={!row.BISId}
                                                      >
                                                        <ExternalLink className="mr-2 h-3.5 w-3.5" />
                                                        {t.openInBis}
                                                      </DropdownMenuItem>
                                                    ) : null}
                                                  </DropdownMenuContent>
                                                </DropdownMenu>
                                              </TableCell>
                                            </TableRow>
                                          );
                                        })}
                                      </TableBody>
                                    </Table>
                                  );
                                }

                                const formattedGroupRows: DiaryRow[] = group.rows.map(
                                  (r) => ({
                                    ...r,
                                    id: r.id ?? undefined,
                                    originalUserComment:
                                      r.originalUserComment ?? "",
                                    originalAudioUrl: r.originalAudioUrl ?? "",
                                    ...Object.fromEntries(
                                      tableHeads.map((f) => [
                                        f,
                                        r[f as keyof DiaryRow] ?? "",
                                      ]),
                                    ),
                                  }),
                                );

                                return (
                                  <Table
                                    data-diary-layout={compactDiaryTable ? "construction" : undefined}
                                    style={compactMinWidth ? { minWidth: compactMinWidth } : undefined}
                                    className={cn(
                                      "table-fixed text-xs",
                                      fullWidthDiaryTable
                                        ? "w-full min-w-0 [&_th]:!w-auto [&_td]:!w-auto [&_th]:!px-1.5 [&_td]:!px-1.5 [&_th]:!whitespace-normal [&_td]:!whitespace-normal [&_th]:[overflow-wrap:anywhere] [&_td]:[overflow-wrap:anywhere] [&_button]:max-w-full"
                                        : "min-w-[985px] sm:text-sm",
                                      fimaDiary && fimaDiaryTableClassName,
                                      fitDiaryTable && !fimaDiary && "[&_button:not([data-slot=checkbox])]:whitespace-normal [&_button:not([data-slot=checkbox])]:break-words [&_button:not([data-slot=checkbox])]:h-auto [&_button:not([data-slot=checkbox])]:min-h-8 [&_button:not([data-slot=checkbox])]:px-1",
                                    )}
                                  >
                                    {fullWidthDiaryTable ? (
                                      <PlanTableColumns
                                        hideBisStatus={mergeDiaryBisStatus}
                                        beforeActionFields={beforeActionFields}
                                        trailingFields={trailingFields}
                                        fields={dayTableHeads}
                                        bisEnabled={showDiaryBisColumn}
                                        showPlan={showDayPlan}
                                        showManHours={!stackManHours}
                                        showSource={showDiarySourceColumn}
                                        columnWidths={compactWidths}
                                        fixedColumnWidths={sbStommeColumnWidths}
                                        columnWeights={fitDiaryTable && !compactDiaryTable ? {
                                          ...Object.fromEntries(dayTableHeads.map((field) => [field, getCellWidthByKey(field, defaultMap)])),
                                          FimaReviewStatus: 220, FimaConfidence: 100, FimaMaterials: 500, FimaExamples: 260, select: 52, createdAt: 80, "man-hours": 75, cost: 80, bis: 140, status: 140, action: 80, source: sourceSidebar ? 132 : 60,
                                          "plan-Works": getCellWidthByKey("Works", defaultMap), "plan-Amounts": 125,
                                          ...(fimaDiary ? fimaDiaryColumnWeights : {}),
                                          ...(sbStommeReview ? sbStommeReviewWidths : {}),
                                        } : undefined}
                                      />
                                    ) : null}
                                    {/* HEADER */}
                                    <TableHeader>
                                      <TableRow>
                                        <TableHead
                                          className="text-center"
                                          style={{ width: 52 }}
                                        >
                                          <Checkbox
                                            checked={allDaySelected}
                                            disabled={!dayRecordIds.length}
                                            onCheckedChange={(checked) =>
                                              handleToggleSelectForDay(
                                                dayRecordIds,
                                                checked === true,
                                              )
                                            }
                                            aria-label={`Select all records for ${dayLabel(group.date)}`}
                                          />
                                        </TableHead>
                                        {dayTableHeads.map((head) => {
                                          if (sbStommeReview && isSbStommePlanField(head)) {
                                            return (
                                              <TableHead key={head} className="whitespace-normal text-right" style={{ width: compactDiaryFieldWidths[head] }}>
                                                {sbStommePlanLabels[head]}
                                              </TableHead>
                                            );
                                          }
                                          if (head === "diaryNumber") {
                                            return (
                                              <TableHead key={head} style={{ width: getCellWidthByKey(head, defaultMap) }}>
                                                ID
                                              </TableHead>
                                            );
                                          }
                                          if (head === "Photos" && defaultMap?.otherSettings?.inlineDiaryPhotos) {
                                            return <TableHead key={head} style={{ width: 144 }}>{language === "lv" ? "Foto" : "Photos"}</TableHead>;
                                          }
                                          if (head === "createdAt") {
                                            return (
                                              <TableHead
                                                key={head}
                                                className="text-left"
                                                style={{ width: 120 }}
                                              >
                                                {t.time}
                                              </TableHead>
                                            );
                                          }

                                          const align =
                                            getSiteListTextAlignmentByKey(
                                              head,
                                              defaultMap,
                                            );
                                          const displayName = showDayPlan && head === "Amounts"
                                            ? `${diaryQuantityLabel} (fakts)`
                                            : getDisplayNameByKey(head);

                                          return (
                                            <React.Fragment key={head}>
                                              {showDayPlan ? <PlanColumnHead field={head} align={align} quantityLabel={diaryQuantityLabel} /> : null}
                                              <TableHead
                                                className={cn(`text-${align}`, showDayPlan && "whitespace-normal break-words")}
                                                style={{
                                                  width: sbStommeColumnWidths?.[head] ??
                                                    (showDayPlan && head === "Amounts" ? 125 : getCellWidthByKey(head, defaultMap)),
                                                }}
                                              >
                                                {isSbStommeDiaryQuantityField(head, defaultMap) ? (
                                                  <span className="[overflow-wrap:normal] [word-break:normal]">
                                                    {displayName}
                                                  </span>
                                                ) : displayName}
                                              </TableHead>
                                              {isZtcSite &&
                                              head === "TimeInvolved" ? (
                                                <>
                                                  <TableHead
                                                    className="text-right"
                                                    style={{ width: 90 }}
                                                  >
                                                    Likme
                                                  </TableHead>
                                                  <TableHead
                                                    className="text-right"
                                                    style={{ width: 105 }}
                                                  >
                                                    Koeficients
                                                  </TableHead>
                                                  <TableHead
                                                    className="text-right"
                                                    style={{ width: 105 }}
                                                  >
                                                    Sarežģītība
                                                  </TableHead>
                                                  <TableHead
                                                    className="text-right"
                                                    style={{ width: 95 }}
                                                  >
                                                    Summa
                                                  </TableHead>
                                                </>
                                              ) : null}
                                              {!isZtcSite &&
                                              head === "TimeInvolved" ? (
                                                <>
                                                  {!stackManHours ? (
                                                    <TableHead
                                                      className={compactDiaryTable ? "text-right" : "text-center"}
                                                      style={{ width: 105 }}
                                                    >
                                                      {t.manHours}
                                                    </TableHead>
                                                  ) : null}
                                                  <TableHead
                                                    className="text-right"
                                                    style={{ width: 120 }}
                                                  >
                                                    {t.cost}
                                                  </TableHead>
                                                </>
                                              ) : null}
                                            </React.Fragment>
                                          );
                                        })}

                                        {showDiaryBisColumn ? (
                                          <TableHead
                                            className={compactDiaryTable ? "text-left" : "text-center"}
                                            style={{ width: 140 }}
                                          >
                                            {fimaDiary ? "Statuss" : "BIS"}
                                          </TableHead>
                                        ) : null}
                                        {showDiaryBisColumn && !mergeDiaryBisStatus ? (
                                          <TableHead
                                            className="text-center"
                                            style={{ width: 140 }}
                                          >
                                            {t.status}
                                          </TableHead>
                                        ) : null}

                                        {prodevBisReview ? <TableHead className="text-left">Rīcība</TableHead> : null}
                                        {sbStommeReview ? (
                                          <TableHead className="text-center" style={{ width: sbStommeReviewWidths.sbStommeStatus }}>
                                            {t.status}
                                          </TableHead>
                                        ) : null}
                                        <TableHead
                                          className="text-center"
                                          style={{ width: sbStommeReview ? sbStommeReviewWidths.action : 100 }}
                                        >
                                          {t.action}
                                        </TableHead>
                                        {showDiarySourceColumn ? <TableHead
                                          className="text-center"
                                          style={{ width: 60 }}
                                        >
                                          {t.source}
                                        </TableHead> : null}
                                        {fimaDiary ? <TableHead className="text-left">Rīcība</TableHead> : null}
                                        {fimaDiary ? <TableHead className="text-left">Confidence</TableHead> : null}
                                      </TableRow>
                                    </TableHeader>

                                    {/* BODY */}
                                    <TableBody>
                                      {formattedGroupRows.map((row, i) => (
                                        <TableRow
                                          data-fima-active={fimaDiary && row.id === fimaRecordId ? "true" : undefined}
                                          key={row.id ?? `${group.key}-${i}`}
                                          className={cn(
                                            fimaDiary && "data-[fima-active=true]:bg-red-50/60",
                                            sbStommeReview && row.sbStommeDeviation
                                              ? "bg-red-50 hover:bg-red-100/70 dark:bg-red-950/30 dark:hover:bg-red-950/50"
                                              : showDayPlan
                                                ? planTone(planByRecordId.get(row.id ?? ""))
                                                : getDefaultConstructionQuantityToneClass(
                                                    getDefaultConstructionQuantityComparison(
                                                      group.rows[i] ?? row,
                                                      defaultMap,
                                                    ).status,
                                                  ),
                                          )}
                                          aria-label={
                                            isSbStommeRegisterRow(row) ? undefined : showDayPlan ? planStatusLabels[planByRecordId.get(row.id ?? "")?.status ?? "unplanned"] : getDefaultConstructionQuantityStatusLabel(
                                              getDefaultConstructionQuantityComparison(
                                                group.rows[i] ?? row,
                                                defaultMap,
                                              ).status,
                                              language,
                                            ) ?? undefined
                                          }
                                        >
                                          <TableCell
                                            className="align-top px-3 py-3 text-center"
                                            style={{ width: 52 }}
                                          >
                                            {row.id && !row.externalBisRecordUrl && !isSbStommeRegisterRow(row) ? (
                                              <Checkbox
                                                checked={selectedRecordIds.has(
                                                  row.id,
                                                )}
                                                onCheckedChange={(checked) =>
                                                  toggleRecordSelection(
                                                    row.id as string,
                                                    checked === true,
                                                  )
                                                }
                                                aria-label={`Select record ${row.id}`}
                                              />
                                            ) : null}
                                          </TableCell>
                                          {dayTableHeads.map((field) => {
                                            if (sbStommeReview && isSbStommePlanField(field)) {
                                              return (
                                                <TableCell key={field} className="align-top text-right tabular-nums">
                                                  {formatSbStommePlanValue(row, field)}
                                                </TableCell>
                                              );
                                            }
                                            if (field === "diaryNumber") {
                                              return (
                                                <TableCell
                                                  key={field}
                                                  className="select-text align-top tabular-nums"
                                                  style={{ width: getCellWidthByKey(field, defaultMap) }}
                                                >
                                                  {registerRowNumber(row) ?? (formatDiaryRecordId(group.rows[i]?.diaryNumber) || "—")}
                                                  {!showWorkColumn ? renderSbStommeDiaryAuthor(group.rows[i] ?? row) : null}
                                                  {stackTimeUnderId && row.createdAt ? (
                                                    <span className="mt-1 block whitespace-nowrap text-muted-foreground">
                                                      {formatRecordTime(row.createdAt)}
                                                    </span>
                                                  ) : null}
                                                </TableCell>
                                              );
                                            }
                                            if (field === "createdAt") {
                                              return (
                                                <TableCell
                                                  key={field}
                                                  className="align-top px-3 py-3 whitespace-normal break-words text-left"
                                                  style={{ width: 120 }}
                                                >
                                                  {row[field] ? (
                                                    <div className="line-clamp-4">
                                                      {formatRecordTime(row[field])}
                                                    </div>
                                                  ) : (
                                                    "—"
                                                  )}
                                                </TableCell>
                                              );
                                            }

                                            const align =
                                              getSiteListTextAlignmentByKey(
                                                field,
                                                defaultMap,
                                              );
                                            const originalRow =
                                              group.rows[i] ?? row;
                                            const manHours = !isZtcSite && field === "TimeInvolved"
                                              ? calculateDefaultConstructionManHours(originalRow)
                                              : null;
                                            const formattedManHours = manHours?.toLocaleString(dateLocale, {
                                              maximumFractionDigits: 2,
                                            });
                                            const payroll =
                                              getZtcPayrollValues(originalRow);

                                            return (
                                              <React.Fragment key={field}>
                                                {showDayPlan ? <PlanColumnCell field={field} align={align} row={planByRecordId.get(row.id ?? "")} repeated={Boolean(planByRecordId.get(row.id ?? "") && group.rows.slice(0, i).some((previous) => planByRecordId.get(previous.id ?? "") === planByRecordId.get(row.id ?? "")))} /> : null}
                                                <TableCell
                                                  className={cn(
                                                    `align-top px-3 py-3 whitespace-normal break-words text-${align}`,
                                                    compactDiaryTable && align === "right" && "tabular-nums",
                                                  )}
                                                  style={{
                                                    width: getCellWidthByKey(
                                                      field,
                                                      defaultMap,
                                                    ),
                                                  }}
                                                >
                                                  {fimaDiary && fimaVirtualFields.includes(field) ? (
                                                    <FimaDiaryCell field={field} siteId={siteId!} row={originalRow} caseNumber={defaultMap.otherSettings?.bisCaseNumber} caseId={defaultMap.otherSettings?.bisCaseId} onOpenRecord={() => openFimaRecord(originalRow)} onChange={updateFimaCollaboration} />
                                                  ) : fimaDiary && originalRow.id && isFimaInlineField(field) ? (
                                                    <FimaInlineCell siteId={siteId!} recordId={originalRow.id} field={field} value={originalRow[field]} onSaved={updateFimaField} />
                                                  ) : field === "Photos" && defaultMap?.otherSettings?.inlineDiaryPhotos ? (
                                                    <DiaryRecordPhotos photos={originalRow.Photos} language={language} />
                                                  ) : showDayPlan && field === "Amounts" ? (
                                                    formatSiteDiaryCompactMetric("Amounts", getDefaultConstructionQuantityComparison(originalRow, defaultMap).enabled
                                                      ? getDefaultConstructionQuantityComparison(originalRow, defaultMap).actualAmount ?? "—"
                                                      : originalRow.Amounts ?? "—")
                                                  ) : clientDiary && field === "TimeInvolved" ? (
                                                    <BeginRecordHours day={beginHours.days.find(day => day.date === group.key)} recordId={row.id} hours={originalRow.TimeInvolved} workers={originalRow.WorkersInvolved} value={formatSiteDiaryCompactHours(originalRow.TimeInvolved)} />
                                                  ) : row[field] === null ||
                                                  row[field] === undefined ||
                                                  row[field] === "" ? (
                                                    "—"
                                                  ) : isZtcSite &&
                                                    field === "TimeInvolved" ? (
                                                    <ZtcHoursWithPausePopover
                                                      row={originalRow}
                                                      value={formatSiteDiaryDisplayValue(
                                                        field,
                                                        row[field],
                                                        defaultMap,
                                                      )}
                                                      dateLocale={dateLocale}
                                                    />
                                                  ) : !isZtcSite && !fimaDiary && !isSbStommeRegisterRow(row) &&
                                                    (field === "Location" ||
                                                      field === "Works") ? (
                                                    <button
                                                      type="button"
                                                      className={cn(
                                                        "text-left underline-offset-2 hover:text-blue-700 hover:underline",
                                                        compactDiaryTable && field === "Works"
                                                          ? "whitespace-pre-wrap [overflow-wrap:anywhere]"
                                                          : "line-clamp-4",
                                                      )}
                                                      onClick={() =>
                                                        field === "Location"
                                                          ? defaultConstructionSummary.openLocationSummary(
                                                              String(
                                                                row[field],
                                                              ),
                                                            )
                                                          : defaultConstructionSummary.openWorkSummary(
                                                              String(
                                                                row[field],
                                                              ),
                                                            )
                                                      }
                                                    >
                                                      {field === "Works" && (workPositionCodes || (sbStommeReview && originalRow.sbStommePositionCode)) ? formatNumberedWork(originalRow, row.Works) : formatSiteDiaryDisplayValue(
                                                        field,
                                                        row[field],
                                                        defaultMap,
                                                      )}
                                                    </button>
                                                  ) : (
                                                    <div className={cn(
                                                      ((clientDiary || compactDiaryTable) && field === "Comments") ||
                                                        (fitDiaryTable && field === "Works_Custom_1")
                                                        ? "whitespace-pre-wrap [overflow-wrap:anywhere]"
                                                        : "line-clamp-4",
                                                      compactDiaryTable && field === "Comments" && "leading-relaxed",
                                                      clientDiary && field === "TimeInvolved" && "whitespace-nowrap tabular-nums",
                                                    )}>
                                                      {formatSiteDiaryDisplayValue(
                                                        field,
                                                        row[field],
                                                        defaultMap,
                                                      )}
                                                    </div>
                                                  )}
                                                  {field === "Works" ? renderSbStommeDiaryAuthor(originalRow) : null}
                                                  {stackUnitUnderQuantity && field === "Amounts" && originalRow.Units ? (
                                                    <span className="mt-1 block text-muted-foreground">{originalRow.Units}</span>
                                                  ) : null}
                                                  {stackManHours && field === "TimeInvolved" && formattedManHours != null ? (
                                                    <span className="mt-1 block text-muted-foreground">
                                                      {formattedManHours} {language === "lv" ? "cilv. st." : "person-hrs"}
                                                    </span>
                                                  ) : null}
                                                  {sbStommeReview && field === "TimeInvolved" && originalRow.sbStommeTimeRange ? (
                                                    <span className="mt-1 block whitespace-nowrap font-medium tabular-nums">
                                                      {originalRow.sbStommeTimeRange}
                                                    </span>
                                                  ) : null}
                                                </TableCell>
                                                {isZtcSite &&
                                                field === "TimeInvolved" ? (
                                                  <>
                                                    <TableCell
                                                      className="align-top px-2 py-2 text-right"
                                                      style={{ width: 90 }}
                                                    >
                                                      {ztc.renderPayrollInput(
                                                        originalRow,
                                                        "rate",
                                                        originalRow.Location_Custom_2,
                                                      )}
                                                    </TableCell>
                                                    <TableCell
                                                      className="align-top px-2 py-2 text-right"
                                                      style={{ width: 105 }}
                                                    >
                                                      {ztc.renderPayrollInput(
                                                        originalRow,
                                                        "coefficient",
                                                        originalRow.Works_Custom_2,
                                                      )}
                                                    </TableCell>
                                                    <TableCell
                                                      className="align-top px-2 py-2 text-right"
                                                      style={{ width: 95 }}
                                                    >
                                                      {ztc.renderPayrollInput(
                                                        originalRow,
                                                        "complexity",
                                                        originalRow.WorkersInvolved,
                                                      )}
                                                    </TableCell>
                                                    <TableCell
                                                      className="align-top px-3 py-3 text-right font-medium"
                                                      style={{ width: 95 }}
                                                    >
                                                      {formatZtcMoney(
                                                        payroll.sum,
                                                      )}
                                                    </TableCell>
                                                  </>
                                                ) : null}
                                                {!isZtcSite &&
                                                field === "TimeInvolved" ? (
                                                  <>
                                                    {!stackManHours ? (
                                                      <TableCell
                                                        className={cn("align-top px-3 py-3 tabular-nums", compactDiaryTable ? "text-right" : "text-center")}
                                                        style={{ width: 105 }}
                                                      >
                                                        {formattedManHours ?? "—"}
                                                      </TableCell>
                                                    ) : null}
                                                    <TableCell
                                                      className="align-top whitespace-nowrap px-3 py-3 text-right tabular-nums"
                                                      style={{ width: 120 }}
                                                    >
                                                      {(() => {
                                                        const cost = calculateDiaryRecordCost(originalRow);
                                                        return cost == null
                                                          ? "—"
                                                          : costFormatter.format(
                                                              cost,
                                                            );
                                                      })()}
                                                    </TableCell>
                                                  </>
                                                ) : null}
                                              </React.Fragment>
                                            );
                                          })}

                                          {showDiaryBisColumn && !fimaDiary ? (
                                            <TableCell
                                              className={cn("px-3 py-3", compactDiaryTable ? "align-top text-left" : "align-middle text-center")}
                                              style={{ width: 140 }}
                                            >
                                              {compactDiaryTable
                                                ? renderGroupedDiaryBis(group.rows[i] ?? row)
                                                : renderDiaryBisAction(group.rows[i] ?? row)}
                                            </TableCell>
                                          ) : null}

                                          {bisUiEnabled && !compactDiaryTable ? (
                                            <TableCell
                                              className="align-middle px-3 py-3 text-center"
                                              style={{ width: 140 }}
                                            >
                                              {fimaDiary ? (
                                                <FimaBisState
                                                  language={language}
                                                  status={row.id ? (bisApprovalStatusByRowId[row.id] ?? group.rows[i]?.bisStatus) : group.rows[i]?.bisStatus}
                                                />
                                              ) : (
                                              <Badge
                                                className={cn(
                                                  "inline-flex items-center justify-center rounded-full px-3 py-1 font-medium capitalize",
                                                  getBisStatusClassName(
                                                    row.id
                                                      ? (bisApprovalStatusByRowId[
                                                          row.id
                                                        ] ??
                                                          group.rows[i]
                                                            ?.bisStatus)
                                                      : group.rows[i]
                                                          ?.bisStatus,
                                                  ),
                                                )}
                                              >
                                                {getBisStatusLabel(
                                                  row.id
                                                    ? (bisApprovalStatusByRowId[
                                                        row.id
                                                      ] ??
                                                        group.rows[i]
                                                          ?.bisStatus)
                                                    : group.rows[i]?.bisStatus,
                                                )}
                                              </Badge>
                                              )}
                                            </TableCell>
                                          ) : null}

                                          {prodevBisReview ? (
                                            <TableCell className="align-top px-3 py-3">
                                              {renderProdevBisReview(row)}
                                            </TableCell>
                                          ) : null}
                                          {sbStommeReview ? (
                                            renderSbStommeRowActions(group.rows[i] ?? row, group.date, "desktop")
                                          ) : (
                                            <TableCell className="align-top px-3 py-3 text-center" style={{ width: 100 }}>
                                              {fimaDiary ? <div className="mb-1"><FimaOpenRecordButton disabled={!row.id} onOpen={(trigger) => openFimaRecord(group.rows[i] ?? row, trigger)} /></div> : null}
                                              {showOrdinaryDiaryActions(group.rows[i] ?? row) ? <DropdownMenu>
                                                <DropdownMenuTrigger asChild>
                                                  <Button
                                                    size="icon"
                                                    variant="ghost"
                                                    className="h-8 w-8"
                                                    disabled={!row.id}
                                                  >
                                                    <Ellipsis className="h-4 w-4" />
                                                  </Button>
                                                </DropdownMenuTrigger>
                                                <DropdownMenuContent align="end">
                                                  {renderDiaryRowMenuItems(group.rows[i] ?? row, group.date, "desktop")}
                                                </DropdownMenuContent>
                                              </DropdownMenu> : null}
                                            </TableCell>
                                          )}
                                          {showDiarySourceColumn ? <TableCell
                                            className="align-top px-3 py-3 text-center"
                                            style={{ width: 60 }}
                                          >
                                            {row.externalBisRecordUrl ? null : sourceSidebar ? (
                                              <DiarySourceTrigger row={row} onOpen={(button) => showSource(group.rows[i] ?? row, button)} />
                                            ) : row.originalUserComment ||
                                            row.originalAudioUrl || row.sectionMapping ? (
                                              <Popover>
                                                <PopoverTrigger asChild>
                                                  <button
                                                    type="button"
                                                    className="inline-flex h-6 w-6 items-center justify-center rounded-full border border-blue-600 text-sm font-bold text-blue-600 hover:bg-blue-50 hover:text-blue-800"
                                                  >
                                                    ?
                                                  </button>
                                                </PopoverTrigger>
                                                <PopoverContent
                                                  className={
                                                    sourcePopoverClassName
                                                  }
                                                >
                                                  <OriginalSourceContent
                                                    sectionMapping={row.sectionMapping}
                                                    originalUserComment={
                                                      row.originalUserComment
                                                    }
                                                    originalAudioUrl={
                                                      row.originalAudioUrl
                                                    }
                                                  />
                                                </PopoverContent>
                                              </Popover>
                                            ) : (
                                              "—"
                                            )}
                                          </TableCell> : null}
                                          {fimaDiary ? <TableCell className="align-top px-3 py-3"><FimaDiaryCell field="FimaReviewStatus" siteId={siteId!} row={group.rows[i] ?? row} onChange={updateFimaCollaboration} /></TableCell> : null}
                                          {fimaDiary ? <TableCell className="align-top px-3 py-3"><FimaDiaryCell field="FimaConfidence" siteId={siteId!} row={group.rows[i] ?? row} onChange={updateFimaCollaboration} /></TableCell> : null}
                                        </TableRow>
                                      ))}
                                      {unmatchedPlans.map((row) => <PlanOnlyRow hideBisStatus={mergeDiaryBisStatus} showSource={showDiarySourceColumn} showManHours={!stackManHours} beforeActionFields={beforeActionFields} trailingFields={trailingFields} key={row.key} row={row} fields={dayTableHeads} bisEnabled={showDiaryBisColumn} getAlignment={(field) => getSiteListTextAlignmentByKey(field, defaultMap)} />)}
                                    </TableBody>
                                  </Table>
                                );
                              })()}
                            </div>
                          </CardContent>
                        </Card>
                      );
                    })}
                  </div>
                </DayListContainer>

                <div className="mt-3">{renderListPagination()}</div>
              </>
            )}
          </TabsContent>

          {/* GALLERY VIEW */}
          <TabsContent
            value="gallery"
            forceMount={retainGallery ? true : undefined}
            hidden={viewMode !== "gallery"}
            className="mt-0 data-[state=inactive]:hidden"
          >
            <React.Suspense fallback={<Skeleton className="h-64 w-full" />}>
              <FullPhotoGallery
                siteId={siteId ?? ""}
                preloadAll={!sbStommeReview && !isZtcFlow && !constructionClientDiary}
                groupByWeek={sbStommeReview}
                active={active && viewMode === "gallery"}
                galleryCache={sbStommeReview ? sbStommeCache.gallery : undefined}
                galleryRole={sbStommeRole}
                organizationLanguage={organizationLanguage}
                onMediaChanged={async () => { await refreshRowsWithBisSync({ skipSync: true }); }}
              />
            </React.Suspense>
          </TabsContent>
        </Tabs>

        {fimaDiary && siteId ? <FimaRecordPanel key={siteId} siteId={siteId} row={fimaPanelRow} caseId={defaultMap.otherSettings?.bisCaseId} caseNumber={defaultMap.otherSettings?.bisCaseNumber} onClose={() => setFimaRecordId(null)} onRestoreFocus={() => fimaPanelTriggerRef.current?.focus({ preventScroll: true })} onChange={updateFimaCollaboration} /> : null}
        {/* Dialog for editing / adding records (shared for both views) */}
        {dialogOpen ? (
          <React.Suspense fallback={null}>
            <DialogWindow
              key={optionsRevision}
              open={dialogOpen}
              setOpen={setDialogOpen}
              date={dialogDate ?? calendarDate}
              siteId={siteId}
              organizationLanguage={organizationLanguage}
              isZtcFlow={isZtcSite}
              preloadMedia={!isZtcSite && !constructionClientDiary}
              batchEditing={batchEditing && !isZtcSite}
              initialRows={dialogInitialRows}
              cachedWorkspace={!!initialLimeniProject}
              initialConfig={defaultMap}
              initialRates={isZtcSite ? ztc.defaultRates : null}
              focusedRecordId={dialogRecordId}
              initialTab={dialogInitialTab}
              onMediaChanged={sbStommeReview && siteId ? () => sbStommeCache.gallery.invalidate(siteId) : undefined}
              onSaved={async (changes?: DiaryEditChanges) => {
                if (sbStommeReview && siteId) sbStommeCache.gallery.invalidate(siteId);
                if (isZtcSite) ztcWorkspace.resource?.invalidate();
                if (batchEditing && changes) {
                  ++diaryRowsRequestRef.current;
                  diaryLastLoaded.current = Date.now();
                  setRows(current => mergeDiaryEditChanges(current, changes));
                  onFimaRowsChange?.(changes.rows as unknown as ConstructionDiaryListRow[], changes.deletedIds);
                  setListTotalCount(count => count + changes.createdIds.length);
                  if (viewMode === "calendar") reloadFilledDays();
                  if (!clientDiary && !fimaClientData) void refreshRowsWithBisSync({ skipSync: true }).catch(() => {
                    console.warn("[site-diary] post-save refresh unavailable");
                  });
                  return;
                }
                reloadFilledDays();

                if (!siteId) return;
                setLoading(true);
                try {
                  const refreshedRows = await refreshRowsWithBisSync({ skipSync: batchEditing });
                  const activeDialogDate = dialogDate ?? calendarDate;
                  if (activeDialogDate) {
                    const dateKey = toLocalDateKey(activeDialogDate);
                    const refreshedDayRows = refreshedRows.filter((row) => {
                      const rowDate = new Date(row.Date);
                      return (
                        !isSbStommeRegisterRow(row) && !Number.isNaN(rowDate.getTime()) &&
                        toLocalDateKey(rowDate) === dateKey
                      );
                    });
                    setDialogInitialRows((currentRows) => {
                      if (dialogRecordId) {
                        const refreshedRecord = refreshedDayRows.find(
                          (row) => row.id === dialogRecordId,
                        );
                        return refreshedRecord ? [refreshedRecord] : null;
                      }
                      if (!refreshedDayRows.length) return null;
                      if (!currentRows?.length) return refreshedDayRows;

                      const refreshedById = new Map(
                        refreshedDayRows
                          .filter((row) => row.id)
                          .map((row) => [String(row.id), row]),
                      );
                      const currentIds = new Set(
                        currentRows
                          .filter((row) => row.id)
                          .map((row) => String(row.id)),
                      );
                      return [
                        ...currentRows.flatMap((row) => {
                          if (!row.id) return [row];
                          const refreshedRow = refreshedById.get(
                            String(row.id),
                          );
                          return refreshedRow ? [refreshedRow] : [];
                        }),
                        ...refreshedDayRows.filter(
                          (row) => row.id && !currentIds.has(String(row.id)),
                        ),
                      ];
                    });
                  }
                } finally {
                  setLoading(false);
                }
              }}
            >
              <div className="grid gap-3" />
            </DialogWindow>
          </React.Suspense>
        ) : null}

        {bisUiEnabled ? (
          <Dialog open={bisPickerOpen} onOpenChange={setBisPickerOpen}>
            <DialogContent className="w-[99vw] max-w-[99vw] sm:max-w-[96vw] lg:max-w-[92vw] xl:max-w-[88vw] 2xl:max-w-[84vw] max-h-[96vh] overflow-y-auto p-6">
              <DialogHeader>
                <DialogTitle>{t.selectBisMaterialsDialogTitle}</DialogTitle>
                <DialogDescription className="text-xs text-muted-foreground">
                  {t.selectBisMaterialsDialogDescription}
                  {bisSendDestination ? (
                    <span className="mt-1 block font-medium text-foreground">BIS · {bisSendDestination}</span>
                  ) : null}
                </DialogDescription>
              </DialogHeader>

              {bisPickerLoading && !constructionBisEnabled ? (
                <div className="flex items-center gap-2 text-sm text-muted-foreground">
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Loading options...
                </div>
              ) : (
                <div className="space-y-6">
                  <div className="rounded-md border bg-muted/30 p-3 text-xs text-muted-foreground">
                    Selected attachments: {selectedAttachmentUrls.length}{" "}
                    (optional)
                  </div>

                  <div className="grid gap-4 lg:grid-cols-3">
                    <div className="rounded-md border p-4 lg:col-span-2">
                      <h3 className="mb-3 text-sm font-semibold">
                        {t.performedWorkDetails}
                      </h3>
                      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
                        <div className="flex flex-col gap-3">
                          <div className="space-y-1">
                            <label className="text-xs font-medium text-foreground">
                              {t.bisEventDate}
                            </label>
                            <Popover>
                              <PopoverTrigger asChild>
                                <Button
                                  type="button"
                                  variant="outline"
                                  className="w-full justify-start text-left font-normal"
                                >
                                  <CalendarIcon className="mr-2 h-4 w-4 text-green-600" />
                                  {bisSubmitDate
                                    ? bisSubmitDate.toLocaleDateString(
                                        dateLocale,
                                      )
                                    : t.pickBisEventDate}
                                </Button>
                              </PopoverTrigger>
                              <PopoverContent
                                className="w-auto p-0"
                                align="start"
                              >
                                <Calendar
                                  mode="single"
                                  selected={bisSubmitDate || undefined}
                                  onSelect={(value) => {
                                    setBisSubmitDate(value ?? null);
                                    if (value && bisSubmitDateTo) {
                                      const start = new Date(value);
                                      start.setHours(0, 0, 0, 0);
                                      const end = new Date(bisSubmitDateTo);
                                      end.setHours(0, 0, 0, 0);
                                      if (end <= start) {
                                        setBisSubmitDateTo(null);
                                      }
                                    }
                                  }}
                                  className="bg-green-50/40"
                                  initialFocus
                                />
                              </PopoverContent>
                            </Popover>
                          </div>
                          <div className="flex items-center gap-2">
                            <Checkbox
                              id="bis-multiple-day-job"
                              checked={bisMultipleDayJob}
                              onCheckedChange={(checked) => {
                                const enabled = checked === true;
                                setBisMultipleDayJob(enabled);
                                if (!enabled) {
                                  setBisSubmitDateTo(null);
                                }
                              }}
                            />
                            <label
                              htmlFor="bis-multiple-day-job"
                              className="cursor-pointer text-xs font-medium text-foreground"
                            >
                              {t.multipleDayJob}
                            </label>
                          </div>
                          <div className="space-y-1">
                            <label
                              className={cn(
                                "text-xs font-medium",
                                bisMultipleDayJob
                                  ? "text-foreground"
                                  : "text-muted-foreground",
                              )}
                            >
                              {t.bisEventDateTo}
                            </label>
                            <Popover>
                              <PopoverTrigger asChild>
                                <Button
                                  type="button"
                                  variant="outline"
                                  disabled={!bisMultipleDayJob}
                                  className="w-full justify-start text-left font-normal disabled:cursor-not-allowed disabled:opacity-60"
                                >
                                  <CalendarIcon className="mr-2 h-4 w-4 text-green-600" />
                                  {bisSubmitDateTo
                                    ? bisSubmitDateTo.toLocaleDateString(
                                        dateLocale,
                                      )
                                    : t.pickBisEventDateTo}
                                </Button>
                              </PopoverTrigger>
                              <PopoverContent
                                className="w-auto p-0"
                                align="start"
                              >
                                <Calendar
                                  mode="single"
                                  selected={bisSubmitDateTo || undefined}
                                  onSelect={(value) =>
                                    setBisSubmitDateTo(value ?? null)
                                  }
                                  disabled={(date) => {
                                    if (!bisMultipleDayJob) return true;
                                    if (!bisSubmitDate) return false;
                                    const start = new Date(bisSubmitDate);
                                    start.setHours(0, 0, 0, 0);
                                    const candidate = new Date(date);
                                    candidate.setHours(0, 0, 0, 0);
                                    return candidate <= start;
                                  }}
                                  className="bg-green-50/40"
                                  initialFocus
                                />
                              </PopoverContent>
                            </Popover>
                          </div>
                        </div>
                        <div className="space-y-1">
                          <label className="text-xs font-medium text-foreground">
                            {t.worksDescription}
                          </label>
                          <Textarea
                            key={`works-${bisInputResetKey}`}
                            defaultValue={bisSubmitWorksRef.current}
                            onChange={(event) => {
                              const truncatedValue = event.target.value.slice(
                                0,
                                200,
                              );
                              if (event.target.value !== truncatedValue) {
                                event.target.value = truncatedValue;
                              }
                              bisSubmitWorksRef.current = truncatedValue;
                            }}
                            placeholder="Describe works sent to BIS"
                            rows={3}
                            readOnly={prodevBisReview}
                            maxLength={200}
                            className="min-h-[84px]"
                          />
                          <p className="text-[11px] text-muted-foreground">
                            {t.worksDescriptionLimit}
                          </p>
                        </div>
                        <div className="space-y-1">
                          <label className="text-xs font-medium text-foreground">
                            Amount{" "}
                            {bisQuantityUnit ? `(${bisQuantityUnit})` : ""}
                          </label>
                          <Input
                            key={`amount-${bisInputResetKey}`}
                            type="text"
                            inputMode="decimal"
                            value={bisSubmitAmount}
                            onChange={(event) => {
                              setBisSubmitAmount(event.target.value);
                            }}
                            placeholder="Enter amount"
                          />
                        </div>
                        <div className="space-y-1">
                          <label className="text-xs font-medium text-foreground">
                            {t.bisMeasurementUnit}
                          </label>
                          <Select
                            value={bisEstimateMeasurement?.id ?? bisSubmitMeasurement}
                            onValueChange={(value) => {
                              applyBisQuantityUnit(bisMeasurementOptions.find(item => item.id === value)?.name);
                              setBisSubmitMeasurement(value);
                            }}
                            disabled={
                              !!bisEstimateMeasurement ||
                              (constructionBisEnabled && !bisSendOptions.measurements.data)
                            }
                          >
                            <SelectTrigger>
                              <SelectValue placeholder="Select measurement" />
                            </SelectTrigger>
                            <SelectContent>
                              {bisEstimateMeasurement &&
                              !bisMeasurementOptions.includes(bisEstimateMeasurement) ? (
                                <SelectItem value={bisEstimateMeasurement.id}>
                                  {bisEstimateMeasurement.name}
                                </SelectItem>
                              ) : null}
                              {bisMeasurementOptions.map((option) => (
                                <SelectItem key={option.id} value={option.id}>
                                  {option.name}
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                          {constructionBisEnabled ? <BisOptionsStatus resource={bisSendOptions.measurements} /> : null}
                        </div>
                        <div className="space-y-1 xl:col-span-2">
                          <label className="text-xs font-medium text-foreground">
                            Responsible person
                          </label>
                          <Select
                            value={selectedBisResponsiblePersonKey}
                            onValueChange={setSelectedBisResponsiblePersonKey}
                            disabled={constructionBisEnabled && !bisSendOptions.responsiblePeople.data}
                          >
                            <SelectTrigger>
                              <SelectValue placeholder="Select responsible person" />
                            </SelectTrigger>
                            <SelectContent>
                              {bisResponsiblePersonOptions.map((person) => {
                                const key = `${person.responsiblePersonId}:${person.responsiblePersonType}`;
                                const roleLabel = person.role
                                  ? ` (${person.role})`
                                  : "";
                                return (
                                  <SelectItem key={key} value={key}>
                                    {(person.fullName ||
                                      `Person #${person.personId ?? "?"}`) +
                                      roleLabel}
                                  </SelectItem>
                                );
                              })}
                            </SelectContent>
                          </Select>
                          {constructionBisEnabled ? <BisOptionsStatus resource={bisSendOptions.responsiblePeople} /> : null}
                          {constructionBisEnabled && bisSendOptions.responsiblePeople.data?.length === 0 ? <p role="alert" className="text-xs text-destructive">BIS lietā nav pieejamu atbildīgo personu.</p> : null}
                        </div>
                      </div>
                    </div>
                    {constructionBisTools && !fimaDiary ? (
                      <BisDiaryReferenceFields
                        references={bisReferences}
                        documentIds={bisProjectDocumentIds}
                        estimateId={bisEstimatePositionId}
                        onDocumentsChange={setBisProjectDocumentIds}
                        onEstimateChange={handleBisEstimateChange}
                        disabled={bisSendingRowId !== null}
                      />
                    ) : null}
                    <div className="rounded-md border p-4">
                      <h3 className="mb-2 text-sm font-semibold">
                        {t.attachments}
                      </h3>
                      <p className="text-xs text-muted-foreground">
                        {t.attachmentsOptionalHelp}
                      </p>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        className="mt-3 w-full"
                        onClick={() => setAttachmentGalleryOpen(true)}
                      >
                        {t.addManageAttachments}
                      </Button>
                      {constructionBisEnabled ? <BisOptionsStatus resource={bisSendOptions.attachments} /> : null}
                    </div>
                  </div>

                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="text-sm font-semibold">{t.materialsFromCurrentBisCase}</h3>
                      {constructionBisEnabled ? <Button type="button" size="sm" variant="ghost" disabled={bisSendOptions.materials.loading} onClick={() => void bisSendOptions.materials.refresh()}>Atjaunot materiālus</Button> : null}
                    </div>
                    {constructionBisEnabled ? <BisOptionsStatus resource={bisSendOptions.materials} /> : null}
                    <div className="max-h-[52vh] overflow-y-auto rounded-md border">
                      {bisMaterialOptions.length === 0 ? (
                        <p className="p-3 text-xs text-muted-foreground">
                          {constructionBisEnabled && (bisSendOptions.materials.loading || bisSendOptions.materials.error) ? "Varat aizpildīt pārējo formu. Materiālus nav obligāti pievienot." : t.noBisMaterialsAvailable}
                        </p>
                      ) : (
                        <table className="w-full text-sm">
                          <thead className="bg-muted/50 text-xs text-muted-foreground">
                            <tr>
                              <th className="px-3 py-2 text-left font-medium">
                                {t.material}
                              </th>
                              <th className="px-3 py-2 text-left font-medium">
                                {t.unit}
                              </th>
                              <th className="px-3 py-2 text-right font-medium">
                                {t.total}
                              </th>
                              <th className="px-3 py-2 text-right font-medium">
                                {t.used}
                              </th>
                              <th className="px-3 py-2 text-right font-medium">
                                {t.available}
                              </th>
                              <th className="px-3 py-2 text-right font-medium">
                                {t.sendQty}
                              </th>
                            </tr>
                          </thead>
                          <tbody>
                            {bisMaterialOptions.map((material) => (
                              <tr key={material.id} className="border-t">
                                <td className="px-3 py-2 align-top">
                                  <div className="font-medium">
                                    {material.label}
                                  </div>
                                </td>
                                <td className="px-3 py-2">
                                  {material.measurementUnit || "—"}
                                </td>
                                <td className="px-3 py-2 text-right">
                                  {material.deliveredQuantity ?? "—"}
                                </td>
                                <td className="px-3 py-2 text-right">
                                  {material.usedQuantity ?? "—"}
                                </td>
                                <td className="px-3 py-2 text-right font-semibold">
                                  {material.availableQuantity}{" "}
                                  {material.measurementUnit || ""}
                                </td>
                                <td className="px-3 py-2 text-right">
                                  <Input
                                    key={`${bisInputResetKey}:${material.id}`}
                                    type="text"
                                    inputMode="decimal"
                                    className="ml-auto w-28"
                                    defaultValue={
                                      materialQuantitiesRef.current[
                                        material.id
                                      ] ?? ""
                                    }
                                    onChange={(e) => {
                                      const rawValue = e.target.value.replace(
                                        ",",
                                        ".",
                                      );
                                      if (!/^\d*\.?\d*$/.test(rawValue)) return;
                                      materialQuantitiesRef.current[
                                        material.id
                                      ] = rawValue;
                                    }}
                                  />
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      )}
                    </div>
                  </div>

                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="text-sm font-semibold">
                        {t.selectedGalleryAttachments}
                      </h3>
                    </div>

                    {selectedAttachmentUrls.length === 0 ? (
                      <p className="text-xs text-muted-foreground">
                        {t.noAttachmentsSelected}
                      </p>
                    ) : (
                      <div className="max-h-56 overflow-y-auto rounded-md border p-2">
                        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-6">
                          {selectedAttachmentUrls.map((url) => (
                            <div
                              key={url}
                              className="relative overflow-hidden rounded border"
                            >
                              <img
                                src={url}
                                alt="Selected attachment"
                                className="h-24 w-full object-cover"
                              />
                              <button
                                type="button"
                                onClick={() => toggleAttachment(url, false)}
                                className="absolute right-1 top-1 rounded bg-black/70 px-1 text-[10px] text-white"
                              >
                                {t.remove}
                              </button>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>

                  <div className="flex justify-end gap-2">
                    <Button
                      variant="outline"
                      onClick={() => setBisPickerOpen(false)}
                    >
                      {t.cancel}
                    </Button>
                    <Button
                      onClick={handleSendRowToBis}
                      disabled={
                        Boolean(
                          selectedRowForBis?.id &&
                          bisSendingRowId === selectedRowForBis.id,
                        ) ||
                        (bisParsedAmount === null || !Number.isFinite(bisParsedAmount) || bisParsedAmount <= 0) ||
                        (constructionBisEnabled && !bisEstimateMeasurement && !bisSubmitMeasurement) ||
                        (constructionBisEnabled && (!bisSendOptions.measurements.data?.length || !bisSendOptions.responsiblePeople.data?.length || !selectedBisResponsiblePersonKey)) ||
                        (bisMultipleDayJob && !bisSubmitDateTo)
                      }
                    >
                      {selectedRowForBis?.id &&
                      bisSendingRowId === selectedRowForBis.id ? (
                        <>
                          <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                          {t.sending}
                        </>
                      ) : (
                        t.sendToBis
                      )}
                    </Button>
                  </div>
                </div>
              )}
            </DialogContent>
          </Dialog>
        ) : null}

        <Dialog
          open={approverDialogOpen}
          onOpenChange={(open) => {
            setApproverDialogOpen(open);
            if (!open) {
              setApprovalRow(null);
              setApproverOptions([]);
              setSelectedApproverKeys([]);
            }
          }}
        >
          <DialogContent className="max-w-xl">
            <DialogHeader>
              <DialogTitle>{t.sendSiteDiaryForApprovalTitle}</DialogTitle>
              <DialogDescription className="text-sm text-muted-foreground">
                {t.sendSiteDiaryForApprovalDescription}
              </DialogDescription>
            </DialogHeader>

            <div className="max-h-80 space-y-3 overflow-y-auto pr-1">
              {approverOptions.length === 0 ? (
                <p className="text-sm text-muted-foreground">
                  No BIS approvers returned for this record.
                </p>
              ) : (
                approverOptions.map((approver) => {
                  const key = approverKey(approver);
                  const checked = selectedApproverKeys.includes(key);
                  return (
                    <label
                      key={key}
                      className="flex items-start gap-3 rounded-lg border p-3"
                    >
                      <Checkbox
                        checked={checked}
                        onCheckedChange={(value) =>
                          setSelectedApproverKeys((current) =>
                            value
                              ? [...current, key]
                              : current.filter((item) => item !== key),
                          )
                        }
                      />
                      <div className="space-y-1 text-sm">
                        <p className="font-medium">
                          {approver.name || "Unnamed approver"}
                        </p>
                        <p className="text-xs text-muted-foreground">
                          Member ID: {approver.memberId} • Level:{" "}
                          {approver.level ?? "—"}
                        </p>
                      </div>
                    </label>
                  );
                })
              )}
            </div>

            <div className="flex justify-end gap-2">
              <Button
                variant="outline"
                onClick={() => setApproverDialogOpen(false)}
              >
                Cancel
              </Button>
              <Button
                onClick={submitApproval}
                disabled={approvalLoading || selectedApproverKeys.length === 0}
              >
                {approvalLoading ? (
                  <>
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                    {t.sending}
                  </>
                ) : (
                  t.sendForApproval
                )}
              </Button>
            </div>
          </DialogContent>
        </Dialog>

        <Dialog open={copyDialogOpen} onOpenChange={setCopyDialogOpen}>
          <DialogContent className="max-w-md">
            <DialogHeader>
              <DialogTitle>Copy record to another date</DialogTitle>
              <DialogDescription className="text-sm text-muted-foreground">
                This creates a local copy only. If the original was sent to BIS,
                copied record must be sent again.
              </DialogDescription>
            </DialogHeader>

            <div className="space-y-3">
              <label className="text-sm font-medium">{t.targetDate}</label>
              <Calendar
                mode="single"
                selected={copyTargetDate || undefined}
                onSelect={(value) => setCopyTargetDate(value ?? null)}
              />
            </div>

            <div className="flex justify-end gap-2">
              <Button
                variant="outline"
                onClick={() => setCopyDialogOpen(false)}
              >
                Cancel
              </Button>
              <Button
                onClick={handleCopyRecord}
                disabled={!copyTargetDate || copyLoading}
              >
                {copyLoading ? (
                  <>
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                    Copying...
                  </>
                ) : (
                  "Copy record"
                )}
              </Button>
            </div>
          </DialogContent>
        </Dialog>

        <Dialog
          open={projectCopyDialogOpen}
          onOpenChange={setProjectCopyDialogOpen}
        >
          <DialogContent className="max-w-md">
            <DialogHeader>
              <DialogTitle>{t.copyToProject}</DialogTitle>
              <DialogDescription className="text-sm text-muted-foreground">
                {t.copyToProject} ({selectedRecordIds.size})
              </DialogDescription>
            </DialogHeader>

            <div className="space-y-2">
              <label className="text-sm font-medium">
                {t.selectTargetProject}
              </label>
              {projectCopyTargetsLoading ? (
                <div className="inline-flex items-center gap-1 text-sm text-muted-foreground">
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  {t.loadingProjects}
                </div>
              ) : (
                <Select
                  value={projectCopyTargetId}
                  onValueChange={setProjectCopyTargetId}
                  disabled={projectCopyLoading}
                >
                  <SelectTrigger className="h-9 w-full">
                    <SelectValue placeholder={t.selectTargetProject} />
                  </SelectTrigger>
                  <SelectContent>
                    {projectCopyTargets.map((target) => (
                      <SelectItem key={target.id} value={target.id}>
                        {formatProjectCopyTargetLabel(target)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
            </div>

            <div className="flex justify-end gap-2">
              <Button
                variant="outline"
                onClick={() => setProjectCopyDialogOpen(false)}
                disabled={projectCopyLoading}
              >
                Cancel
              </Button>
              <Button
                onClick={handleCopySelectedRecordsToProject}
                disabled={
                  selectedRecordIds.size === 0 ||
                  !projectCopyTargetId ||
                  projectCopyLoading ||
                  projectCopyTargetsLoading
                }
              >
                {projectCopyLoading ? (
                  <>
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                    {t.copyingToProject}
                  </>
                ) : (
                  <>
                    <Copy className="mr-2 h-4 w-4" />
                    {t.copyToProject}
                  </>
                )}
              </Button>
            </div>
          </DialogContent>
        </Dialog>

        <Dialog
          open={attachmentGalleryOpen}
          onOpenChange={setAttachmentGalleryOpen}
        >
          <DialogContent className="w-[98vw] max-w-[98vw] lg:max-w-7xl max-h-[94vh] overflow-y-auto">
            <DialogHeader>
              <DialogTitle>{t.selectAttachmentsFromGalleryTitle}</DialogTitle>
              <DialogDescription className="sr-only">
                Select photos from the project gallery as BIS attachments.
              </DialogDescription>
            </DialogHeader>

            {constructionBisEnabled ? <BisOptionsStatus resource={bisSendOptions.attachments} /> : null}
            {galleryAttachmentOptions.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                {t.noGalleryPhotos}
              </p>
            ) : (
              <div className="space-y-3">
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-5">
                  {pagedGalleryAttachments.map((attachment) => {
                    const checked = selectedAttachmentUrls.includes(
                      attachment.url,
                    );
                    return (
                      <label
                        key={attachment.id}
                        className={cn(
                          "cursor-pointer overflow-hidden rounded-md border",
                          checked ? "ring-2 ring-green-600" : "",
                        )}
                      >
                        <div className="relative">
                          <img
                            src={attachment.url}
                            alt={attachment.comment || "Gallery photo"}
                            className="h-40 w-full object-cover"
                          />
                          <div className="absolute left-2 top-2 rounded bg-black/70 p-1">
                            <Checkbox
                              checked={checked}
                              onCheckedChange={(value) =>
                                toggleAttachment(attachment.url, Boolean(value))
                              }
                            />
                          </div>
                        </div>
                        <div className="p-2 text-[11px] text-muted-foreground">
                          {attachment.date
                            ? new Date(attachment.date).toLocaleDateString(
                                dateLocale,
                              )
                            : ""}
                        </div>
                      </label>
                    );
                  })}
                </div>

                <div className="flex items-center justify-between rounded border bg-muted/20 px-3 py-2 text-xs">
                  <span>
                    Page {galleryAttachmentPage} of {galleryTotalPages} •{" "}
                    {sortedGalleryAttachmentOptions.length} photos
                  </span>
                  <div className="flex gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={galleryAttachmentPage <= 1}
                      onClick={() =>
                        setGalleryAttachmentPage((prev) =>
                          Math.max(1, prev - 1),
                        )
                      }
                    >
                      {t.previous}
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={galleryAttachmentPage >= galleryTotalPages}
                      onClick={() =>
                        setGalleryAttachmentPage((prev) =>
                          Math.min(galleryTotalPages, prev + 1),
                        )
                      }
                    >
                      {t.next}
                    </Button>
                  </div>
                </div>
              </div>
            )}

            <div className="flex justify-end">
              <Button
                type="button"
                onClick={() => setAttachmentGalleryOpen(false)}
              >
                {t.done}
              </Button>
            </div>
          </DialogContent>
        </Dialog>

        {ztc.dialogs}

        {/* Photos dialog with ImageGallery */}
        <Dialog open={photosDialogOpen} onOpenChange={setPhotosDialogOpen}>
          <DialogContent className="w-[95vw] max-w-[95vw] sm:w-[90vw] sm:max-w-[90vw] lg:max-w-[1200px] max-h-[90vh]">
            <DialogHeader>
              <DialogTitle className="text-base sm:text-lg">
                Photos & audio –{" "}
                {photosDate
                  ? photosDate.toLocaleDateString(dateLocale, {
                      year: "numeric",
                      month: "long",
                      day: "numeric",
                    })
                  : t.noDateSelected}
              </DialogTitle>
              <DialogDescription className="sr-only">
                View photos and audio connected with this site diary day.
              </DialogDescription>
            </DialogHeader>
            <ImageGallery
              preloadAll={!isZtcFlow && !constructionClientDiary}
              date={photosDate}
              siteId={siteId}
              className="h-[70vh]"
              organizationLanguage={organizationLanguage}
              onMediaChanged={async () => {
                if (sbStommeReview && siteId) sbStommeCache.gallery.invalidate(siteId);
                await refreshRowsWithBisSync({ skipSync: true });
              }}
            />
          </DialogContent>
        </Dialog>

        <Dialog open={weatherDialogOpen} onOpenChange={(open) => {
          if (!open) weatherRequest.current++;
          setWeatherDialogOpen(open);
        }}>
          <DialogContent className="max-w-3xl">
            <DialogHeader>
              <DialogTitle>
                {t.weatherFor}{" "}
                {weatherDate
                  ? weatherDate.toLocaleDateString(dateLocale, {
                      day: "2-digit",
                      month: "short",
                      year: "numeric",
                    })
                  : t.noDateSelected}
              </DialogTitle>
              <DialogDescription className="sr-only">
                Weather details for the selected site diary day.
              </DialogDescription>
            </DialogHeader>

            {weatherLoading ? (
              <div className="inline-flex items-center gap-2 text-sm text-muted-foreground">
                <Loader2 className="h-4 w-4 animate-spin" />
                {t.weatherLoading}
              </div>
            ) : weatherError ? (
              <div className="rounded-md border border-destructive/40 bg-destructive/5 p-4 text-sm text-destructive">
                {weatherError}
              </div>
            ) : weatherHours.length === 0 ? (
              <div className="rounded-md border border-dashed p-4 text-sm text-muted-foreground">
                {t.weatherNoDataForDay}
              </div>
            ) : (
              <div className="space-y-3">
                {weatherLocation ? (
                  <p className="text-xs text-muted-foreground">
                    {weatherLocation.address ?? `${weatherLocation.latitude.toFixed(6)}, ${weatherLocation.longitude.toFixed(6)}`}
                    {" · "}
                    <a href="https://open-meteo.com/" target="_blank" rel="noreferrer" className="underline underline-offset-2">
                      Open-Meteo
                    </a>
                    {weatherLocation.addressFromRegistry && (
                      <>
                        {" · "}
                        <a href="https://data.gov.lv/dati/dataset/varis-atvertie-dati" target="_blank" rel="noreferrer" className="underline underline-offset-2">
                          Valsts zemes dienests
                        </a>
                      </>
                    )}
                  </p>
                ) : null}

                <div className="rounded-md border p-3">
                  <p className="mb-2 text-sm font-medium">
                    {t.weather} • {t.weatherTemperature} / {t.weatherWind}
                  </p>
                  <div className="h-56 w-full">
                    <React.Suspense
                      fallback={<Skeleton className="h-full w-full" />}
                    >
                      <SiteDiaryWeatherChart
                        hours={weatherHours}
                        temperatureLabel={t.weatherTemperature}
                        windLabel={t.weatherWind}
                      />
                    </React.Suspense>
                  </div>
                </div>

                <div className="max-h-[420px] overflow-auto rounded-md border">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>{t.weatherHour}</TableHead>
                        <TableHead>{t.weatherTemperature}</TableHead>
                        <TableHead>{t.weatherWind}</TableHead>
                        <TableHead>{t.weatherPrecipitation}</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {weatherHours.map((h, index) => (
                        <TableRow key={h.hour * 100 + index}>
                          <TableCell>
                            {String(h.hour).padStart(2, "0")}:00
                          </TableCell>
                          <TableCell>{h.temperatureC ?? "—"}</TableCell>
                          <TableCell>{h.windSpeedMs ?? "—"}</TableCell>
                          <TableCell>{h.precipitationMm ?? "—"}</TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              </div>
            )}
          </DialogContent>
        </Dialog>
      </div>
      </DiaryPhotoUploadProvider>
    </TooltipProvider>
  );
}
