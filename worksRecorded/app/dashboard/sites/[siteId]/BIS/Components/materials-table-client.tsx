"use client"

import {
  ArrowDown,
  ArrowRightLeft,
  ArrowUp,
  ArrowUpDown,
  CalendarIcon,
  CameraOff,
  ChevronDown,
  Download,
  Filter,
  Loader2,
  MoreHorizontal,
  RefreshCw,
  Search,
  X,
} from "lucide-react"
import { useSearchParams } from "next/navigation"
import * as React from "react"
import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts"
import { toast } from "sonner"
import { useWorkspaceActive } from "@/components/projects/WorkspaceActivity"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Calendar } from "@/components/ui/calendar"
import { Checkbox } from "@/components/ui/checkbox"
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { Input } from "@/components/ui/input"
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover"
import { SourceDocumentPreview } from "@/components/ui/SourceDocumentPreview"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import {
  DefaultConstructionForma2AssignmentSelect,
  type Forma2MaterialPositionOption,
} from "@/flows/default-construction/frontend/DefaultConstructionForma2AssignmentSelect"
import { DefaultConstructionForma2InvoicePreview } from "@/flows/default-construction/frontend/DefaultConstructionForma2InvoicePreview"
import { DefaultConstructionForma2MaterialRulesDialog } from "@/flows/default-construction/frontend/DefaultConstructionForma2MaterialRulesDialog"
import { DefaultConstructionForma2SplitEditor } from "@/flows/default-construction/frontend/DefaultConstructionForma2SplitEditor"
import { DiaryFeedbackBrain } from "@/flows/default-construction/frontend/DiaryFeedbackBrain"
import { ManualWarehouseMaterial } from "@/flows/default-construction/frontend/ManualWarehouseMaterial"
import { queryClientWarehouseMaterials } from "@/lib/bis/warehouse-client-query"
import {
  getWarehouseForma2PositionLabel,
  type WarehouseForma2Sort,
} from "@/lib/bis/warehouse-forma2-sort"
import {
  buildClientWarehouseInvoicePage,
  getClientWarehouseInvoiceRows,
} from "@/lib/bis/warehouse-invoice-client"
import {
  getWarehousePhotoChanges,
  getWarehouseSupplierNames,
  normalizeWarehouseSupplierName,
  type WarehouseMaterialDetails,
  type WarehousePhotoEdit,
} from "@/lib/bis/warehouse-material-details"
import type {
  WarehouseMaterialQueryInput as DatabaseWarehouseMaterialQueryInput,
  WarehouseMaterialSort as DatabaseWarehouseMaterialSort,
} from "@/lib/bis/warehouse-material-query"
import { createWarehousePageCache, warehousePageKey } from "@/lib/bis/warehouse-page-cache"
import { WAREHOUSE_SUPPLIER_FILTER_MISSING } from "@/lib/bis/warehouse-supplier-filter"
import { getToastMessages, getWarehouseUiMessages, normalizeOrganizationLanguage } from "@/lib/dashboard-i18n"
import { UploadButton } from "@/lib/utils/UploadthingsComponents"
import { getUploadThingFileUrl } from "@/lib/utils/uploadthing-file-url"
import type {
  WarehouseInvoiceLocator,
} from "@/server/actions/warehouse-invoice-view-actions"
import MaterialConfigSelect, {
  type MaterialCategory,
  NO_MATCH_VALUE,
} from "./material-config-select"
import { WarehouseInvoiceView } from "./warehouse-invoice-view"

const MAX_MATERIAL_NAME_LENGTH = 120
const MAX_MEASUREMENT_UNIT_LENGTH = 20
const MAX_QUANTITY = 1_000_000
const MAX_COST = 10_000_000
const CONFIG_FILTER_CONFIGURED = "__configured__"
const CONFIG_FILTER_UNCONFIGURED = "__unconfigured__"

type BisApprover = {
  memberId: string
  memberType: string | null
  level: number | null
  name: string | null
  status: string | null
}

type MaterialAttachment = {
  name: string
  mimeType: string
  base64Data?: string
  fileUrl?: string
}

type DraftMaterialAttachment = MaterialAttachment & {
  id: string
}

type MaterialRow = {
  id: string
  name: string | null
  quantity: number | null
  categoryId: string | null
  categoryName: string | null
  measurementUnitId: string | null
  measurementUnit: string | null
  cost: number | null
  invoiceNr: string | null
  invoiceDate: Date | null
  materialDate: Date | null
  supplierName: string | null
  importBatchId: string | null
  sourcePhoto: string | null
  declarationAttachment?: unknown
  agreementAttachment?: unknown
  BISId: string | null
  bisStatus: string | null
  createdAt: Date
  bisApprovers: BisApprover[]
  forma2PositionId?: string | null
  forma2SplitPositionIds?: string[]
  forma2AssignmentMethod?: "manual" | "automatic" | "rule" | null
  forma2AssignmentConfidence?: number | null
}

type WarehouseMaterialSort = DatabaseWarehouseMaterialSort | WarehouseForma2Sort

type WarehouseMaterialQueryInput = {
  page?: number
  pageSize?: number
  search?: string
  invoiceNumber?: string
  supplierName?: string
  status?: "all" | "sent" | "unsent"
  configFilter?: string
  sortBy?: WarehouseMaterialSort
  invoiceDateFrom?: string
  invoiceDateTo?: string
  forma2Assignment?: "all" | "assigned" | "unassigned"
  forma2PositionId?: string
}

type WarehouseSpendInsightEntry = {
  key: string
  label: string
  totalCost: number
  count: number
}

type WarehouseSpendInsights = {
  supplierTotals: WarehouseSpendInsightEntry[]
  monthlyTotals: WarehouseSpendInsightEntry[]
}

type WarehouseMaterialPagination = {
  totalCount: number
  totalCost: number
  page: number
  pageSize: number
  totalPages: number
  spendInsights?: WarehouseSpendInsights
}

type Props = {
  siteId: string
  organizationLanguage?: string | null
  showSpendInsights: boolean
  bisEnabled: boolean
  bisSendOnly?: boolean
  bisSendDestination?: string
  bisBaseUrl: string
  materials: MaterialRow[]
  isDefaultConstructionFlow: boolean
  forma2Enabled: boolean
  forma2PositionOptions: Forma2MaterialPositionOption[]
  materialConfigurations: MaterialCategory[]
  materialMeasures: Array<{ id: string; name: string }>
  materialTypes: Array<{ id: string; name: string }>
  transferTargets: Array<{ id: string; name: string }>
  initialPagination: WarehouseMaterialPagination
  fetchInvoices?: React.ComponentProps<typeof WarehouseInvoiceView>["fetchInvoices"]
  fetchInvoiceRows?: React.ComponentProps<typeof WarehouseInvoiceView>["fetchInvoiceRows"]
  fetchMaterialsPage?: (siteId: string, input: WarehouseMaterialQueryInput) => Promise<WarehouseMaterialPagination & { rows: MaterialRow[] }>
  exportMaterials: (
    siteId: string,
    input: WarehouseMaterialQueryInput,
  ) => Promise<MaterialRow[]>
  sendToBis: (
    siteId: string,
    recordId: string,
    quantity: number,
    construction_material_id: string,
    sourcePhoto?: string,
    materialName?: string,
    materialDate?: Date | null
  ) => Promise<any>
  updateSentRecordInBis: (
    siteId: string,
    bisId: string,
    payload: {
      quantity: number
      constructionMaterialId: string
      materialName?: string | null
      materialDate?: Date | null
      sourcePhoto?: string | null
      declarationAttachment?: MaterialAttachment[]
      agreementAttachment?: MaterialAttachment[]
    }
  ) => Promise<any>
  getPossibleApprovers: (siteId: string, bisId: string) => Promise<BisApprover[]>
  submitToApproval: (
    siteId: string,
    bisId: string,
    approvers: Array<{
      memberId: string
      memberType: string | null
      level: number | null
    }>
  ) => Promise<{ status: string }>
  syncBisRecords: (siteId: string) => Promise<{
    rows: MaterialRow[]
    materialConfigurations: MaterialCategory[]
    materialMeasures: Array<{ id: string; name: string }>
    materialTypes: Array<{ id: string; name: string }>
  }>
  updateMaterialConfiguration: (
    recordId: string,
    config: {
      categoryId: string
      categoryName: string
      measurementUnitId: string
      measurementUnit: string
    }
  ) => Promise<{ success: boolean }>
  updateMaterialAttachments: (
    recordId: string,
    payload: {
      declarationAttachment?: MaterialAttachment[]
      agreementAttachment?: MaterialAttachment[]
      sourcePhoto?: string | null
    },
  ) => Promise<{ success: boolean }>
  createMaterialConfiguration: (
    siteId: string,
    payload: {
      materialKind: string
      materialType: string
      manufacturer: string
      measurement: string
      attachments: Array<{
        name: string
        mimeType: string
        base64Data?: string
        fileUrl?: string
      }>
    },
  ) => Promise<{
    success: true
    category: MaterialCategory
  }>
  updateMaterialDate: (
    recordId: string,
    materialDate: Date | null
  ) => Promise<{ success: boolean }>
  updateQuantity: (
    recordId: string,
    quantity: number | null,
  ) => Promise<{ success: boolean }>
  updateMaterialDetails: (
    recordId: string,
    payload: WarehouseMaterialDetails,
    photoEdit?: WarehousePhotoEdit,
  ) => Promise<{ success: boolean; relatedPhotoUpdatedCount?: number }>
  getSourcePhotoPositionCount: (
    siteId: string,
    recordId: string,
  ) => Promise<{ positionCount: number }>
  fetchSupplierNames?: (siteId: string) => Promise<string[]>
  attachCertificate: (
    siteId: string,
    materialConfigurationId: string,
    payload: {
      name: string
      mimeType: string
      base64Data: string
      code?: "compliance" | "agreement"
    },
  ) => Promise<{ success: boolean }>
  copyMaterialRecord: (siteId: string, recordId: string) => Promise<{ success: true; material: MaterialRow }>
  deleteRecords: (siteId: string, recordIds: string[]) => Promise<{ deletedIds: string[] }>
  moveRecordsToProject: (input: {
    sourceSiteId: string
    targetSiteId: string
    recordIds: string[]
  }) => Promise<{ count: number; movedIds: string[]; targetSiteId: string }>
}

function formatDate(value: Date | null) {
  if (!value) return "—"
  return new Intl.DateTimeFormat("en-GB").format(new Date(value))
}

function getInvoiceNumberOptions(rows: MaterialRow[]) {
  return Array.from(
    new Set(
      rows
        .map((row) => row.invoiceNr?.trim())
        .filter((value): value is string => Boolean(value)),
    ),
  )
}

function getSupplierOptions(insights?: WarehouseSpendInsights) {
  return (insights?.supplierTotals ?? [])
    .map((supplier) => supplier.label.trim())
    .filter(Boolean)
}

function WarehouseSupplierDropdown({
  label,
  options,
  status,
  missingLabel,
  onSelect,
}: {
  label: string
  options: string[]
  status?: string
  missingLabel?: string
  onSelect: (supplier: string) => void
}) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          aria-label={label}
          className="absolute right-0.5 top-1/2 size-7 -translate-y-1/2 text-muted-foreground"
        >
          <ChevronDown className="size-4" aria-hidden="true" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="end"
        className="max-h-[min(16rem,var(--radix-dropdown-menu-content-available-height))] max-w-[calc(100vw-2rem)] min-w-48"
      >
        {missingLabel ? (
          <DropdownMenuItem onSelect={() => onSelect(WAREHOUSE_SUPPLIER_FILTER_MISSING)}>
            {missingLabel}
          </DropdownMenuItem>
        ) : null}
        {options.map((supplier) => (
          <DropdownMenuItem key={supplier} onSelect={() => onSelect(supplier)}>
            {supplier}
          </DropdownMenuItem>
        ))}
        {status ? (
          <output className="block px-2 py-1.5 text-sm text-muted-foreground">{status}</output>
        ) : null}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

function formatMoney(value: number | null) {
  if (value == null) return "—"
  return new Intl.NumberFormat("en-GB", {
    style: "currency",
    currency: "EUR",
    maximumFractionDigits: 2,
  }).format(value)
}

function formatMonthLabel(value: string, language: string) {
  const match = /^(\d{4})-(\d{2})$/.exec(value)
  if (!match) return value

  const year = Number(match[1])
  const month = Number(match[2])
  const date = new Date(Date.UTC(year, month - 1, 1))
  if (Number.isNaN(date.getTime())) return value

  return new Intl.DateTimeFormat(language === "lv" ? "lv-LV" : "en-GB", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  }).format(date)
}

function formatShortMonthLabel(value: string, language: string) {
  const match = /^(\d{4})-(\d{2})$/.exec(value)
  if (!match) return value

  const year = Number(match[1])
  const month = Number(match[2])
  const date = new Date(Date.UTC(year, month - 1, 1))
  if (Number.isNaN(date.getTime())) return value

  return new Intl.DateTimeFormat(language === "lv" ? "lv-LV" : "en-GB", {
    month: "short",
    timeZone: "UTC",
  }).format(date)
}

function getApprovalStateStatus(status: string | null | undefined) {
  const normalizedStatus = (status ?? "").toLowerCase()

  return normalizedStatus === "approved"
    ? "approved"
    : "pending"
}

function toLocalDateInputValue(value: Date | null | undefined) {
  if (!value) return ""
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return ""
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, "0")
  const day = String(date.getDate()).padStart(2, "0")
  return `${year}-${month}-${day}`
}

function normalizeBisErrorMessage(message: string) {
  if (message.includes("Izvēlētajam materiālam nav norādīts neviens atbilstību apliecinošs dokuments")) {
    return "BIS rejected this material because no declaration document is attached. Please attach a certificate to this material configuration and try again."
  }

  return message
}

function isPreviewableImage(file: { mimeType: string; name: string }) {
  const normalizedMime = (file.mimeType || "").toLowerCase()
  if (normalizedMime.startsWith("image/")) return true
  const normalizedName = (file.name || "").toLowerCase()
  return [".png", ".jpg", ".jpeg", ".webp", ".gif"].some((ext) => normalizedName.endsWith(ext))
}

function getAttachmentMimeType(file: { type?: string; name?: string }) {
  if (file.type) return file.type
  if ((file.name || "").toLowerCase().endsWith(".pdf")) return "application/pdf"
  return "application/octet-stream"
}

function toAttachmentDataUrl(file: { mimeType: string; base64Data?: string; fileUrl?: string }) {
  if (file.fileUrl) return file.fileUrl
  return `data:${file.mimeType || "application/octet-stream"};base64,${file.base64Data || ""}`
}

function fileToDataUrl(file: File) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result ?? ""))
    reader.onerror = reject
    reader.readAsDataURL(file)
  })
}

function getExportStatusLabel(row: MaterialRow, messages: ReturnType<typeof getWarehouseUiMessages>) {
  const normalizedStatus = (row.bisStatus ?? "").toLowerCase()

  if (!normalizedStatus) return messages.statusWorksRecorded
  if (normalizedStatus === "draft") return messages.statusBisDraft
  if (normalizedStatus === "approved") return messages.statusBisApproved

  if ([
    "approving",
    "submitted_to_approve",
    "submitted",
    "pending",
    "pending_approval",
    "on_approval",
    "approval_in_progress",
  ].includes(normalizedStatus)) {
    return messages.statusBisPending
  }

  return row.bisStatus ? `BIS ${row.bisStatus}` : messages.statusWorksRecorded
}

function SortableWarehouseHeader({
  label,
  sortBy,
  ascendingSort,
  descendingSort,
  ascendingLabel,
  descendingLabel,
  onSort,
  className,
}: {
  label: string
  sortBy: WarehouseMaterialSort
  ascendingSort: WarehouseMaterialSort
  descendingSort: WarehouseMaterialSort
  ascendingLabel: string
  descendingLabel: string
  onSort: (sort: WarehouseMaterialSort) => void
  className?: string
}) {
  const isAscending = sortBy === ascendingSort
  const isDescending = sortBy === descendingSort
  const nextSort = isAscending ? descendingSort : ascendingSort
  const nextSortLabel = isAscending ? descendingLabel : ascendingLabel
  const SortIcon = isAscending ? ArrowUp : isDescending ? ArrowDown : ArrowUpDown

  return (
    <TableHead className={className}>
      <button
        type="button"
        onClick={() => onSort(nextSort)}
        className={`group flex w-full items-center gap-1.5 text-left font-medium hover:text-foreground ${
          isAscending || isDescending ? "text-foreground" : "text-muted-foreground"
        }`}
        aria-label={`${label}: ${nextSortLabel}`}
        title={`${label}: ${nextSortLabel}`}
      >
        <span>{label}</span>
        <SortIcon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      </button>
    </TableHead>
  )
}

export default function MaterialsTableClient({
  siteId,
  organizationLanguage,
  bisEnabled,
  bisSendOnly = false,
  bisSendDestination,
  bisBaseUrl,
  materials,
  isDefaultConstructionFlow,
  forma2Enabled,
  forma2PositionOptions,
  materialConfigurations,
  materialMeasures,
  materialTypes,
  transferTargets,
  initialPagination,
  exportMaterials,
  fetchMaterialsPage,
  fetchInvoices,
  fetchInvoiceRows,
  showSpendInsights,
  sendToBis,
  updateSentRecordInBis,
  getPossibleApprovers,
  submitToApproval,
  syncBisRecords,
  updateMaterialConfiguration,
  createMaterialConfiguration,
  updateMaterialDate,
  updateQuantity,
  updateMaterialDetails,
  getSourcePhotoPositionCount,
  fetchSupplierNames,
  updateMaterialAttachments,
  attachCertificate,
  copyMaterialRecord,
  deleteRecords,
  moveRecordsToProject,
}: Props) {
  const workspaceActive = useWorkspaceActive()
  const linkedMaterialId = useSearchParams()?.get("materialId")
  const invoiceNumberListId = React.useId()
  const supplierFilterId = React.useId()
  const editSupplierId = React.useId()
  const language = normalizeOrganizationLanguage(organizationLanguage)
  const t = getWarehouseUiMessages(language)
  const toastMessages = getToastMessages(language)
  const getMaterialDisplayName = React.useCallback((row: Pick<MaterialRow, "name" | "invoiceNr">) => {
    const name = row.name?.trim()
    if (name) return name

    const invoiceNr = row.invoiceNr?.trim()
    if (invoiceNr) return t.materialFromInvoice(invoiceNr)

    return t.unnamedMaterial
  }, [t])
  const invoicePages = React.useRef(createWarehousePageCache<Awaited<ReturnType<NonNullable<Props["fetchInvoices"]>>>>())
  const invoiceRows = React.useRef(createWarehousePageCache<Awaited<ReturnType<NonNullable<Props["fetchInvoiceRows"]>>>>())
  const [serverPage, setServerPage] = React.useState(() => ({ ...initialPagination, rows: materials }))
  const shownPageRef = React.useRef(initialPagination.page)
  const pageCache = React.useRef(createWarehousePageCache<WarehouseMaterialPagination & { rows: MaterialRow[] }>())
  const [rows, setRows] = React.useState<MaterialRow[]>(materials)
  const [warehouseView, setWarehouseView] = React.useState<"materials" | "invoices">("materials")
  const [filtersOpen, setFiltersOpen] = React.useState(false)
  const [previewRecordId, setPreviewRecordId] = React.useState<string | null>(null)
  const previewTriggerRef = React.useRef<HTMLButtonElement | null>(null)
  const previewPanelRef = React.useRef<HTMLDivElement | null>(null)
  const previewRow = isDefaultConstructionFlow
    ? rows.find((row) => row.id === previewRecordId && row.sourcePhoto)
    : undefined
  const [configurations, setConfigurations] = React.useState<MaterialCategory[]>(materialConfigurations)
  const [measures, setMeasures] = React.useState<Array<{ id: string; name: string }>>(materialMeasures)
  const [types, setTypes] = React.useState<Array<{ id: string; name: string }>>(materialTypes)
  const [search, setSearch] = React.useState(() => linkedMaterialId?.slice(0, 36) ?? "")
  const [invoiceNumber, setInvoiceNumber] = React.useState("")
  const [invoiceNumberOptions, setInvoiceNumberOptions] = React.useState(() =>
    getInvoiceNumberOptions(materials),
  )
  const [supplierFilter, setSupplierFilter] = React.useState("")
  const [status, setStatus] = React.useState<"all" | "sent" | "unsent">("all")
  const [configFilter, setConfigFilter] = React.useState("all")
  const [invoiceDateFrom, setInvoiceDateFrom] = React.useState("")
  const [invoiceDateTo, setInvoiceDateTo] = React.useState("")
  const [forma2Assignment, setForma2Assignment] = React.useState<
    "all" | "assigned" | "unassigned"
  >("all")
  const [forma2PositionId, setForma2PositionId] = React.useState("all")
  const [sortBy, setSortBy] = React.useState<WarehouseMaterialSort>("default")
  const [page, setPage] = React.useState(initialPagination.page)
  const [pageInput, setPageInput] = React.useState(String(initialPagination.page))
  const unfilteredPageRef = React.useRef(initialPagination.page)
  const [pageSize, setPageSize] = React.useState(initialPagination.pageSize)
  const [tableLoading, setTableLoading] = React.useState(false)
  const loadRequestIdRef = React.useRef(0)
  const [exportLoading, setExportLoading] = React.useState(false)
  const [approverDialogOpen, setApproverDialogOpen] = React.useState(false)
  const [approverDialogRow, setApproverDialogRow] = React.useState<MaterialRow | null>(null)
  const [possibleApprovers, setPossibleApprovers] = React.useState<BisApprover[]>([])
  const [selectedApproverKeys, setSelectedApproverKeys] = React.useState<string[]>([])
  const [approvalLoading, setApprovalLoading] = React.useState(false)
  const [syncLoading, setSyncLoading] = React.useState(false)
  const [selectedRowIds, setSelectedRowIds] = React.useState<string[]>([])
  const [deleteLoading, setDeleteLoading] = React.useState(false)
  const [moveDialogOpen, setMoveDialogOpen] = React.useState(false)
  const [moveTargetId, setMoveTargetId] = React.useState("")
  const [moveLoading, setMoveLoading] = React.useState(false)
  const [invoiceRefreshKey, setInvoiceRefreshKey] = React.useState(0)
  const [copyingRecordId, setCopyingRecordId] = React.useState<string | null>(null)
  const [copyConfirmationRow, setCopyConfirmationRow] = React.useState<MaterialRow | null>(null)
  const [editableRowIds, setEditableRowIds] = React.useState<string[]>([])
  const [pendingEdits, setPendingEdits] = React.useState<Record<string, {
    name?: string | null
    cost?: number | null
    materialDate?: Date | null
    quantity?: number | null
  }>>({})
  const [editModalOpen, setEditModalOpen] = React.useState(false)
  const [editModalMode, setEditModalMode] = React.useState<"edit" | "confirm-send">("edit")
  const [editSaveLoading, setEditSaveLoading] = React.useState(false)
  const editSavePending = React.useRef(false)
  const [applyDatesToSourcePhotoPositions, setApplyDatesToSourcePhotoPositions] = React.useState(false)
  const [applySupplierToSourcePhotoPositions, setApplySupplierToSourcePhotoPositions] = React.useState(false)
  const [sourcePhotoPositionCount, setSourcePhotoPositionCount] = React.useState<number | null>(null)
  const [projectSupplierNames, setProjectSupplierNames] = React.useState<{ siteId: string; names: string[] | null } | null>(null)
  const [includeDeliveryNotePhoto, setIncludeDeliveryNotePhoto] = React.useState(true)
  const [modalSourcePhoto, setModalSourcePhoto] = React.useState<string | null>(null)
  const editRecordIdRef = React.useRef<string | null>(null)
  const editNameRef = React.useRef("")
  const editQuantityRef = React.useRef("")
  const editCostRef = React.useRef("")
  const editUnitRef = React.useRef("")
  const editInvoiceDateRef = React.useRef("")
  const [editDraft, setEditDraft] = React.useState<{
    id: string
    name: string
    quantity: string
    cost: string
    measurementUnit: string
    categoryId: string | null
    categoryName: string | null
    measurementUnitId: string | null
    invoiceDate: Date | null
    materialDate: Date | null
    supplierName: string | null
    declarationAttachment: DraftMaterialAttachment[]
    agreementAttachment: DraftMaterialAttachment[]
  } | null>(null)
  const sendingBisRecordId = editSaveLoading && editModalMode === "confirm-send" ? editDraft?.id : null
  const loadedSupplierNames = projectSupplierNames?.siteId === siteId ? projectSupplierNames.names : undefined
  const supplierOptions = React.useMemo(() => {
    if (!showSpendInsights) return []
    return loadedSupplierNames ?? getWarehouseSupplierNames([
      ...rows.map((row) => row.supplierName),
      ...(fetchSupplierNames ? getSupplierOptions(initialPagination.spendInsights) : []),
    ])
  }, [fetchSupplierNames, initialPagination.spendInsights, loadedSupplierNames, rows, showSpendInsights])
  let supplierStatus: string | undefined
  if (loadedSupplierNames === null) supplierStatus = t.supplierLoadFailed
  else if (fetchSupplierNames && loadedSupplierNames === undefined) supplierStatus = t.loading
  else if (showSpendInsights && supplierOptions.length === 0) supplierStatus = t.noSuppliers
  const supplierControlsVisible = editModalOpen || filtersOpen || !isDefaultConstructionFlow

  React.useEffect(() => {
    if (!supplierControlsVisible || !workspaceActive || !showSpendInsights || !fetchSupplierNames || loadedSupplierNames !== undefined) return
    let active = true
    void fetchSupplierNames(siteId).then((names) => {
      if (active) setProjectSupplierNames({ siteId, names })
    }).catch((error) => {
      if (active) {
        setProjectSupplierNames({ siteId, names: null })
        console.warn("[Warehouse] Supplier suggestions could not be loaded", error)
      }
    })
    return () => { active = false }
  }, [fetchSupplierNames, loadedSupplierNames, showSpendInsights, siteId, supplierControlsVisible, workspaceActive])

  const bisConfigurations = React.useMemo(
    () => configurations.filter((configuration) => configuration.source !== "organization_template"),
    [configurations],
  )
  const organizationTemplateConfigurations = React.useMemo(
    () => configurations.filter((configuration) => configuration.source === "organization_template"),
    [configurations],
  )
  const forma2PositionLabels = React.useMemo(
    () => new Map(
      forma2PositionOptions.map((position) => [
        position.id,
        getWarehouseForma2PositionLabel(position),
      ]),
    ),
    [forma2PositionOptions],
  )
  const warehouseFiltersAreActive = React.useCallback((overrides: {
    search?: string
    invoiceNumber?: string
    supplierName?: string
    status?: "all" | "sent" | "unsent"
    configFilter?: string
    invoiceDateFrom?: string
    invoiceDateTo?: string
    sortBy?: WarehouseMaterialSort
    forma2Assignment?: "all" | "assigned" | "unassigned"
    forma2PositionId?: string
  } = {}) => Boolean(
    (overrides.search ?? search).trim() ||
      (overrides.invoiceNumber ?? invoiceNumber).trim() ||
      (overrides.supplierName ?? supplierFilter).trim() ||
      (overrides.status ?? status) !== "all" ||
      (overrides.configFilter ?? configFilter) !== "all" ||
      (overrides.invoiceDateFrom ?? invoiceDateFrom) ||
      (overrides.invoiceDateTo ?? invoiceDateTo) ||
      (overrides.sortBy ?? sortBy) !== "default" ||
      (forma2Enabled && (overrides.forma2Assignment ?? forma2Assignment) !== "all") ||
      (forma2Enabled && (overrides.forma2PositionId ?? forma2PositionId) !== "all"),
  ), [
    configFilter,
    forma2Assignment,
    forma2Enabled,
    forma2PositionId,
    invoiceDateFrom,
    invoiceDateTo,
    invoiceNumber,
    search,
    sortBy,
    status,
    supplierFilter,
  ])
  const filtersActive = warehouseFiltersAreActive()
  const updatePageForFilterChange = React.useCallback((nextFiltersActive: boolean) => {
    if (!filtersActive && nextFiltersActive) unfilteredPageRef.current = page
    const nextPage = nextFiltersActive ? 1 : unfilteredPageRef.current
    setPage(nextPage)
    setPageInput(String(nextPage))
  }, [filtersActive, page])
  const resetWarehousePage = React.useCallback(() => {
    setPage(1)
    setPageInput("1")
    if (!filtersActive) unfilteredPageRef.current = 1
  }, [filtersActive])
  const handleWarehouseSort = React.useCallback((nextSort: WarehouseMaterialSort) => {
    setSortBy(nextSort)
    updatePageForFilterChange(warehouseFiltersAreActive({ sortBy: nextSort }))
  }, [updatePageForFilterChange, warehouseFiltersAreActive])

  React.useEffect(() => {
    setRows(materials)
    setServerPage({ ...initialPagination, rows: materials })
    setProjectSupplierNames(null)
    if (!fetchMaterialsPage) setInvoiceRefreshKey((value) => value + 1)
    pageCache.current.clear(); invoicePages.current.clear(); invoiceRows.current.clear()
    pageCache.current.seed(warehousePageKey({ page: initialPagination.page, pageSize: initialPagination.pageSize, search: "", invoiceNumber: "", status: "all", configFilter: "all", sortBy: "default", forma2Assignment: forma2Enabled ? "all" : undefined }), { ...initialPagination, rows: materials })
  }, [materials, initialPagination, forma2Enabled, fetchMaterialsPage])

  React.useEffect(() => {
    if (!invoiceNumber) setInvoiceNumberOptions(getInvoiceNumberOptions(rows))
  }, [invoiceNumber, rows])

  React.useEffect(() => {
    setPage(initialPagination.page)
    setPageInput(String(initialPagination.page))
    unfilteredPageRef.current = initialPagination.page
    setPageSize(initialPagination.pageSize)
  }, [initialPagination, siteId])

  React.useEffect(() => {
    setConfigurations(materialConfigurations)
  }, [materialConfigurations])

  React.useEffect(() => {
    setMeasures(materialMeasures)
  }, [materialMeasures])

  React.useEffect(() => {
    setTypes(materialTypes)
  }, [materialTypes])

  const queryInput = React.useMemo<WarehouseMaterialQueryInput>(() => ({
    page,
    pageSize,
    search,
    invoiceNumber,
    supplierName: supplierFilter || undefined,
    status,
    configFilter,
    sortBy,
    invoiceDateFrom: invoiceDateFrom || undefined,
    invoiceDateTo: invoiceDateTo || undefined,
    forma2Assignment: forma2Enabled ? forma2Assignment : undefined,
    forma2PositionId:
      forma2Enabled && forma2PositionId !== "all" ? forma2PositionId : undefined,
  }), [
    page,
    pageSize,
    search,
    invoiceNumber,
    supplierFilter,
    status,
    configFilter,
    sortBy,
    invoiceDateFrom,
    invoiceDateTo,
    forma2Enabled,
    forma2Assignment,
    forma2PositionId,
  ])

  React.useEffect(() => {
    if (!fetchMaterialsPage || !workspaceActive || warehouseView !== "materials") return
    const requestId = ++loadRequestIdRef.current
    let disposed = false
    setTableLoading(true)
    const timeout = window.setTimeout(() => {
      pageCache.current.read(warehousePageKey(queryInput), () => fetchMaterialsPage(siteId, queryInput))
        .then((result) => {
          if (disposed || requestId !== loadRequestIdRef.current) return
          shownPageRef.current = result.page
          setServerPage(result)
          setRows((current) => { const known = new Map(current.map((row) => [row.id, row])); for (const row of result.rows) if (!known.has(row.id)) known.set(row.id, row); return [...known.values()] })
          setPage(result.page)
          setPageInput(String(result.page))
        })
        .catch(() => { if (!disposed && requestId === loadRequestIdRef.current) { setPage(shownPageRef.current); setPageInput(String(shownPageRef.current)); toast.error(toastMessages.failedLoadMaterials) } })
        .finally(() => { if (!disposed && requestId === loadRequestIdRef.current) setTableLoading(false) })
    }, search.trim() || invoiceNumber.trim() ? 300 : 0)
    return () => { disposed = true; window.clearTimeout(timeout) }
  }, [fetchMaterialsPage, invoiceNumber, queryInput, search, siteId, toastMessages.failedLoadMaterials, warehouseView, workspaceActive])

  const invoiceQueryInput = React.useMemo<DatabaseWarehouseMaterialQueryInput>(() => ({
    search,
    invoiceNumber,
    supplierName: supplierFilter || undefined,
    status,
    configFilter,
    invoiceDateFrom: invoiceDateFrom || undefined,
    invoiceDateTo: invoiceDateTo || undefined,
  }), [
    search,
    invoiceNumber,
    supplierFilter,
    status,
    configFilter,
    invoiceDateFrom,
    invoiceDateTo,
  ])

  React.useEffect(() => {
    if (warehouseView === "invoices") {
      setSelectedRowIds([])
      setPreviewRecordId(null)
    }
  }, [warehouseView])

  const loadWarehousePage = React.useCallback(async (input: WarehouseMaterialQueryInput = queryInput) => {
    const requestId = ++loadRequestIdRef.current
    setTableLoading(true)
    try {
      if (fetchMaterialsPage) {
        pageCache.current.clear(); invoicePages.current.clear(); invoiceRows.current.clear()
        setInvoiceRefreshKey((value) => value + 1)
        const result = await pageCache.current.read(warehousePageKey(input), () => fetchMaterialsPage(siteId, input))
        if (requestId !== loadRequestIdRef.current) return
        shownPageRef.current = result.page
          setServerPage(result)
        setPage(result.page)
        setPageInput(String(result.page))
        setRows(result.rows)
        setSelectedRowIds([])
        return
      }
      const result = await exportMaterials(siteId, {
        ...input,
        page: undefined,
        pageSize: undefined,
        search: undefined,
        invoiceNumber: undefined,
        supplierName: undefined,
        status: "all",
        configFilter: "all",
        invoiceDateFrom: undefined,
        invoiceDateTo: undefined,
        forma2Assignment: "all",
        forma2PositionId: undefined,
        sortBy: "default",
      })
      if (requestId !== loadRequestIdRef.current) return

      setRows(result)
      setInvoiceRefreshKey((value) => value + 1)
      setSelectedRowIds((current) => current.filter((id) => result.some((row) => row.id === id)))
    } catch (error) {
      if (requestId !== loadRequestIdRef.current) return

      console.error("[Warehouse BIS] Failed to load warehouse page", { siteId, input, error })
      toast.error(toastMessages.failedLoadMaterials)
    } finally {
      if (requestId === loadRequestIdRef.current) setTableLoading(false)
    }
  }, [exportMaterials, fetchMaterialsPage, queryInput, siteId, toastMessages.failedLoadMaterials])

  React.useEffect(() => {
    if (!fetchMaterialsPage) return
    const invalidate = (event: Event) => {
      if ((event as CustomEvent<{siteId: string}>).detail?.siteId !== siteId) return
      setProjectSupplierNames(null)
      pageCache.current.clear(); invoicePages.current.clear(); invoiceRows.current.clear()
      setInvoiceRefreshKey((value) => value + 1)
      if (workspaceActive) void loadWarehousePage()
    }
    window.addEventListener("warehouse:invalidated", invalidate)
    return () => window.removeEventListener("warehouse:invalidated", invalidate)
  }, [fetchMaterialsPage, loadWarehousePage, siteId, workspaceActive])

  const approverKey = React.useCallback(
    (approver: BisApprover) =>
      `${approver.memberId}:${approver.memberType ?? ""}:${approver.level ?? ""}`,
    [],
  )

  const defaultApproverKeys = React.useCallback(
    (approvers: BisApprover[]) => {
      const firstPerLevel = new Map<string, string>()

      for (const approver of approvers) {
        const levelKey = String(approver.level ?? "")
        if (!firstPerLevel.has(levelKey)) {
          firstPerLevel.set(levelKey, approverKey(approver))
        }
      }

      return Array.from(firstPerLevel.values())
    },
    [approverKey],
  )

  const handleConfigChange = async (
    recordId: string,
    config: {
      categoryId: string
      categoryName: string
      measurementUnitId: string
      measurementUnit: string
    },
  ) => {
    const previousRows = rows

    setRows((current) =>
      current.map((row) =>
        row.id === recordId
          ? {
              ...row,
              categoryId: config.categoryId,
              categoryName: config.categoryName || null,
              measurementUnitId: config.measurementUnitId || null,
              measurementUnit: config.measurementUnit || null,
            }
          : row,
      ),
    )

    try {
      await updateMaterialConfiguration(recordId, config)
      if (fetchMaterialsPage) void loadWarehousePage()
      return { success: true as const }
    } catch (error) {
      console.error(error)
      setRows(previousRows)
      throw error
    }
  }

  const handleEditDraftConfigChange = async (
    _recordId: string,
    config: {
      categoryId: string
      categoryName: string
      measurementUnitId: string
      measurementUnit: string
    },
  ) => {
    setEditDraft((current) =>
      current
        ? {
            ...current,
            categoryId: config.categoryId,
            categoryName: config.categoryName || null,
            measurementUnitId: config.measurementUnitId || null,
            measurementUnit: config.measurementUnit || current.measurementUnit,
          }
        : current,
    )
    editUnitRef.current = config.measurementUnit || editUnitRef.current
    return { success: true as const }
  }

  const handleCreateMaterialConfiguration = async (
    selectedSiteId: string,
    payload: {
      materialKind: string
      materialType: string
      manufacturer: string
      measurement: string
      attachments: Array<{
        name: string
        mimeType: string
        base64Data?: string
        fileUrl?: string
      }>
    },
  ) => {
    const result = await createMaterialConfiguration(selectedSiteId, payload)

    setConfigurations((current) => {
      if (current.some((item) => item.id === result.category.id)) {
        return current
      }

      return [...current, result.category].sort((a, b) =>
        a.material_kind.localeCompare(b.material_kind),
      )
    })

    return result
  }

  const handleSendToBis = async (
    recordId: string,
    quantity: number,
    categoryId: string,
    sourcePhoto?: string,
    materialName?: string,
    materialDate?: Date | null,
  ) => {
    const result = await sendToBis(siteId, recordId, quantity, categoryId, sourcePhoto, materialName, materialDate)
    if (result?.errors?.length) {
      throw new Error(String(result.errors[0]?.detail || toastMessages.failedSendToBis))
    }
    const bisId = result?.data?.id
    if (!bisId) {
      throw new Error(toastMessages.bisRecordIdUnconfirmed)
    }
    const bisStatus = result?.data?.attributes?.status ?? "draft"

    setRows((current) =>
      current.map((row) =>
        row.id === recordId
          ? {
              ...row,
              BISId: String(bisId),
              bisStatus: String(bisStatus),
              bisApprovers: [],
            }
          : row,
      ),
    )
  }

  const openApproverDialog = async (row: MaterialRow) => {
    if (bisSendOnly || !row.BISId) return

    const approvers = await getPossibleApprovers(siteId, row.BISId)
    setPossibleApprovers(approvers)
    setSelectedApproverKeys(defaultApproverKeys(approvers))
    setApproverDialogRow(row)
    setApproverDialogOpen(true)
  }

  const syncRowsFromBis = async () => {
    console.log("[Warehouse BIS] Refresh from BIS started", { siteId })
    setSyncLoading(true)
    try {
      const {
        rows: syncedRows,
        materialConfigurations: syncedConfigurations,
        materialMeasures: syncedMeasures,
        materialTypes: syncedTypes,
      } = await syncBisRecords(siteId)
      console.log("[Warehouse BIS] Refresh from BIS returned rows", {
        siteId,
        syncedRowCount: syncedRows.length,
        syncedRows: syncedRows.map((row) => ({
          id: row.id,
          BISId: row.BISId,
          bisStatus: row.bisStatus,
        })),
      })
      setConfigurations(syncedConfigurations)
      setMeasures(syncedMeasures)
      setTypes(syncedTypes)
      const syncedMap = new Map(syncedRows.map((row) => [row.id, row]))

      setRows((current) => {
        const nextRows = current.map((row) => syncedMap.get(row.id) ?? row)
        console.log("[Warehouse BIS] Refresh from BIS merged rows", {
          siteId,
          currentRowCount: current.length,
          nextRows: nextRows.map((row) => ({
            id: row.id,
            BISId: row.BISId,
            bisStatus: row.bisStatus,
          })),
        })
        return nextRows
      })
      void loadWarehousePage()
    } catch (error) {
      console.error("[Warehouse BIS] Refresh from BIS failed", {
        siteId,
        error,
      })
      throw error
    } finally {
      setSyncLoading(false)
      console.log("[Warehouse BIS] Refresh from BIS finished", { siteId })
    }
  }

  const openWarehouseRecordInBis = (bisId: string | null | undefined) => {
    if (!bisId) return
    const normalizedBisBaseUrl = bisBaseUrl.replace(/\/+$/, "")
    const url = `${normalizedBisBaseUrl}/bisp/lv/portal/logbooks/received_construction_products/${bisId}/edit`
    window.open(url, "_blank", "noopener,noreferrer")
  }

  const isRowEditable = (recordId: string) => editableRowIds.includes(recordId)
  const toggleRowEditable = (recordId: string) => {
    setEditableRowIds((current) =>
      current.includes(recordId)
        ? current.filter((id) => id !== recordId)
        : [...current, recordId],
    )
  }

  const toggleRowSelection = (recordId: string, checked: boolean) => {
    setSelectedRowIds((current) =>
      checked ? Array.from(new Set([...current, recordId])) : current.filter((id) => id !== recordId),
    )
  }

  const closeEditModal = () => {
    setEditModalOpen(false)
    editRecordIdRef.current = null
    setSourcePhotoPositionCount(null)
    setApplyDatesToSourcePhotoPositions(false)
    setApplySupplierToSourcePhotoPositions(false)
  }

  const openEditModal = (row: MaterialRow, mode: "edit" | "confirm-send" = "edit") => {
    if (editSavePending.current) return
    editRecordIdRef.current = row.id
    editNameRef.current = row.name ?? ""
    editQuantityRef.current = row.quantity == null ? "" : String(row.quantity)
    editCostRef.current = row.cost == null ? "" : String(row.cost)
    editUnitRef.current = row.measurementUnit ?? ""
    editInvoiceDateRef.current = row.invoiceDate ? toLocalDateInputValue(row.invoiceDate) : ""
    setEditDraft({
      id: row.id,
      name: row.name ?? "",
      quantity: row.quantity == null ? "" : String(row.quantity),
      cost: row.cost == null ? "" : String(row.cost),
      measurementUnit: row.measurementUnit ?? "",
      categoryId: row.categoryId,
      categoryName: row.categoryName,
      measurementUnitId: row.measurementUnitId,
      invoiceDate: row.invoiceDate ? new Date(row.invoiceDate) : null,
      materialDate: row.materialDate ? new Date(row.materialDate) : null,
      supplierName: row.supplierName,
      declarationAttachment: (Array.isArray(row.declarationAttachment) ? row.declarationAttachment as MaterialAttachment[] : []).map((file, index) => ({ id: `d-${index}-${file.name}`, ...file })),
      agreementAttachment: (Array.isArray(row.agreementAttachment) ? row.agreementAttachment as MaterialAttachment[] : []).map((file, index) => ({ id: `a-${index}-${file.name}`, ...file })),
    })
    setEditModalMode(mode)
    setApplyDatesToSourcePhotoPositions(false)
    setApplySupplierToSourcePhotoPositions(false)
    setSourcePhotoPositionCount(null)
    setIncludeDeliveryNotePhoto(Boolean(row.sourcePhoto))
    setModalSourcePhoto(row.sourcePhoto ?? null)
    setEditModalOpen(true)

    if (mode === "edit" && isDefaultConstructionFlow && row.sourcePhoto?.trim()) {
      void getSourcePhotoPositionCount(siteId, row.id)
        .then(({ positionCount }) => {
          if (editRecordIdRef.current === row.id) setSourcePhotoPositionCount(positionCount)
        })
        .catch((error) => {
          console.error("[Warehouse] Failed to count source photo positions", {
            siteId,
            recordId: row.id,
            error,
          })
          if (editRecordIdRef.current === row.id) setSourcePhotoPositionCount(0)
        })
    }
  }

  const fileToBase64 = (file: File) =>
    new Promise<string>((resolve, reject) => {
      const reader = new FileReader()
      reader.onload = () => {
        const result = String(reader.result ?? "")
        resolve(result.includes(",") ? result.split(",")[1] : result)
      }
      reader.onerror = reject
      reader.readAsDataURL(file)
    })

  const saveEditModal = async () => {
    if (editSavePending.current || !editDraft) return

    const confirmingSend = editModalMode === "confirm-send"
    const trimmedName = editNameRef.current.trim()
    const trimmedMeasurementUnit = editUnitRef.current.trim()
    const quantity = editQuantityRef.current.trim() === "" ? null : Number(editQuantityRef.current)
    const cost = editCostRef.current.trim() === "" ? null : Number(editCostRef.current)

    if (trimmedName.length === 0) {
      toast.error(toastMessages.materialNameRequired)
      return
    }

    if (trimmedName.length > MAX_MATERIAL_NAME_LENGTH) {
      toast.error(toastMessages.materialNameMax(MAX_MATERIAL_NAME_LENGTH))
      return
    }

    if (quantity !== null && (Number.isNaN(quantity) || quantity <= 0 || quantity > MAX_QUANTITY)) {
      toast.error(toastMessages.quantityRange(MAX_QUANTITY))
      return
    }

    if (cost !== null && (Number.isNaN(cost) || cost < 0 || cost > MAX_COST)) {
      toast.error(toastMessages.costRange(MAX_COST))
      return
    }

    if (trimmedMeasurementUnit.length > MAX_MEASUREMENT_UNIT_LENGTH) {
      toast.error(toastMessages.unitsMax(MAX_MEASUREMENT_UNIT_LENGTH))
      return
    }

    const existingRow = rows.find((row) => row.id === editDraft.id)
    const sentBisId = bisSendOnly ? null : existingRow?.BISId
    const nextInvoiceDate = editInvoiceDateRef.current
      ? new Date(`${editInvoiceDateRef.current}T00:00:00`)
      : null
    const invoiceDateChanged = toLocalDateInputValue(existingRow?.invoiceDate) !== editInvoiceDateRef.current
    const materialDateChanged = toLocalDateInputValue(existingRow?.materialDate) !== toLocalDateInputValue(editDraft.materialDate)
    const supplierName = normalizeWarehouseSupplierName(editDraft.supplierName)
    const supplierChanged = supplierName !== normalizeWarehouseSupplierName(existingRow?.supplierName)
    const photoFields: WarehousePhotoEdit["fields"] = []
    if (applyDatesToSourcePhotoPositions) {
      if (invoiceDateChanged) photoFields.push("invoiceDate")
      if (materialDateChanged) photoFields.push("materialDate")
    }
    if (showSpendInsights && applySupplierToSourcePhotoPositions && (supplierName || supplierChanged))
      photoFields.push("supplierName")
    const sourcePhoto = existingRow?.sourcePhoto?.trim()
    const photoEdit = editModalMode === "edit" && isDefaultConstructionFlow &&
      sourcePhoto && sourcePhotoPositionCount != null && sourcePhotoPositionCount > 1 && photoFields.length
      ? { siteId, sourcePhoto, positionCount: sourcePhotoPositionCount, fields: photoFields }
      : undefined
    const hasValidDraftConfiguration = Boolean(editDraft.categoryId && editDraft.categoryId !== NO_MATCH_VALUE)
    const savedDeclarationAttachment = editDraft.declarationAttachment.map(({ id: _id, ...rest }) => rest)
    const savedAgreementAttachment = editDraft.agreementAttachment.map(({ id: _id, ...rest }) => rest)

    if ((confirmingSend || sentBisId) && !hasValidDraftConfiguration) {
      toast.error(t.selectConfiguration)
      return
    }

    if ((confirmingSend || sentBisId) && quantity == null) {
      toast.error(toastMessages.fieldRequired(t.qty))
      return
    }

    editSavePending.current = true
    setEditSaveLoading(true)
    if (confirmingSend) closeEditModal()

    try {
      const details: WarehouseMaterialDetails = {
        name: trimmedName,
        cost: Number.isNaN(cost as number) ? null : cost,
        materialDate: editDraft.materialDate,
        measurementUnit: trimmedMeasurementUnit || null,
        invoiceDate: nextInvoiceDate,
        ...(showSpendInsights && (supplierChanged || photoEdit?.fields.includes("supplierName"))
          ? { supplierName }
          : {}),
      }
      const { relatedPhotoUpdatedCount = 0 } = await updateMaterialDetails(editDraft.id, details, photoEdit)
      const sharedChanges = photoEdit && relatedPhotoUpdatedCount > 1
        ? getWarehousePhotoChanges(details, photoEdit.fields)
        : undefined
      if ("supplierName" in details) setProjectSupplierNames(null)
      await updateQuantity(editDraft.id, Number.isNaN(quantity as number) ? null : quantity)
      await updateMaterialAttachments(editDraft.id, {
        declarationAttachment: savedDeclarationAttachment,
        agreementAttachment: savedAgreementAttachment,
        sourcePhoto: modalSourcePhoto,
      })

      if (editDraft.categoryId !== existingRow?.categoryId) {
        await updateMaterialConfiguration(editDraft.id, {
          categoryId: editDraft.categoryId ?? NO_MATCH_VALUE,
          categoryName: editDraft.categoryName ?? "",
          measurementUnitId: editDraft.measurementUnitId ?? "",
          measurementUnit: trimmedMeasurementUnit || editDraft.measurementUnit || "",
        })
      }

      if (sentBisId && hasValidDraftConfiguration && quantity != null && !Number.isNaN(quantity)) {
        await updateSentRecordInBis(siteId, sentBisId, {
          quantity,
          constructionMaterialId: editDraft.categoryId!,
          materialName: trimmedName,
          materialDate: editDraft.materialDate,
          sourcePhoto: includeDeliveryNotePhoto ? modalSourcePhoto : null,
          declarationAttachment: savedDeclarationAttachment,
          agreementAttachment: savedAgreementAttachment,
        })
      }

      setRows((current) =>
        current.map((row) =>
          row.id === editDraft.id
            ? {
                ...row,
                name: trimmedName,
                quantity: Number.isNaN(quantity as number) ? null : quantity,
                cost: Number.isNaN(cost as number) ? null : cost,
                categoryId: editDraft.categoryId,
                categoryName: editDraft.categoryName,
                measurementUnitId: editDraft.measurementUnitId,
                measurementUnit: trimmedMeasurementUnit || null,
                invoiceDate: nextInvoiceDate,
                supplierName: details.supplierName === undefined ? row.supplierName : supplierName,
                materialDate: editDraft.materialDate,
                declarationAttachment: savedDeclarationAttachment,
                agreementAttachment: savedAgreementAttachment,
                sourcePhoto: modalSourcePhoto,
              }
            : sharedChanges && row.sourcePhoto === photoEdit?.sourcePhoto
              ? { ...row, ...sharedChanges }
              : row,
        ),
      )
      if (confirmingSend && quantity != null && editDraft.categoryId) {
        await handleSendToBis(
          editDraft.id,
          quantity,
          editDraft.categoryId,
          includeDeliveryNotePhoto ? modalSourcePhoto ?? undefined : undefined,
          trimmedName,
          editDraft.materialDate,
        )
        toast.success(toastMessages.materialConfirmedAndSent)
      } else {
        closeEditModal()
        toast.success(
          relatedPhotoUpdatedCount > 1
            ? photoEdit?.fields.includes("supplierName")
              ? t.relatedPhotoSupplierUpdated(relatedPhotoUpdatedCount)
              : t.relatedPhotoDatesUpdated(relatedPhotoUpdatedCount)
            : toastMessages.materialUpdated,
        )
      }
      void loadWarehousePage()
    } catch (error) {
      console.error(error)
      toast.error(confirmingSend && error instanceof Error ? error.message : toastMessages.failedSaveMaterial)
    } finally {
      editSavePending.current = false
      setEditSaveLoading(false)
    }
  }

  const toggleAllVisibleRows = (checked: boolean) => {
    const visibleIds = filteredMaterials.map((row) => row.id)
    setSelectedRowIds((current) =>
      checked
        ? Array.from(new Set([...current, ...visibleIds]))
        : current.filter((id) => !visibleIds.includes(id)),
    )
  }

  const copyMaterial = async (row: MaterialRow) => {
    if (copyingRecordId) return false

    setCopyingRecordId(row.id)
    try {
      const result = await copyMaterialRecord(siteId, row.id)
      setRows((current) => {
        const sourceIndex = current.findIndex((item) => item.id === row.id)
        if (sourceIndex === -1) return [result.material, ...current]

        return [
          ...current.slice(0, sourceIndex + 1),
          result.material,
          ...current.slice(sourceIndex + 1),
        ]
      })
      toast.success(t.copied)
      void loadWarehousePage()
      return true
    } catch (error) {
      console.error("[Warehouse BIS] Copy material failed", { siteId, recordId: row.id, error })
      toast.error(error instanceof Error ? error.message : t.copyFailed)
      return false
    } finally {
      setCopyingRecordId(null)
    }
  }

  const requestMaterialCopy = (row: MaterialRow) => {
    if (isDefaultConstructionFlow) {
      setCopyConfirmationRow(row)
      return
    }

    void copyMaterial(row)
  }

  const confirmMaterialCopy = async () => {
    if (!copyConfirmationRow) return
    const copied = await copyMaterial(copyConfirmationRow)
    if (copied) setCopyConfirmationRow(null)
  }

  const deleteSelectedRows = async () => {
    if (!selectedRowIds.length) return

    setDeleteLoading(true)
    try {
      const bisBackedRowsCount = rows.filter((row) => selectedRowIds.includes(row.id) && !!row.BISId).length
      const { deletedIds } = await deleteRecords(siteId, selectedRowIds)
      setProjectSupplierNames(null)
      setRows((current) => current.filter((row) => !deletedIds.includes(row.id)))
      setSelectedRowIds((current) => current.filter((id) => !deletedIds.includes(id)))
      toast.success(toastMessages.recordsDeleted(deletedIds.length))
      if (bisBackedRowsCount > 0) {
        toast.warning(toastMessages.someBisRecordsOnlyDeletedLocally)
      }
      void loadWarehousePage()
    } catch (error) {
      console.error("[Warehouse BIS] Delete records failed", { siteId, selectedRowIds, error })
      toast.error(error instanceof Error ? error.message : toastMessages.failedDeleteRecords)
    } finally {
      setDeleteLoading(false)
    }
  }

  const openMoveDialog = () => {
    const selectedRows = rows.filter((row) => selectedRowIds.includes(row.id))
    if (selectedRows.some((row) => row.BISId)) {
      toast.error(t.moveBisRecordsBlocked)
      return
    }
    setMoveTargetId("")
    setMoveDialogOpen(true)
  }

  const moveSelectedRows = async () => {
    if (!selectedRowIds.length || !moveTargetId) return
    const target = transferTargets.find((option) => option.id === moveTargetId)
    if (!target) return

    setMoveLoading(true)
    try {
      const result = await moveRecordsToProject({
        sourceSiteId: siteId,
        targetSiteId: target.id,
        recordIds: selectedRowIds,
      })
      setProjectSupplierNames(null)
      setRows((current) => current.filter((row) => !result.movedIds.includes(row.id)))
      setSelectedRowIds([])
      setMoveDialogOpen(false)
      setInvoiceRefreshKey((current) => current + 1)
      window.dispatchEvent(new CustomEvent("warehouse:invalidated", { detail: { siteId: target.id } }))
      toast.success(t.movedToProject(result.count, target.name))
      void loadWarehousePage()
    } catch (error) {
      console.error("[Warehouse] Move records failed", {
        siteId,
        targetSiteId: moveTargetId,
        selectedRowIds,
        error,
      })
      toast.error(t.moveFailed)
    } finally {
      setMoveLoading(false)
    }
  }

  const submitApproval = async () => {
    if (!approverDialogRow?.BISId) return

    const approvers = possibleApprovers.filter((approver) =>
      selectedApproverKeys.includes(approverKey(approver)),
    )

    setApprovalLoading(true)
    try {
      const result = await submitToApproval(
        siteId,
        approverDialogRow.BISId,
        approvers.map((approver) => ({
          memberId: approver.memberId,
          memberType: approver.memberType,
          level: approver.level,
        })),
      )
      const nextBisStatus = getApprovalStateStatus(result?.status)

      setRows((current) =>
        current.map((row) =>
          row.id === approverDialogRow.id
            ? {
                ...row,
                bisStatus: nextBisStatus,
                bisApprovers: approvers.map((approver) => ({
                  ...approver,
                  status: "pending",
                })),
              }
            : row,
        ),
      )

      toast.success(t.recordSentForApproval)
      setApproverDialogOpen(false)
      setApproverDialogRow(null)
      setPossibleApprovers([])
      setSelectedApproverKeys([])
      void loadWarehousePage()
    } catch (error) {
      const message = error instanceof Error ? normalizeBisErrorMessage(error.message) : t.failedToSendRecordForApproval
      console.error("[Warehouse BIS] Send for approval failed", {
        siteId,
        bisId: approverDialogRow.BISId,
        error,
      })
      toast.error(message)
    } finally {
      setApprovalLoading(false)
    }
  }

  const handleMaterialDateChange = (recordId: string, nextValue: string) => {
    const materialDate = nextValue ? new Date(`${nextValue}T00:00:00`) : null

    setRows((current) =>
      current.map((row) =>
        row.id === recordId
          ? {
              ...row,
              materialDate,
            }
          : row,
      ),
    )
    setPendingEdits((current) => ({
      ...current,
      [recordId]: {
        ...(current[recordId] ?? {}),
        materialDate,
      },
    }))
  }

  const handleMaterialNameChange = (recordId: string, nextValue: string) => {
    setPendingEdits((current) => ({
      ...current,
      [recordId]: {
        ...(current[recordId] ?? {}),
        name: nextValue.trim() || null,
      },
    }))
  }

  const handleMaterialCostChange = (recordId: string, nextValue: string) => {
    const parsedValue = nextValue === "" ? null : Number(nextValue)
    setRows((current) =>
      current.map((row) =>
        row.id === recordId
          ? {
              ...row,
              cost:
                parsedValue == null || Number.isNaN(parsedValue)
                  ? null
                  : parsedValue,
            }
          : row,
      ),
    )
  }

  const handleMaterialCostBlur = (recordId: string, nextValue: string) => {
    const parsedValue = nextValue.trim() === "" ? null : Number(nextValue)
    const normalizedCost =
      parsedValue == null || Number.isNaN(parsedValue) ? null : parsedValue

    setPendingEdits((current) => ({
      ...current,
      [recordId]: {
        ...(current[recordId] ?? {}),
        cost: normalizedCost,
      },
    }))
  }

  const handleQuantityChange = (recordId: string, nextValue: string) => {
    const parsedValue = nextValue === "" ? null : Number(nextValue)
    setRows((current) =>
      current.map((row) =>
        row.id === recordId
          ? {
              ...row,
              quantity:
                parsedValue == null || Number.isNaN(parsedValue)
                  ? null
                  : parsedValue,
            }
          : row,
      ),
    )
  }

  const handleQuantityBlur = (recordId: string, nextValue: string) => {
    const parsedValue = nextValue.trim() === "" ? null : Number(nextValue)
    const normalizedQuantity =
      parsedValue == null || Number.isNaN(parsedValue) ? null : parsedValue

    setPendingEdits((current) => ({
      ...current,
      [recordId]: {
        ...(current[recordId] ?? {}),
        quantity: normalizedQuantity,
      },
    }))
  }

  const saveRowEdits = async () => {
    const editIds = Object.keys(pendingEdits).filter((id) => editableRowIds.includes(id))
    if (!editIds.length) {
      setEditableRowIds([])
      return
    }

    try {
      await Promise.all(editIds.map(async (recordId) => {
        const draft = pendingEdits[recordId] ?? {}
        if ("name" in draft || "cost" in draft || "materialDate" in draft) {
          await updateMaterialDetails(recordId, {
            name: draft.name,
            cost: draft.cost,
            materialDate: draft.materialDate,
          })
        }
        if ("quantity" in draft) {
          await updateQuantity(recordId, draft.quantity ?? null)
        }
      }))
      setPendingEdits((current) => {
        const next = { ...current }
        editIds.forEach((id) => delete next[id])
        return next
      })
      setEditableRowIds([])
      toast.success(toastMessages.changesSaved)
      void loadWarehousePage()
    } catch (error) {
      console.error(error)
      toast.error(toastMessages.failedSaveChanges)
    }
  }

  const clientPage = React.useMemo(() => queryClientWarehouseMaterials(rows, queryInput, {
    showSpendInsights,
    forma2Positions: forma2PositionOptions,
  }), [forma2PositionOptions, queryInput, rows, showSpendInsights])
  React.useEffect(() => {
    if (fetchMaterialsPage || page === clientPage.page) return
    setPage(clientPage.page)
    setPageInput(String(clientPage.page))
  }, [clientPage.page, fetchMaterialsPage, page])
  const filteredMaterials = fetchMaterialsPage ? serverPage.rows.map((row) => rows.find((known) => known.id === row.id) ?? row) : clientPage.rows
  const pagination = fetchMaterialsPage ? serverPage : clientPage
  const fetchClientInvoices = React.useCallback((
    _siteId: string,
    input: DatabaseWarehouseMaterialQueryInput,
    invoicePagination?: { offset?: number; limit?: number },
  ) => fetchInvoices ? invoicePages.current.read(warehousePageKey({siteId, ...input, ...invoicePagination}), () => fetchInvoices(siteId, input, invoicePagination)) : Promise.resolve(buildClientWarehouseInvoicePage(rows, input, invoicePagination)), [fetchInvoices, rows, siteId])
  const fetchClientInvoiceRows = React.useCallback((
    _siteId: string,
    locator: WarehouseInvoiceLocator,
  ) => fetchInvoiceRows ? invoiceRows.current.read(warehousePageKey({siteId, ...locator}), () => fetchInvoiceRows(siteId, locator)) : Promise.resolve(getClientWarehouseInvoiceRows(rows, locator)), [fetchInvoiceRows, rows, siteId])
  const visibleInvoiceNumbers = React.useMemo(
    () => [...invoiceNumberOptions].sort((left, right) => left.localeCompare(right, language === "lv" ? "lv" : "en", {
      numeric: true,
      sensitivity: "base",
    })),
    [invoiceNumberOptions, language],
  )
  const hasActiveFilters = filtersActive
  const activeFilterCount = [
    search.trim(),
    invoiceNumber.trim(),
    supplierFilter.trim(),
    status !== "all",
    configFilter !== "all",
    invoiceDateFrom || invoiceDateTo,
    forma2Enabled && (forma2Assignment !== "all" || forma2PositionId !== "all"),
  ].filter(Boolean).length
  const activeFilterLabel = language === "lv"
    ? `${activeFilterCount} ${activeFilterCount === 1 ? "filtrs" : "filtri"}`
    : `${activeFilterCount} ${activeFilterCount === 1 ? "filter" : "filters"}`

  const changeSupplierFilter = (nextSupplier: string) => {
    setSupplierFilter(nextSupplier)
    updatePageForFilterChange(warehouseFiltersAreActive({ supplierName: nextSupplier }))
  }

  const clearWarehouseFilters = () => {
    setSearch("")
    setInvoiceNumber("")
    setSupplierFilter("")
    setStatus("all")
    setConfigFilter("all")
    setInvoiceDateFrom("")
    setInvoiceDateTo("")
    setForma2Assignment("all")
    setForma2PositionId("all")
    setSortBy("default")
    updatePageForFilterChange(false)
  }

  const allVisibleSelected = filteredMaterials.length > 0 && filteredMaterials.every((row) => selectedRowIds.includes(row.id))
  const someVisibleSelected = filteredMaterials.some((row) => selectedRowIds.includes(row.id))

  const totalCost = pagination.totalCost
  const supplierTotals = pagination.spendInsights?.supplierTotals ?? []
  const monthlyTotals = pagination.spendInsights?.monthlyTotals ?? []
  const monthlyChartData = React.useMemo(() => (
    [...monthlyTotals]
      .reverse()
      .slice(-6)
      .map((month) => ({
        month: month.key,
        label: formatMonthLabel(month.key, language),
        shortLabel: formatShortMonthLabel(month.key, language),
        total: month.totalCost,
      }))
  ), [language, monthlyTotals])
  const visibleFrom = pagination.totalCount === 0 ? 0 : (pagination.page - 1) * pagination.pageSize + 1
  const visibleTo = pagination.totalCount === 0
    ? 0
    : Math.min(pagination.page * pagination.pageSize, pagination.totalCount)

  const showBisControls = bisEnabled
  const editSourceRow = editDraft ? rows.find((row) => row.id === editDraft.id) : undefined
  const editSourcePhoto = editSourceRow?.sourcePhoto?.trim() || null
  const showSourcePhotoDateGroup = Boolean(
    isDefaultConstructionFlow && editModalMode === "edit" && editSourcePhoto,
  )
  const editSupplierName = normalizeWarehouseSupplierName(editDraft?.supplierName)
  const showSupplierPhotoOption = showSourcePhotoDateGroup &&
    sourcePhotoPositionCount != null && sourcePhotoPositionCount > 1 &&
    (editSupplierName !== null || editSupplierName !== normalizeWarehouseSupplierName(editSourceRow?.supplierName))

  const commitPageInput = React.useCallback(() => {
    const requestedPage = Math.floor(Number(pageInput))
    const nextPage = Number.isFinite(requestedPage)
      ? Math.min(Math.max(requestedPage, 1), pagination.totalPages)
      : pagination.page

    setPage(nextPage)
    setPageInput(String(nextPage))
    if (!filtersActive) unfilteredPageRef.current = nextPage
  }, [filtersActive, pageInput, pagination.page, pagination.totalPages])

  const renderPaginationControls = (className = "") => (
    <div className={`flex flex-wrap items-center gap-2 text-sm text-muted-foreground ${className}`}>
      <span>{tableLoading ? t.loading : t.showingRows(visibleFrom, visibleTo, pagination.totalCount)}</span>
      <Select
        value={String(pageSize)}
        onValueChange={(value) => {
          setPageSize(Number(value))
          resetWarehousePage()
        }}
      >
        <SelectTrigger className="h-8 w-[92px]">
          <SelectValue aria-label={t.pageSize} />
        </SelectTrigger>
        <SelectContent>
          {[25, 50, 100].map((size) => (
            <SelectItem key={size} value={String(size)}>
              {size}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      <Button
        type="button"
        variant="outline"
        size="sm"
        onClick={() => {
          const nextPage = Math.max(1, pagination.page - 1)
          setPage(nextPage)
          setPageInput(String(nextPage))
          if (!filtersActive) unfilteredPageRef.current = nextPage
        }}
        disabled={tableLoading || pagination.page <= 1}
      >
        {t.previousPage}
      </Button>
      <div className="flex items-center gap-1">
        <span>{t.page}</span>
        <Input
          aria-label={t.page}
          type="number"
          min={1}
          max={pagination.totalPages}
          value={pageInput}
          onChange={(event) => setPageInput(event.target.value)}
          onBlur={commitPageInput}
          onKeyDown={(event) => {
            if (event.key === "Enter") {
              event.preventDefault()
              commitPageInput()
            }
          }}
          disabled={tableLoading || pagination.totalPages <= 1}
          className="h-8 w-16 px-2 text-center"
        />
        <span>/ {pagination.totalPages}</span>
      </div>
      <Button
        type="button"
        variant="outline"
        size="sm"
        onClick={() => {
          const nextPage = Math.min(pagination.totalPages, pagination.page + 1)
          setPage(nextPage)
          setPageInput(String(nextPage))
          if (!filtersActive) unfilteredPageRef.current = nextPage
        }}
        disabled={tableLoading || pagination.page >= pagination.totalPages}
      >
        {t.nextPage}
      </Button>
    </div>
  )

  const exportMaterialsToExcel = async () => {
    setExportLoading(true)
    try {
      const exportRows = await exportMaterials(siteId, queryInput)
      const XLSX = await import("xlsx")
      const worksheetHeaders = [
        t.material,
        ...(showSpendInsights ? [t.supplier] : []),
        t.status,
        t.bisMaterialConfiguration,
        ...(forma2Enabled ? [t.forma2Position] : []),
        t.deliveryDate,
        t.qty,
        t.unit,
        t.cost,
        t.invoice,
        t.invoiceDate,
        t.uploadedDate,
        "BIS ID",
        t.photo,
      ]
      const worksheetData = [
        worksheetHeaders,
        ...exportRows.map((material) => [
          getMaterialDisplayName(material),
          ...(showSpendInsights ? [material.supplierName || "—"] : []),
          getExportStatusLabel(material, t),
          material.categoryName || "—",
          ...(forma2Enabled
            ? [material.forma2SplitPositionIds ? material.forma2SplitPositionIds.map(id => forma2PositionLabels.get(id) || id).join("; ") : material.forma2PositionId
              ? forma2PositionLabels.get(material.forma2PositionId) || "—"
              : "—"]
            : []),
          formatDate(material.materialDate),
          material.quantity ?? "",
          material.measurementUnit || "—",
          material.cost ?? "",
          material.invoiceNr || "—",
          formatDate(material.invoiceDate),
          formatDate(material.createdAt),
          material.BISId || "—",
          material.sourcePhoto || "—",
        ]),
      ]

      const worksheet = XLSX.utils.aoa_to_sheet(worksheetData)
      worksheet["!cols"] = [
        { wch: 36 },
        ...(showSpendInsights ? [{ wch: 28 }] : []),
        { wch: 18 },
        { wch: 32 },
        ...(forma2Enabled ? [{ wch: 40 }] : []),
        { wch: 16 },
        { wch: 12 },
        { wch: 12 },
        { wch: 12 },
        { wch: 18 },
        { wch: 16 },
        { wch: 16 },
        { wch: 18 },
        { wch: 40 },
      ]

      const workbook = XLSX.utils.book_new()
      XLSX.utils.book_append_sheet(workbook, worksheet, "Materials")
      XLSX.writeFile(workbook, `WarehouseMaterials-${new Date().toISOString().slice(0, 10)}.xlsx`)
    } catch (error) {
      console.error("[Warehouse BIS] Export materials failed", { siteId, queryInput, error })
      toast.error(toastMessages.failedExportMaterials)
    } finally {
      setExportLoading(false)
    }
  }

  return (
                    <div className="space-y-3">
      {showSpendInsights ? (
        <div className="rounded-2xl border bg-background p-4 shadow-sm">
          <div className="mb-4">
            <div>
              <h2 className="text-base font-semibold">{t.spendInsights}</h2>
              <div className="mt-1 text-2xl font-semibold">{formatMoney(totalCost)}</div>
              <p className="text-sm text-muted-foreground">{t.totalCost}</p>
            </div>
          </div>

          <div className="grid gap-4 lg:grid-cols-2">
            <div>
              <div className="mb-2 text-sm font-medium">{t.topSuppliers}</div>
              <div className="space-y-2">
                {supplierTotals.slice(0, 5).map((supplier) => {
                  const selected = Boolean(supplier.label) && supplierFilter.localeCompare(
                    supplier.label,
                    language === "lv" ? "lv" : "en",
                    { sensitivity: "base" },
                  ) === 0
                  const className = `flex w-full items-center justify-between gap-3 rounded-md border px-3 py-2 text-left text-sm transition-colors ${
                    selected ? "border-primary bg-primary/10" : "bg-muted/30 hover:bg-muted/60"
                  }`

                  return supplier.label ? (
                    <button
                      key={supplier.key}
                      type="button"
                      aria-pressed={selected}
                      className={className}
                      onClick={() => changeSupplierFilter(selected ? "" : supplier.label)}
                    >
                      <span className="min-w-0 truncate">{supplier.label}</span>
                      <span className="shrink-0 font-medium">{formatMoney(supplier.totalCost)}</span>
                    </button>
                  ) : (
                    <div key={supplier.key} className="flex items-center justify-between gap-3 rounded-md border bg-muted/30 px-3 py-2 text-sm">
                      <div className="min-w-0 truncate">{t.noSupplier}</div>
                      <div className="shrink-0 font-medium">{formatMoney(supplier.totalCost)}</div>
                    </div>
                  )
                })}
                {supplierTotals.length === 0 ? (
                  <div className="rounded-md border bg-muted/30 px-3 py-2 text-sm text-muted-foreground">{t.noRows}</div>
                ) : null}
              </div>
            </div>

            <div>
              <div className="mb-2 text-sm font-medium">{t.monthlySpend}</div>
              {monthlyChartData.length > 0 ? (
                <div className="mb-3 h-40 rounded-md border bg-muted/20 px-2 py-3 text-foreground [&_.recharts-cartesian-axis-tick_text]:fill-foreground [&_.recharts-cartesian-grid_line]:stroke-border/70">
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={monthlyChartData} margin={{ top: 6, right: 8, left: 0, bottom: 0 }}>
                      <CartesianGrid strokeDasharray="3 3" vertical={false} />
                      <XAxis
                        dataKey="month"
                        tickLine={false}
                        axisLine={false}
                        tickMargin={8}
                        tick={{ fontSize: 11 }}
                        tickFormatter={(value) => monthlyChartData.find((item) => item.month === value)?.shortLabel ?? String(value)}
                      />
                      <YAxis
                        width={44}
                        tickLine={false}
                        axisLine={false}
                        tick={{ fontSize: 11 }}
                        tickFormatter={(value) => new Intl.NumberFormat("en-GB", {
                          notation: "compact",
                          maximumFractionDigits: 1,
                        }).format(Number(value))}
                      />
                      <Tooltip
                        cursor={{ stroke: "currentColor", strokeDasharray: "3 3" }}
                        content={({ active, payload }) => {
                          if (!active || !payload?.length) return null
                          const item = payload[0]?.payload as { label: string; total: number } | undefined
                          if (!item) return null

                          return (
                            <div className="rounded-md border bg-background px-3 py-2 text-sm shadow-sm">
                              <div className="font-medium">{item.label}</div>
                              <div className="text-muted-foreground">{formatMoney(item.total)}</div>
                            </div>
                          )
                        }}
                      />
                      <Line
                        type="monotone"
                        dataKey="total"
                        stroke="#16a34a"
                        strokeWidth={2.5}
                        dot={{ r: 3, fill: "#16a34a", strokeWidth: 0 }}
                        activeDot={{ r: 5, fill: "#16a34a", stroke: "white", strokeWidth: 2 }}
                      />
                    </LineChart>
                  </ResponsiveContainer>
                </div>
              ) : null}
              <div className="space-y-2">
                {monthlyTotals.slice(0, 5).map((month) => (
                  <div key={month.key} className="flex items-center justify-between gap-3 rounded-md border bg-muted/30 px-3 py-2 text-sm">
                    <div className="min-w-0 truncate">{formatMonthLabel(month.key, language)}</div>
                    <div className="shrink-0 font-medium">{formatMoney(month.totalCost)}</div>
                  </div>
                ))}
                {monthlyTotals.length === 0 ? (
                  <div className="rounded-md border bg-muted/30 px-3 py-2 text-sm text-muted-foreground">{t.noRows}</div>
                ) : null}
              </div>
            </div>
          </div>
        </div>
      ) : null}

      <div className="rounded-2xl border bg-background p-4 shadow-sm">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
          <div>
            <div className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
              {t.totalCost}
            </div>
            <div className="mt-1 text-xl font-semibold tabular-nums text-foreground">
              {formatMoney(totalCost)}
            </div>
          </div>
          <div className="flex w-full flex-col gap-3 sm:flex-row sm:items-center lg:w-auto">
            <div className="inline-flex rounded-lg border bg-muted/30 p-1">
              <Button
                type="button"
                size="sm"
                variant={warehouseView === "materials" ? "default" : "ghost"}
                onClick={() => setWarehouseView("materials")}
              >
                {t.materialView}
              </Button>
              <Button
                type="button"
                size="sm"
                variant={warehouseView === "invoices" ? "default" : "ghost"}
                onClick={() => setWarehouseView("invoices")}
              >
                {t.invoiceView}
              </Button>
            </div>
            <div className="relative w-full sm:w-[360px] lg:w-[420px]">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                aria-label={t.searchMaterials}
                value={search}
                onChange={(e) => {
                  const nextSearch = e.target.value
                  setSearch(nextSearch)
                  updatePageForFilterChange(warehouseFiltersAreActive({ search: nextSearch }))
                }}
                placeholder={t.searchMaterials}
                className="pl-9"
              />
            </div>
          </div>
        </div>

        <Collapsible
          open={!isDefaultConstructionFlow || filtersOpen}
          onOpenChange={setFiltersOpen}
          className="mt-4 border-t pt-3"
        >
          <div className="flex min-h-8 items-center justify-between gap-3">
            {isDefaultConstructionFlow ? (
              <CollapsibleTrigger asChild>
                <Button type="button" variant="ghost" size="sm" className="gap-2">
                  <Filter className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
                  {t.filters}
                  {activeFilterCount > 0 ? <Badge variant="secondary" aria-live="polite">{activeFilterLabel}</Badge> : null}
                  <ChevronDown className={`h-4 w-4 transition-transform ${filtersOpen ? "rotate-180" : ""}`} aria-hidden="true" />
                </Button>
              </CollapsibleTrigger>
            ) : (
              <div className="flex items-center gap-2 text-sm font-medium">
                <Filter className="h-4 w-4 text-muted-foreground" />
                {t.filters}
              </div>
            )}
            {hasActiveFilters ? (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={clearWarehouseFilters}
              >
                <X className="mr-2 h-4 w-4" />
                {t.clearFilters}
              </Button>
            ) : null}
          </div>

          <CollapsibleContent>
          <div className="mt-3 grid gap-3 md:grid-cols-2 xl:grid-cols-4">
          <div className="space-y-1.5">
            <div className="text-xs font-medium text-muted-foreground">{t.status}</div>
            <Select
              value={status}
              onValueChange={(v) => {
                const nextStatus = v as "all" | "sent" | "unsent"
                setStatus(nextStatus)
                updatePageForFilterChange(warehouseFiltersAreActive({ status: nextStatus }))
              }}
            >
              <SelectTrigger className="w-full" aria-label={t.status}>
                <SelectValue placeholder={t.status} />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">{t.all}</SelectItem>
                <SelectItem value="sent">{t.sent}</SelectItem>
                <SelectItem value="unsent">{t.notSent}</SelectItem>
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-1.5">
            <div className="text-xs font-medium text-muted-foreground">
              {t.configPlaceholder}
            </div>
            <Select value={configFilter} onValueChange={(value) => {
              setConfigFilter(value)
              updatePageForFilterChange(warehouseFiltersAreActive({ configFilter: value }))
            }}>
              <SelectTrigger className="w-full" aria-label={t.configPlaceholder}>
                <SelectValue placeholder={t.configPlaceholder} />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">{t.allConfigurations}</SelectItem>
                <SelectItem value={CONFIG_FILTER_CONFIGURED}>
                  {t.configuredMaterials}
                </SelectItem>
                <SelectItem value={CONFIG_FILTER_UNCONFIGURED}>
                  {t.unconfiguredMaterials}
                </SelectItem>
                {bisConfigurations.map((config) => (
                  <SelectItem key={config.id} value={config.id}>
                    {config.material_kind}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="warehouse-invoice-number"
              className="block text-xs font-medium text-muted-foreground"
            >
              {t.invoiceNumber}
            </label>
            <div className="relative">
              {invoiceNumber ? (
                <button
                  type="button"
                  aria-label={`${t.clearFilters}: ${t.invoiceNumber}`}
                  className="absolute right-7 top-1/2 z-10 flex h-6 w-6 -translate-y-1/2 items-center justify-center rounded-sm text-muted-foreground hover:bg-muted hover:text-foreground"
                  onClick={() => {
                    setInvoiceNumber("")
                    updatePageForFilterChange(warehouseFiltersAreActive({ invoiceNumber: "" }))
                  }}
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              ) : null}
              <Input
                id="warehouse-invoice-number"
                list={invoiceNumberListId}
                value={invoiceNumber}
                onChange={(event) => {
                  const nextInvoiceNumber = event.target.value
                  setInvoiceNumber(nextInvoiceNumber)
                  updatePageForFilterChange(warehouseFiltersAreActive({ invoiceNumber: nextInvoiceNumber }))
                }}
                placeholder={t.invoiceNumberPlaceholder}
                className={invoiceNumber ? "pr-14" : undefined}
                autoComplete="off"
              />
            </div>
            <datalist id={invoiceNumberListId}>
              {visibleInvoiceNumbers.map((number) => (
                <option key={number} value={number} />
              ))}
            </datalist>
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor={supplierFilterId}
              className="block text-xs font-medium text-muted-foreground"
            >
              {t.supplier}
            </label>
            <div className="relative">
              {supplierFilter ? (
                <button
                  type="button"
                  aria-label={`${t.clearFilters}: ${t.supplier}`}
                  className="absolute right-7 top-1/2 z-10 flex h-6 w-6 -translate-y-1/2 items-center justify-center rounded-sm text-muted-foreground hover:bg-muted hover:text-foreground"
                  onClick={() => changeSupplierFilter("")}
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              ) : null}
              <Input
                id={supplierFilterId}
                value={supplierFilter === WAREHOUSE_SUPPLIER_FILTER_MISSING ? t.noSupplier : supplierFilter}
                onChange={(event) => changeSupplierFilter(
                  event.target.value === t.noSupplier ? WAREHOUSE_SUPPLIER_FILTER_MISSING : event.target.value,
                )}
                placeholder={t.supplier}
                className={supplierFilter ? "pr-14" : "pr-8"}
                autoComplete="off"
              />
              <WarehouseSupplierDropdown
                label={t.chooseSupplier}
                options={supplierOptions}
                status={supplierStatus}
                missingLabel={t.noSupplier}
                onSelect={changeSupplierFilter}
              />
            </div>
          </div>

          <div className="grid min-w-0 grid-cols-2 gap-3 md:col-span-2 xl:col-span-1">
            <label htmlFor="warehouse-invoice-date-from" className="min-w-0 space-y-1.5">
              <span className="block text-xs font-medium text-muted-foreground">
                {t.invoiceDateFrom}
              </span>
              <Input
                id="warehouse-invoice-date-from"
                type="date"
                value={invoiceDateFrom}
                onChange={(event) => {
                  const nextDate = event.target.value
                  setInvoiceDateFrom(nextDate)
                  if (invoiceDateTo && nextDate > invoiceDateTo) {
                    setInvoiceDateTo(nextDate)
                  }
                  updatePageForFilterChange(warehouseFiltersAreActive({
                    invoiceDateFrom: nextDate,
                    invoiceDateTo: invoiceDateTo && nextDate > invoiceDateTo ? nextDate : invoiceDateTo,
                  }))
                }}
              />
            </label>

            <label htmlFor="warehouse-invoice-date-to" className="min-w-0 space-y-1.5">
              <span className="block text-xs font-medium text-muted-foreground">
                {t.invoiceDateTo}
              </span>
              <Input
                id="warehouse-invoice-date-to"
                type="date"
                min={invoiceDateFrom || undefined}
                value={invoiceDateTo}
                onChange={(event) => {
                  const nextDate = event.target.value
                  setInvoiceDateTo(nextDate)
                  updatePageForFilterChange(warehouseFiltersAreActive({ invoiceDateTo: nextDate }))
                }}
              />
            </label>
          </div>

          {forma2Enabled ? (
            <div className="space-y-1.5">
              <div className="text-xs font-medium text-muted-foreground">
                {t.forma2Assignment}
              </div>
              <Select
                value={forma2Assignment}
                onValueChange={(value) => {
                  const next = value as "all" | "assigned" | "unassigned"
                  setForma2Assignment(next)
                  if (next === "unassigned") setForma2PositionId("all")
                  updatePageForFilterChange(warehouseFiltersAreActive({
                    forma2Assignment: next,
                    forma2PositionId: next === "unassigned" ? "all" : forma2PositionId,
                  }))
                }}
              >
                <SelectTrigger className="w-full" aria-label={t.forma2Assignment}>
                  <SelectValue placeholder={t.forma2Assignment} />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">{t.allAssignments}</SelectItem>
                  <SelectItem value="assigned">{t.assigned}</SelectItem>
                  <SelectItem value="unassigned">{t.unassigned}</SelectItem>
                </SelectContent>
              </Select>
            </div>
          ) : null}

          {forma2Enabled ? (
            <div className="space-y-1.5 md:col-span-2 xl:col-span-3">
              <div className="text-xs font-medium text-muted-foreground">
                {t.forma2Position}
              </div>
              <Select
                value={forma2PositionId}
                disabled={forma2Assignment === "unassigned"}
                onValueChange={(value) => {
                  setForma2PositionId(value)
                  if (value !== "all") setForma2Assignment("assigned")
                  updatePageForFilterChange(warehouseFiltersAreActive({
                    forma2Assignment: value !== "all" ? "assigned" : forma2Assignment,
                    forma2PositionId: value,
                  }))
                }}
              >
                <SelectTrigger className="w-full" aria-label={t.forma2Position}>
                  <SelectValue placeholder={t.forma2Position} />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">{t.allForma2Positions}</SelectItem>
                  {forma2PositionOptions.map((option) => (
                    <SelectItem key={option.id} value={option.id}>
                      {[option.code, option.categoryName, option.name]
                        .filter(Boolean)
                        .join(" · ")}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          ) : null}
          </div>
          </CollapsibleContent>
        </Collapsible>

        <div className="mt-4 flex flex-col gap-3 border-t pt-3 xl:flex-row xl:items-center xl:justify-between">
          <div className="flex flex-wrap items-center gap-2">
            {selectedRowIds.length > 0 ? (
              <>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={openMoveDialog}
                  disabled={moveLoading}
                >
                  <ArrowRightLeft className="mr-2 h-4 w-4" />
                  {t.moveToProject} ({selectedRowIds.length})
                </Button>
                {warehouseView === "materials" ? <Button
                  type="button"
                  variant="destructive"
                  size="sm"
                  onClick={deleteSelectedRows}
                  disabled={deleteLoading}
                >
                  {deleteLoading ? "..." : `${t.delete} (${selectedRowIds.length})`}
                </Button> : null}
              </>
            ) : null}

            {forma2Enabled ? (
              <DefaultConstructionForma2MaterialRulesDialog
                siteId={siteId}
                organizationLanguage={organizationLanguage}
                onAssignmentsChanged={() => {
                  void loadWarehousePage()
                }}
              />
            ) : null}

            {editableRowIds.length > 0 ? (
              <Button
                type="button"
                size="sm"
                onClick={saveRowEdits}
              >
                {t.save}
              </Button>
            ) : null}
          </div>

          <div className="flex flex-wrap items-center gap-2 xl:justify-end">
            {isDefaultConstructionFlow ? (
              <ManualWarehouseMaterial
                key={siteId}
                siteId={siteId}
                onCreated={() => {
                  setProjectSupplierNames(null)
                  setInvoiceRefreshKey((key) => key + 1)
                  void loadWarehousePage()
                }}
              />
            ) : null}
            {isDefaultConstructionFlow ? <DiaryFeedbackBrain key={`${siteId}:warehouse`} siteId={siteId} domain="warehouse" organizationLanguage={organizationLanguage} /> : null}
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={exportMaterialsToExcel}
              disabled={pagination.totalCount === 0 || exportLoading}
            >
              <Download className="mr-2 h-4 w-4" />
              {exportLoading ? t.loading : t.exportToExcel}
            </Button>

            {showBisControls ? (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={syncRowsFromBis}
                disabled={syncLoading}
              >
                <RefreshCw className={`mr-2 h-4 w-4 ${syncLoading ? "animate-spin" : ""}`} />
                {syncLoading ? "..." : t.refresh}
              </Button>
            ) : null}

            {warehouseView === "materials" ? renderPaginationControls() : null}
          </div>
        </div>
      </div>

      <div className={warehouseView === "invoices" ? "" : "hidden"}>
        <WarehouseInvoiceView
          siteId={siteId}
          language={language}
          query={invoiceQueryInput}
          active={warehouseView === "invoices"}
          refreshKey={invoiceRefreshKey}
          selectedRowIds={selectedRowIds}
          onSelectionChange={setSelectedRowIds}
          fetchInvoices={fetchClientInvoices}
          fetchInvoiceRows={fetchClientInvoiceRows}
        />
      </div>

      {warehouseView === "materials" ? <div className={previewRow ? "grid min-w-0 items-start gap-4 xl:grid-cols-[minmax(0,1fr)_minmax(360px,40%)]" : "min-w-0"}>
      <div
        className="relative min-w-0 overflow-hidden rounded-2xl border bg-background shadow-sm"
        aria-busy={isDefaultConstructionFlow && tableLoading}
      >
        {isDefaultConstructionFlow && tableLoading ? (
          <div
            role="status"
            aria-live="polite"
            className="absolute inset-x-0 top-0 z-30 flex h-14 items-center justify-center gap-2 border-b bg-background/95 px-4 text-sm font-medium shadow-sm backdrop-blur-sm"
          >
            <RefreshCw className="h-4 w-4 animate-spin text-green-600" aria-hidden="true" />
            <span>{t.loadingResults}</span>
          </div>
        ) : null}
        <div
          className={`w-full overflow-x-auto transition-opacity ${previewRow ? "max-h-[75dvh] overflow-y-auto" : ""} ${
            isDefaultConstructionFlow && tableLoading ? "pointer-events-none opacity-50" : "opacity-100"
          }`}
        >
          <Table className={`${forma2Enabled ? "min-w-[1720px]" : showSpendInsights ? "min-w-[1480px]" : "min-w-[1360px]"} text-sm`}>
            <TableHeader>
              <TableRow className="bg-muted/40 [&_th]:px-3 [&_th]:py-3">
                <TableHead className="w-12">
                  <Checkbox
                    checked={allVisibleSelected ? true : someVisibleSelected ? "indeterminate" : false}
                    onCheckedChange={(value) => toggleAllVisibleRows(Boolean(value))}
                    aria-label={t.selectAllRows}
                  />
                </TableHead>
                <SortableWarehouseHeader
                  className="w-[76px]"
                  label={t.photo}
                  sortBy={sortBy}
                  ascendingSort="sourcePhoto_asc"
                  descendingSort="sourcePhoto_desc"
                  ascendingLabel={t.sortAscending}
                  descendingLabel={t.sortDescending}
                  onSort={handleWarehouseSort}
                />
                <SortableWarehouseHeader
                  className="w-[18%]"
                  label={t.material}
                  sortBy={sortBy}
                  ascendingSort="name_asc"
                  descendingSort="name_desc"
                  ascendingLabel={t.sortAscending}
                  descendingLabel={t.sortDescending}
                  onSort={handleWarehouseSort}
                />
                {showSpendInsights ? (
                  <SortableWarehouseHeader
                    className="w-[12%]"
                    label={t.supplier}
                    sortBy={sortBy}
                    ascendingSort="supplierName_asc"
                    descendingSort="supplierName_desc"
                    ascendingLabel={t.sortAscending}
                    descendingLabel={t.sortDescending}
                    onSort={handleWarehouseSort}
                  />
                ) : null}
                <SortableWarehouseHeader
                  className="w-[9%]"
                  label={t.status}
                  sortBy={sortBy}
                  ascendingSort="status_asc"
                  descendingSort="status_desc"
                  ascendingLabel={t.sortAscending}
                  descendingLabel={t.sortDescending}
                  onSort={handleWarehouseSort}
                />
                {showBisControls ? (
                  <SortableWarehouseHeader
                    className="w-[16%]"
                    label={t.bisMaterialConfiguration}
                    sortBy={sortBy}
                    ascendingSort="categoryName_asc"
                    descendingSort="categoryName_desc"
                    ascendingLabel={t.sortAscending}
                    descendingLabel={t.sortDescending}
                    onSort={handleWarehouseSort}
                  />
                ) : null}
                {forma2Enabled ? (
                  <SortableWarehouseHeader
                    className="w-[18%]"
                    label={t.forma2Position}
                    sortBy={sortBy}
                    ascendingSort="forma2Position_asc"
                    descendingSort="forma2Position_desc"
                    ascendingLabel={t.sortAscending}
                    descendingLabel={t.sortDescending}
                    onSort={handleWarehouseSort}
                  />
                ) : null}
                <SortableWarehouseHeader
                  className="w-[11%]"
                  label={t.deliveryDate}
                  sortBy={sortBy}
                  ascendingSort="materialDate_asc"
                  descendingSort="materialDate_desc"
                  ascendingLabel={t.sortAscending}
                  descendingLabel={t.sortDescending}
                  onSort={handleWarehouseSort}
                />
                <SortableWarehouseHeader
                  className="w-[6%]"
                  label={t.qty}
                  sortBy={sortBy}
                  ascendingSort="quantity_asc"
                  descendingSort="quantity_desc"
                  ascendingLabel={t.sortAscending}
                  descendingLabel={t.sortDescending}
                  onSort={handleWarehouseSort}
                />
                <SortableWarehouseHeader
                  className="w-[5%]"
                  label={t.unit}
                  sortBy={sortBy}
                  ascendingSort="measurementUnit_asc"
                  descendingSort="measurementUnit_desc"
                  ascendingLabel={t.sortAscending}
                  descendingLabel={t.sortDescending}
                  onSort={handleWarehouseSort}
                />
                <SortableWarehouseHeader
                  className="w-[7%]"
                  label={t.cost}
                  sortBy={sortBy}
                  ascendingSort="cost_asc"
                  descendingSort="cost_desc"
                  ascendingLabel={t.sortAscending}
                  descendingLabel={t.sortDescending}
                  onSort={handleWarehouseSort}
                />
                <SortableWarehouseHeader
                  className="w-[7%]"
                  label={t.invoice}
                  sortBy={sortBy}
                  ascendingSort="invoiceNr_asc"
                  descendingSort="invoiceNr_desc"
                  ascendingLabel={t.sortAscending}
                  descendingLabel={t.sortDescending}
                  onSort={handleWarehouseSort}
                />
                <SortableWarehouseHeader
                  className="w-[9%]"
                  label={t.invoiceDate}
                  sortBy={sortBy}
                  ascendingSort="invoiceDate_asc"
                  descendingSort="invoiceDate_desc"
                  ascendingLabel={t.sortAscending}
                  descendingLabel={t.sortDescending}
                  onSort={handleWarehouseSort}
                />
                <SortableWarehouseHeader
                  className="w-[9%]"
                  label={t.uploadedDate}
                  sortBy={sortBy}
                  ascendingSort="createdAt_asc"
                  descendingSort="createdAt_desc"
                  ascendingLabel={t.sortAscending}
                  descendingLabel={t.sortDescending}
                  onSort={handleWarehouseSort}
                />
                <TableHead className="w-[11%] text-right">{t.action}</TableHead>
              </TableRow>
            </TableHeader>

            <TableBody>
              {filteredMaterials.length === 0 ? (
                <TableRow>
                  <TableCell
                    colSpan={12 + Number(showSpendInsights) + Number(showBisControls) + Number(forma2Enabled)}
                    className="py-12 text-center"
                  >
                    <div className="space-y-1">
                      <p className="font-medium">{t.noRows}</p>
                      <p className="text-sm text-muted-foreground">
                        Try changing filters or search query.
                      </p>
                    </div>
                  </TableCell>
                </TableRow>
              ) : (
                filteredMaterials.map((r) => {
                  const isSent = !!r.BISId
                  const hasValidConfiguration =
                    !!r.categoryId && r.categoryId !== NO_MATCH_VALUE
                  const normalizedStatus = (r.bisStatus ?? "").toLowerCase()
                  const isDraft = normalizedStatus === "draft"
                  const isApproved = normalizedStatus === "approved"
                  const isAwaitingApproval = [
                    "approving",
                    "submitted_to_approve",
                    "submitted",
                    "pending",
                    "pending_approval",
                    "on_approval",
                    "approval_in_progress",
                  ].includes(normalizedStatus)

                  return (
                    <TableRow key={r.id} className={`align-middle [&_td]:px-3 [&_td]:py-3 ${previewRow?.sourcePhoto === r.sourcePhoto ? "bg-primary/5" : ""}`}>
                      <TableCell>
                        <Checkbox
                          checked={selectedRowIds.includes(r.id)}
                          onCheckedChange={(value) => toggleRowSelection(r.id, Boolean(value))}
                          aria-label={`Select warehouse record ${getMaterialDisplayName(r)}`}
                        />
                      </TableCell>

                      <TableCell className="align-top">
                        {r.sourcePhoto && isDefaultConstructionFlow ? (
                          <Button
                            type="button"
                            variant="ghost"
                            className="relative h-14 w-14 overflow-hidden rounded-lg border bg-muted p-0"
                            aria-label={`${language === "lv" ? "Atvērt rēķinu" : "Open invoice"}: ${r.invoiceNr || getMaterialDisplayName(r)}`}
                            aria-pressed={previewRow?.sourcePhoto === r.sourcePhoto}
                            onClick={(event) => {
                              previewTriggerRef.current = event.currentTarget
                              setPreviewRecordId(r.id)
                              if (window.innerWidth < 1280) {
                                requestAnimationFrame(() => previewPanelRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" }))
                              }
                            }}
                          >
                            <SourceDocumentPreview url={r.sourcePhoto} label={getMaterialDisplayName(r)} />
                          </Button>
                        ) : r.sourcePhoto ? (
                          <a href={r.sourcePhoto} target="_blank" rel="noreferrer">
                            <div className="relative h-14 w-14 overflow-hidden rounded-lg border bg-muted">
                              <SourceDocumentPreview url={r.sourcePhoto} label={getMaterialDisplayName(r)} />
                            </div>
                          </a>
                        ) : (
                          <div
                            className="flex h-14 w-14 items-center justify-center rounded-lg border bg-muted text-muted-foreground"
                            aria-label={t.noPhoto}
                            title={t.noPhoto}
                          >
                            <CameraOff className="h-5 w-5" aria-hidden="true" />
                          </div>
                        )}
                      </TableCell>

                      <TableCell className="min-w-0">
                        {isRowEditable(r.id) ? (
                          <Input
                            value={r.name ?? ""}
                            onChange={(event) =>
                              setRows((current) =>
                                current.map((row) =>
                                  row.id === r.id
                                    ? {
                                        ...row,
                                        name: event.target.value,
                                      }
                                    : row,
                                ),
                              )
                            }
                            onBlur={(event) => handleMaterialNameChange(r.id, event.target.value)}
                            placeholder={t.unnamedMaterial}
                            className="h-9 min-w-0"
                          />
                        ) : (
                          <div className="whitespace-normal break-words leading-snug">{getMaterialDisplayName(r)}</div>
                        )}
                      </TableCell>

                      {showSpendInsights ? (
                        <TableCell className="min-w-0">
                          <div className="whitespace-normal break-words leading-snug">{r.supplierName || "—"}</div>
                        </TableCell>
                      ) : null}

                      <TableCell>
                        {!normalizedStatus ? (
                          <Badge className="rounded-full border border-slate-200 bg-slate-50 text-slate-700">
                            {t.statusWorksRecorded}
                          </Badge>
                        ) : isDraft ? (
                          <Badge className="rounded-full border border-blue-200 bg-blue-50 text-blue-700">
                            {t.statusBisDraft}
                          </Badge>
                        ) : isApproved ? (
                          <Badge className="rounded-full border border-emerald-200 bg-emerald-50 text-emerald-700">
                            {t.statusBisApproved}
                          </Badge>
                        ) : isAwaitingApproval ? (
                          <Badge className="rounded-full border border-sky-200 bg-sky-50 text-sky-700">
                            {t.statusBisPending}
                          </Badge>
                        ) : (
                          <Badge className="rounded-full border border-blue-200 bg-blue-50 text-blue-700">
                            {t.statusBisDraft}
                          </Badge>
                        )}
                      </TableCell>

                      {showBisControls ? (
                        <TableCell className="min-w-0">
                          <MaterialConfigSelect
                            siteId={siteId}
                            recordId={r.id}
                            value={hasValidConfiguration ? r.categoryId : null}
                            disabled={isSent}
                            allowCreate={!bisSendOnly}
                            onSave={handleConfigChange}
                            onCreate={handleCreateMaterialConfiguration}
                            categories={bisConfigurations}
                            organizationTemplates={organizationTemplateConfigurations}
                            measurements={measures}
                            materialTypes={types}
                            selectConfigurationLabel={t.selectConfiguration}
                            messages={t.materialConfigSelect}
                          />
                        </TableCell>
                      ) : null}

                      {forma2Enabled ? (
                        <TableCell className="min-w-0 align-top">
                          {r.forma2SplitPositionIds ? <DefaultConstructionForma2SplitEditor siteId={siteId} sourceId={r.id} isSplit organizationLanguage={organizationLanguage} onSaved={() => loadWarehousePage()} /> : <DefaultConstructionForma2AssignmentSelect
                            siteId={siteId}
                            sourceId={r.id}
                            value={r.forma2PositionId ?? null}
                            options={forma2PositionOptions}
                            organizationLanguage={organizationLanguage}
                            onAssigned={(positionId) => {
                              if (fetchMaterialsPage) { pageCache.current.clear(); invoicePages.current.clear(); invoiceRows.current.clear() }
                              setRows((current) =>
                                current.map((row) =>
                                  row.id === r.id
                                    ? {
                                        ...row,
                                        forma2PositionId: positionId,
                                        forma2AssignmentMethod: positionId ? "manual" : null,
                                        forma2AssignmentConfidence: null,
                                      }
                                    : row,
                                ),
                              )
                              if (fetchMaterialsPage) void loadWarehousePage()
                            }}
                          />}
                        </TableCell>
                      ) : null}

                      <TableCell>
                        <Popover>
                          <PopoverTrigger asChild>
                            {isRowEditable(r.id) ? (
                              <Button
                                type="button"
                                variant="outline"
                                className="w-full min-w-0 justify-start text-left font-normal"
                              >
                                <CalendarIcon className="mr-2 h-4 w-4 text-green-600" />
                                {toLocalDateInputValue(r.materialDate)
                                  ? formatDate(r.materialDate)
                                  : t.pickDate}
                              </Button>
                            ) : (
                              <Button
                                type="button"
                                variant="outline"
                                disabled
                                className="w-full min-w-0 justify-start text-left font-normal"
                              >
                                <CalendarIcon className="mr-2 h-4 w-4 text-green-600" />
                                {toLocalDateInputValue(r.materialDate)
                                  ? formatDate(r.materialDate)
                                  : t.pickDate}
                              </Button>
                            )}
                          </PopoverTrigger>
                          <PopoverContent className="w-auto p-0" align="start">
                            <Calendar
                              mode="single"
                              selected={r.materialDate ? new Date(r.materialDate) : undefined}
                              onSelect={(value) =>
                                handleMaterialDateChange(
                                  r.id,
                                  toLocalDateInputValue(value),
                                )
                              }
                              className="bg-green-50/40"
                              initialFocus
                            />
                          </PopoverContent>
                        </Popover>
                      </TableCell>
                      <TableCell>
                        <Input
                          type="number"
                          step="0.01"
                          min={0}
                          value={r.quantity ?? ""}
                          onChange={(event) => handleQuantityChange(r.id, event.target.value)}
                          onBlur={(event) => handleQuantityBlur(r.id, event.target.value)}
                          disabled={!isRowEditable(r.id) || isSent}
                          className="w-full min-w-0"
                        />
                      </TableCell>
                      <TableCell>{r.measurementUnit || "—"}</TableCell>
                      <TableCell>
                        <Input
                          type="number"
                          step="0.01"
                          min={0}
                          value={r.cost ?? ""}
                          onChange={(event) => handleMaterialCostChange(r.id, event.target.value)}
                          onBlur={(event) => handleMaterialCostBlur(r.id, event.target.value)}
                          disabled={!isRowEditable(r.id)}
                          className="w-full min-w-0"
                        />
                      </TableCell>
                      <TableCell className="truncate">{r.invoiceNr || "—"}</TableCell>
                      <TableCell>{formatDate(r.invoiceDate)}</TableCell>
                      <TableCell>{formatDate(r.createdAt)}</TableCell>
                      <TableCell className="text-right">
                          <div className="flex items-center justify-end gap-2">
                            {showBisControls && !isSent ? (
                              <Button
                                size="sm"
                                onClick={() => openEditModal(r, "confirm-send")}
                                disabled={!hasValidConfiguration || editSaveLoading}
                                title={!hasValidConfiguration ? t.selectConfiguration : ""}
                              >
                                {sendingBisRecordId === r.id ? (
                                  <>
                                    <Loader2 className="mr-1 h-3 w-3 animate-spin" />
                                    {t.sendingToBis}
                                  </>
                                ) : t.sendToBis}
                              </Button>
                            ) : showBisControls && !bisSendOnly && !isApproved && !isAwaitingApproval ? (
                              <Button
                                size="sm"
                                onClick={() => openApproverDialog(r)}
                                className="bg-blue-600 text-white hover:bg-blue-700"
                              >
                                {t.sendForApproval}
                              </Button>
                            ) : showBisControls && !bisSendOnly ? (
                              <Button
                                size="sm"
                                disabled
                                className={
                                  isApproved
                                    ? "bg-green-600 text-white hover:bg-green-600"
                                    : "cursor-not-allowed border border-border bg-muted text-muted-foreground hover:bg-muted"
                                }
                              >
                                {isApproved ? t.approved : t.sentForApproval}
                              </Button>
                            ) : null}

                            <DropdownMenu>
                              <DropdownMenuTrigger asChild>
                                <Button size="icon" variant="ghost" className="h-8 w-8">
                                  <MoreHorizontal className="h-4 w-4" />
                                </Button>
                              </DropdownMenuTrigger>
                              <DropdownMenuContent align="end">
                                {showBisControls ? (
                                  <DropdownMenuItem
                                    onClick={() => openWarehouseRecordInBis(r.BISId)}
                                    disabled={!r.BISId}
                                  >
                                    {t.openInBis}
                                  </DropdownMenuItem>
                                ) : null}
                                <DropdownMenuItem
                                  onClick={() => requestMaterialCopy(r)}
                                  disabled={copyingRecordId !== null}
                                >
                                  {copyingRecordId === r.id ? t.copying : t.copy}
                                </DropdownMenuItem>
                                <DropdownMenuItem onClick={() => openEditModal(r)} disabled={editSaveLoading}>
                                  {t.edit}
                                </DropdownMenuItem>
                              </DropdownMenuContent>
                            </DropdownMenu>
                          </div>
                        </TableCell>
                    </TableRow>
                  )
                })
              )}
            </TableBody>
          </Table>
        </div>
        <div className="border-t px-4 py-3">
          {renderPaginationControls("justify-end")}
        </div>
      </div>

      {previewRow?.sourcePhoto ? (
        <div
          ref={previewPanelRef}
          className="order-first grid h-[65dvh] min-h-[440px] min-w-0 overflow-hidden rounded-2xl border bg-background shadow-sm xl:sticky xl:top-20 xl:order-last xl:h-[75dvh]"
        >
          <DefaultConstructionForma2InvoicePreview
            key={previewRow.sourcePhoto}
            url={previewRow.sourcePhoto}
            title={previewRow.invoiceNr || getMaterialDisplayName(previewRow)}
            isLatvian={language === "lv"}
            onClose={() => {
              setPreviewRecordId(null)
              previewTriggerRef.current?.focus({ preventScroll: true })
            }}
          />
        </div>
      ) : null}
      </div> : null}

      <Dialog
        open={copyConfirmationRow !== null}
        onOpenChange={(open) => {
          if (!open && !copyingRecordId) setCopyConfirmationRow(null)
        }}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{t.confirmCopyTitle}</DialogTitle>
            <DialogDescription>
              {copyConfirmationRow
                ? t.confirmCopyDescription(getMaterialDisplayName(copyConfirmationRow))
                : null}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              autoFocus
              disabled={copyingRecordId !== null}
              onClick={() => setCopyConfirmationRow(null)}
            >
              {t.cancel}
            </Button>
            <Button
              type="button"
              disabled={copyingRecordId !== null}
              onClick={() => void confirmMaterialCopy()}
            >
              {copyingRecordId ? t.copying : t.copy}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog
        open={approverDialogOpen}
        onOpenChange={(open) => {
          setApproverDialogOpen(open)
          if (!open) {
            setApproverDialogRow(null)
            setPossibleApprovers([])
            setSelectedApproverKeys([])
          }
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t.sendRecordForApprovalTitle}</DialogTitle>
            <DialogDescription>
              {t.selectApproversForApprovalDescription}
            </DialogDescription>
          </DialogHeader>

          <div className="max-h-80 space-y-3 overflow-y-auto pr-1">
            {possibleApprovers.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                {t.noBisApprovers}
              </p>
            ) : (
              possibleApprovers.map((approver) => {
                const key = approverKey(approver)
                const checked = selectedApproverKeys.includes(key)

                return (
                  <label key={key} className="flex items-start gap-3 rounded-lg border p-3">
                    <Checkbox
                      checked={checked}
                      onCheckedChange={(value) => {
                        setSelectedApproverKeys((current) =>
                          value
                            ? [...current, key]
                            : current.filter((item) => item !== key),
                        )
                      }}
                    />
                    <div className="space-y-1">
                      <div className="font-medium">
                        {approver.name || `${t.member} ${approver.memberId}`}
                      </div>
                      <div className="text-xs text-muted-foreground">
                        {approver.memberType || t.unknownType}
                        {approver.level != null ? ` • ${t.level} ${approver.level}` : ""}
                      </div>
                    </div>
                  </label>
                )
              })
            )}
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => setApproverDialogOpen(false)}>
              {t.cancel}
            </Button>
            <Button
              onClick={submitApproval}
              disabled={approvalLoading || selectedApproverKeys.length === 0}
              className="bg-blue-600 text-white hover:bg-blue-700"
            >
              {approvalLoading ? t.submitting : t.sendForApproval}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={moveDialogOpen} onOpenChange={setMoveDialogOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{t.moveToProjectTitle}</DialogTitle>
            <DialogDescription>
              {t.moveToProjectDescription(selectedRowIds.length)}
            </DialogDescription>
          </DialogHeader>
          {transferTargets.length ? (
            <div className="space-y-2">
              <label className="text-sm font-medium" htmlFor="warehouse-move-target">
                {t.targetProject}
              </label>
              <Select value={moveTargetId} onValueChange={setMoveTargetId} disabled={moveLoading}>
                <SelectTrigger id="warehouse-move-target" className="w-full">
                  <SelectValue placeholder={t.selectTargetProject} />
                </SelectTrigger>
                <SelectContent>
                  {transferTargets.map((target) => (
                    <SelectItem key={target.id} value={target.id}>
                      {target.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          ) : (
            <p className="text-sm text-muted-foreground">{t.noTargetProjects}</p>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setMoveDialogOpen(false)} disabled={moveLoading}>
              {t.cancel}
            </Button>
            <Button onClick={moveSelectedRows} disabled={!moveTargetId || moveLoading}>
              {moveLoading ? (
                <>
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  {t.moving}
                </>
              ) : (
                <>
                  <ArrowRightLeft className="mr-2 h-4 w-4" />
                  {t.moveToProject}
                </>
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog
        open={editModalOpen}
        onOpenChange={(open) => { if (!open) closeEditModal() }}
      >
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-3xl">
          <DialogHeader>
            <DialogTitle>{editModalMode === "confirm-send" ? "Apstiprināt" : t.editMaterial}</DialogTitle>
            <DialogDescription>
              {editModalMode === "confirm-send" ? "Pirms sūtīšanas uz BIS pārskatiet materiāla datus un pielikumus." : "Update material details and attachments."}
              {editModalMode === "confirm-send" && bisSendDestination ? (
                <span className="mt-1 block font-medium text-foreground">BIS · {bisSendDestination}</span>
              ) : null}
            </DialogDescription>
          </DialogHeader>
          {editDraft ? (
            <div className="space-y-5">
              <div className="space-y-4 rounded-lg border bg-muted/20 p-4">
                <div className="text-sm font-medium">{t.materialName}</div>
                <div className="space-y-1">
                <label className="text-xs font-medium text-muted-foreground">{t.materialName}</label>
                <Input
                  key={`name-${editDraft.id}`}
                  defaultValue={editDraft.name}
                  onChange={(event) => { editNameRef.current = event.target.value }}
                  placeholder={t.materialName}
                  maxLength={MAX_MATERIAL_NAME_LENGTH}
                />
              </div>
              {showSpendInsights ? (
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div className="space-y-1">
                    <label htmlFor={editSupplierId} className="text-xs font-medium text-muted-foreground">{t.supplier}</label>
                    <div className="relative">
                      <Input
                        id={editSupplierId}
                        value={editDraft.supplierName ?? ""}
                        onChange={(event) => setEditDraft({ ...editDraft, supplierName: event.target.value || null })}
                        placeholder={t.supplier}
                        className="pr-8"
                        autoComplete="off"
                        maxLength={160}
                      />
                      <WarehouseSupplierDropdown
                        label={t.chooseSupplier}
                        options={supplierOptions}
                        status={supplierStatus}
                        onSelect={(supplierName) => setEditDraft({ ...editDraft, supplierName })}
                      />
                    </div>
                    {showSupplierPhotoOption && sourcePhotoPositionCount != null ? (
                      <div className="flex items-start gap-2 pt-2">
                        <Checkbox
                          id={`${editSupplierId}-apply-to-photo`}
                          checked={applySupplierToSourcePhotoPositions}
                          onCheckedChange={(checked) => setApplySupplierToSourcePhotoPositions(checked === true)}
                        />
                        <label htmlFor={`${editSupplierId}-apply-to-photo`} className="cursor-pointer text-xs leading-snug">
                          {t.applySupplierToSourcePhotoPositions(sourcePhotoPositionCount)}
                        </label>
                      </div>
                    ) : null}
                  </div>
                </div>
              ) : null}
              {showBisControls ? (
                <div className="space-y-1">
                  <label className="text-xs font-medium text-muted-foreground">{t.selectConfiguration}</label>
                  <MaterialConfigSelect
                    siteId={siteId}
                    recordId={editDraft.id}
                    value={editDraft.categoryId && editDraft.categoryId !== NO_MATCH_VALUE ? editDraft.categoryId : null}
                    onSave={handleEditDraftConfigChange}
                    allowCreate={!bisSendOnly}
                    onCreate={handleCreateMaterialConfiguration}
                    categories={bisConfigurations}
                    organizationTemplates={organizationTemplateConfigurations}
                    measurements={measures}
                    materialTypes={types}
                    selectConfigurationLabel={t.selectConfiguration}
                    messages={t.materialConfigSelect}
                  />
                </div>
              ) : null}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="space-y-1">
                  <label className="text-xs font-medium text-muted-foreground">{t.qty}</label>
                  <Input key={`qty-${editDraft.id}`} type="number" min="0.01" step="0.01" defaultValue={editDraft.quantity} onChange={(event) => { editQuantityRef.current = event.target.value }} placeholder={t.qty} />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-medium text-muted-foreground">{t.cost}</label>
                  <Input key={`cost-${editDraft.id}`} type="number" min="0" step="0.01" defaultValue={editDraft.cost} onChange={(event) => { editCostRef.current = event.target.value }} placeholder={t.cost} />
                </div>
              </div>
              <div className="space-y-1 max-w-xs">
                <label className="text-xs font-medium text-muted-foreground">{t.units}</label>
                <Select
                  key={`unit-${editDraft.id}`}
                  value={editDraft.measurementUnit || undefined}
                  onValueChange={(value) => {
                    editUnitRef.current = value
                    setEditDraft({ ...editDraft, measurementUnit: value })
                  }}
                >
                  <SelectTrigger>
                    <SelectValue placeholder={t.units} />
                  </SelectTrigger>
                  <SelectContent>
                    {measures.map((measure) => (
                      <SelectItem key={measure.id} value={measure.name}>
                        {measure.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              </div>
              <div className="grid gap-3 rounded-lg border bg-muted/20 p-4 sm:grid-cols-2">
                <div className="space-y-1">
                  <label className="text-xs font-medium text-muted-foreground">{t.deliveryDate}</label>
                  <Popover>
                    <PopoverTrigger asChild>
                      <Button type="button" variant="outline" className="w-full justify-start">
                        <CalendarIcon className="mr-2 h-4 w-4 text-green-600" />
                        {editDraft.materialDate ? formatDate(editDraft.materialDate) : t.pickDeliveryDate}
                      </Button>
                    </PopoverTrigger>
                    <PopoverContent className="w-auto p-0" align="start">
                      <Calendar mode="single" selected={editDraft.materialDate ?? undefined} onSelect={(value) => setEditDraft({ ...editDraft, materialDate: value ?? null })} />
                    </PopoverContent>
                  </Popover>
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-medium text-muted-foreground">{t.invoiceDate}</label>
                  <Popover>
                    <PopoverTrigger asChild>
                      <Button type="button" variant="outline" className="w-full justify-start">
                        <CalendarIcon className="mr-2 h-4 w-4 text-green-600" />
                        {editDraft.invoiceDate ? formatDate(editDraft.invoiceDate) : t.pickInvoiceDate}
                      </Button>
                    </PopoverTrigger>
                    <PopoverContent className="w-auto p-0" align="start">
                      <Calendar
                        mode="single"
                        selected={editDraft.invoiceDate ?? undefined}
                        onSelect={(value) => {
                          const local = value ? toLocalDateInputValue(value) : ""
                          editInvoiceDateRef.current = local
                          setEditDraft({ ...editDraft, invoiceDate: value ?? null })
                        }}
                      />
                    </PopoverContent>
                  </Popover>
                </div>
                {showSourcePhotoDateGroup && editSourcePhoto ? (
                  <div className="flex items-start gap-3 rounded-md border bg-background p-3 sm:col-span-2">
                    <div className="relative h-14 w-14 shrink-0 overflow-hidden rounded-md border bg-muted">
                      <a href={editSourcePhoto} target="_blank" rel="noopener noreferrer" className="block h-full w-full">
                        <SourceDocumentPreview url={editSourcePhoto} label={t.photo} />
                      </a>
                    </div>
                    {sourcePhotoPositionCount === null ? (
                      <p className="pt-1 text-sm text-muted-foreground">{t.loading}</p>
                    ) : sourcePhotoPositionCount > 1 ? (
                      <div className="flex items-start gap-3">
                        <Checkbox
                          id="apply-dates-to-source-photo-positions"
                          checked={applyDatesToSourcePhotoPositions}
                          onCheckedChange={(value) => setApplyDatesToSourcePhotoPositions(Boolean(value))}
                        />
                        <div className="space-y-1">
                          <label
                            htmlFor="apply-dates-to-source-photo-positions"
                            className="cursor-pointer text-sm font-medium leading-none"
                          >
                            {t.applyDatesToSourcePhotoPositions}
                          </label>
                          <p className="text-xs text-muted-foreground">
                            {t.sourcePhotoPositionCount(sourcePhotoPositionCount)}{" "}
                            {t.applyDatesToSourcePhotoPositionsDescription}
                          </p>
                        </div>
                      </div>
                    ) : (
                      <div className="space-y-1 pt-0.5">
                        <p className="text-sm font-medium">{t.singleSourcePhotoPosition}</p>
                        <p className="text-xs text-muted-foreground">
                          {t.singleSourcePhotoPositionDescription}
                        </p>
                      </div>
                    )}
                  </div>
                ) : null}
              </div>
              {showBisControls ? (
                <>
                  {editModalMode === "confirm-send" ? (
                    <label className="flex items-center gap-2 text-sm">
                      <Checkbox
                        checked={includeDeliveryNotePhoto && Boolean(modalSourcePhoto)}
                        disabled={!modalSourcePhoto}
                        onCheckedChange={(value) => setIncludeDeliveryNotePhoto(Boolean(value))}
                      />
                      {bisSendOnly ? "Pievienot piegādes dokumentu" : "Pievienot pavadzīmes fotoattēlu"}
                    </label>
                  ) : null}
                  {!bisSendOnly ? <div className="space-y-4">
                      <div className="space-y-2 rounded-lg border bg-background p-3">
                        <div className="text-xs font-medium text-muted-foreground">Pielikums</div>
                        <div className="flex flex-wrap gap-2">
                          <div className="h-[135px] w-[135px] overflow-hidden rounded-md border border-dashed border-muted bg-muted/40 p-2">
                            <UploadButton endpoint="imageUploader" appearance={{button:"h-full w-full text-xs"}} content={{button:"Augšupielādēt"}} onClientUploadComplete={(res)=>{const url=getUploadThingFileUrl(res?.[0]); if(url){setModalSourcePhoto(url); setIncludeDeliveryNotePhoto(true)}}} />
                          </div>
                          {modalSourcePhoto ? ([{ id: "source-photo", name: "Pielikums", mimeType: "image/*", base64Data: "", kind: "sourcePhoto" as const }]).map((file) => (
                            <div key={`${file.kind}-${file.id}`} className="group relative h-[135px] w-[135px] overflow-hidden rounded-md border border-muted bg-background">
                              <Button
                                size="icon"
                                variant="ghost"
                                className="absolute right-1 top-1 z-10 hidden h-6 w-6 rounded-full bg-black/60 p-1 text-white opacity-0 transition-opacity hover:bg-black/80 md:flex md:group-hover:opacity-100"
                                onClick={() => {
                                  setModalSourcePhoto(null)
                                  setIncludeDeliveryNotePhoto(false)
                                }}
                                title={t.delete}
                                aria-label={t.delete}
                              >
                                <X className="h-4 w-4" />
                              </Button>
                              <a href={modalSourcePhoto} target="_blank" rel="noopener noreferrer" className="block h-full w-full">
                                <SourceDocumentPreview url={modalSourcePhoto} label={file.name} />
                              </a>
                              <div className="pointer-events-none absolute bottom-0 left-0 right-0 bg-black/50 p-1 text-[11px] text-white line-clamp-1">{file.name}</div>
                            </div>
                          )) : null}
                        </div>
                      </div>

                      <div className="space-y-2 rounded-lg border bg-background p-3">
                        <div className="text-xs font-medium text-muted-foreground">{t.declarationDocument}</div>
                        <div className="flex flex-wrap gap-2">
                          <div className="h-[135px] w-[135px] overflow-hidden rounded-md border border-dashed border-muted bg-muted/40 p-2">
                            <UploadButton endpoint="materialAttachmentUploader" appearance={{button:"h-full w-full text-xs"}} content={{button:"Augšupielādēt"}} onClientUploadComplete={(res)=>{const file=res?.[0]; const fileUrl=getUploadThingFileUrl(file); if(file&&fileUrl){setEditDraft({...editDraft,declarationAttachment:[...editDraft.declarationAttachment,{id:crypto.randomUUID(),name:file.name,mimeType:getAttachmentMimeType(file),fileUrl}]})}}} />
                          </div>
                          {editDraft.declarationAttachment.map((file) => ({ ...file, kind: "declaration" as const })).map((file) => (
                            <div key={`${file.kind}-${file.id}`} className="group relative h-[135px] w-[135px] overflow-hidden rounded-md border border-muted bg-background">
                              <Button
                                size="icon"
                                variant="ghost"
                                className="absolute right-1 top-1 z-10 hidden h-6 w-6 rounded-full bg-black/60 p-1 text-white opacity-0 transition-opacity hover:bg-black/80 md:flex md:group-hover:opacity-100"
                                onClick={() => setEditDraft({
                                  ...editDraft,
                                  declarationAttachment: editDraft.declarationAttachment.filter((item) => item.id !== file.id),
                                })}
                                title={t.delete}
                                aria-label={t.delete}
                              >
                                <X className="h-4 w-4" />
                              </Button>
                              {isPreviewableImage(file) ? (
                                <img
                                  src={toAttachmentDataUrl(file)}
                                  alt={file.name}
                                  className="h-full w-full object-cover transition-transform duration-200 group-hover:scale-105"
                                />
                              ) : (
                                <div className="flex h-full w-full items-center justify-center bg-muted px-2 text-center text-xs text-muted-foreground">
                                  {file.name}
                                </div>
                              )}
                              <div className="pointer-events-none absolute bottom-0 left-0 right-0 bg-black/50 p-1 text-[11px] text-white line-clamp-1">{file.name}</div>
                            </div>
                          ))}
                        </div>
                      </div>

                      <div className="space-y-2 rounded-lg border bg-background p-3">
                        <div className="text-xs font-medium text-muted-foreground">{t.agreement}</div>
                        <div className="flex flex-wrap gap-2">
                          <div className="h-[135px] w-[135px] overflow-hidden rounded-md border border-dashed border-muted bg-muted/40 p-2">
                            <UploadButton endpoint="materialAttachmentUploader" appearance={{button:"h-full w-full text-xs"}} content={{button:"Augšupielādēt"}} onClientUploadComplete={(res)=>{const file=res?.[0]; const fileUrl=getUploadThingFileUrl(file); if(file&&fileUrl){setEditDraft({...editDraft,agreementAttachment:[...editDraft.agreementAttachment,{id:crypto.randomUUID(),name:file.name,mimeType:getAttachmentMimeType(file),fileUrl}]})}}} />
                          </div>
                          {editDraft.agreementAttachment.map((file) => ({ ...file, kind: "agreement" as const })).map((file) => (
                            <div key={`${file.kind}-${file.id}`} className="group relative h-[135px] w-[135px] overflow-hidden rounded-md border border-muted bg-background">
                              <Button
                                size="icon"
                                variant="ghost"
                                className="absolute right-1 top-1 z-10 hidden h-6 w-6 rounded-full bg-black/60 p-1 text-white opacity-0 transition-opacity hover:bg-black/80 md:flex md:group-hover:opacity-100"
                                onClick={() => setEditDraft({
                                  ...editDraft,
                                  agreementAttachment: editDraft.agreementAttachment.filter((item) => item.id !== file.id),
                                })}
                                title={t.delete}
                                aria-label={t.delete}
                              >
                                <X className="h-4 w-4" />
                              </Button>
                              {isPreviewableImage(file) ? (
                                <img
                                  src={toAttachmentDataUrl(file)}
                                  alt={file.name}
                                  className="h-full w-full object-cover transition-transform duration-200 group-hover:scale-105"
                                />
                              ) : (
                                <div className="flex h-full w-full items-center justify-center bg-muted px-2 text-center text-xs text-muted-foreground">
                                  {file.name}
                                </div>
                              )}
                              <div className="pointer-events-none absolute bottom-0 left-0 right-0 bg-black/50 p-1 text-[11px] text-white line-clamp-1">{file.name}</div>
                            </div>
                          ))}
                        </div>
                      </div>
                    </div> : null}
                </>
              ) : null}
            </div>
          ) : null}
          <DialogFooter>
            <Button variant="outline" onClick={closeEditModal} disabled={editSaveLoading}>
              {t.cancel}
            </Button>
            <Button onClick={saveEditModal} disabled={editSaveLoading} aria-busy={editSaveLoading}>
              {editSaveLoading ? (
                <>
                  <RefreshCw className="mr-2 h-4 w-4 animate-spin" />
                  {editModalMode === "confirm-send" ? "Sūta..." : "..."}
                </>
              ) : (
                editModalMode === "confirm-send" ? "Apstiprināt un sūtīt" : t.save
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
