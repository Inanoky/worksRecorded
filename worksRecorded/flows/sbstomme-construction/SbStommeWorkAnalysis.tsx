"use client";

import {
	ArrowDown,
	ArrowDownUp,
	ArrowUp,
	ChevronDown,
	ChevronLeft,
	ChevronRight,
	Filter,
	RefreshCw,
} from "lucide-react";
import { Fragment, useCallback, useId, useMemo, useState } from "react";
import {
	type DiaryActiveFilter,
	DiaryActiveFilters,
} from "@/components/sitediary/DiaryActiveFilters";
import {
	SearchableFilterSelect,
	type SearchableFilterSelectOption,
} from "@/components/sitediary/SearchableDiaryFilterSelect";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { formatDiaryRecordId } from "@/lib/site-diary/record-id";
import { cn } from "@/lib/utils/utils";
import { getSbStommeDiaryAnalysis } from "@/server/actions/sbstomme-diary-analysis";
import type { ManagerRole } from "./permissions";
import { SbStommeCreateDiaryEntry } from "./SbStommeCreateDiaryEntry";
import { SbStommeLegacyReviewActions } from "./SbStommeLegacyReviewActions";
import {
	useSbStommeProjectCache,
	useSbStommeProjectData,
} from "./SbStommeProjectCache";
import {
	filterWorkDiaryRecords,
	groupWorkDiaryRecords,
	sortWorkDiaryRecords,
	summarizeWorkDiaryRecords,
	type WorkDiaryDimension,
	type WorkDiaryFilters,
	type WorkDiaryGroup,
	type WorkDiaryGroupSort,
	type WorkDiaryRecord,
	type WorkDiarySort,
	type WorkDiaryStatus,
	type WorkDiarySummary,
	workDiaryFacetCounts,
	workDiaryFilterOptions,
	workDiaryLabelOptions,
	workDiaryLocationKey,
} from "./work-diary-analysis";

const dimensions = ["floor", "work", "worker"] as const;
const filterDimensions = [...dimensions, "status"] as const;
const statuses = ["pending", "approved", "historical"] as const;
const pageSize = 50;
const fieldClass =
	"h-9 min-w-0 rounded-md border bg-background px-2.5 text-sm focus-visible:outline-2 focus-visible:outline-offset-2";
const cellClass = "px-3 py-2 align-middle";
const numericClass = `${cellClass} text-right tabular-nums whitespace-nowrap`;
const headClass =
	"px-3 py-2 text-left text-xs font-medium text-muted-foreground";

const copy = {
	lv: {
		floor: "Stāvs / lokācija",
		work: "Darbs",
		worker: "Darbinieks",
		allFloor: "Visas lokācijas",
		allWork: "Visi darbi",
		allWorker: "Visi darbinieki",
		status: "Statuss",
		allStatus: "Visi statusi",
		pending: "Gaida apstiprinājumu",
		approved: "Apstiprināts",
		historical: "Vēsturisks",
		from: "No datuma",
		through: "Līdz datumam",
		search: "Meklēt ierakstu",
		searchOptions: "Meklēt…",
		searchWork: "Meklēt darbu vai Forma 2 pozīciju…",
		filters: "Filtri",
		filterRegion: "Žurnāla filtri",
		diaryActions: "Žurnāla darbības",
		activeFilters: "Aktīvie filtri",
		removeFilter: "Noņemt filtru",
		selectedOptions: "atlasītas vērtības",
		matchingRecords: "atbilstoši ieraksti",
		showEmptyOptions: "Rādīt arī bez atbilstošiem ierakstiem",
		hideEmptyOptions: "Paslēpt bez atbilstošiem ierakstiem",
		noMatchingOptions: "Nav atbilstošu vērtību",
		clear: "Notīrīt filtrus",
		refresh: "Atjaunot ierakstus",
		refreshShort: "Atjaunot",
		refreshing: "Atjauno…",
		loading: "Ielādē darbu ierakstus…",
		error: "Darbu ierakstus nevar ielādēt. Pārbaudiet projekta piekļuvi.",
		retry: "Mēģināt vēlreiz",
		empty: "Atlasītajiem filtriem nav atbilstošu darbu ierakstu.",
		summary: "Atlasīto ierakstu kopsavilkums",
		records: "Ieraksti",
		hours: "Stundas",
		quantity: "Apjoms",
		forma2Quantity: "Apjoms (Forma 2)",
		cost: "Forma 2 darba izmaksas",
		other: "Izmaksas ārpus Forma 2",
		otherQuantity: "Apjoms ārpus Forma 2",
		withoutCost: "Bez izmaksu aprēķina",
		withoutHours: "Bez norādītām stundām",
		withoutQuantity: "Ieraksti bez Forma 2 apjoma",
		noForma2: "Projektam vēl nav importēta Forma 2.",
		date: "Datums",
		number: "Ieraksta nr.",
		entriesTitle: "Darbu ieraksti",
		analysisTitle: "Darbu analīze",
		group: "Grupa",
		grouping: "Grupēt pēc",
		groupLevel: "grupēšanas līmenis",
		none: "Nav",
		groupSort: "Grupu kārtošana",
		name: "Nosaukums",
		ascending: "Augošā secībā",
		descending: "Dilstošā secībā",
		drill: "Skatīt ierakstus",
		previous: "Iepriekšējā lapa",
		next: "Nākamā lapa",
		of: "no",
		outside: "Ārpus Forma 2",
		unitMissing: "bez mērv.",
		otherCostCount: "Ieraksti ārpus Forma 2",
		sharedQuantity: "Kopīgais apjoms",
		comparable:
			"Kopsummās ietverti visi atlasītie darba ieraksti. Izmaksām un apjomam izmantota Forma 2 faktiskā uzskaite.",
	},
	en: {
		floor: "Floor / location",
		work: "Work",
		worker: "Worker",
		allFloor: "All locations",
		allWork: "All works",
		allWorker: "All workers",
		status: "Status",
		allStatus: "All statuses",
		pending: "Pending approval",
		approved: "Approved",
		historical: "Historical",
		from: "From date",
		through: "To date",
		search: "Search records",
		searchOptions: "Search…",
		searchWork: "Search work or Forma 2 position…",
		filters: "Filters",
		filterRegion: "Diary filters",
		diaryActions: "Diary actions",
		activeFilters: "Active filters",
		removeFilter: "Remove filter",
		selectedOptions: "selected values",
		matchingRecords: "matching records",
		showEmptyOptions: "Show options without matching records",
		hideEmptyOptions: "Hide options without matching records",
		noMatchingOptions: "No matching options",
		clear: "Clear filters",
		refresh: "Refresh records",
		refreshShort: "Refresh",
		refreshing: "Refreshing…",
		loading: "Loading work records…",
		error: "Work records could not be loaded. Check project access.",
		retry: "Try again",
		empty: "No work records match the selected filters.",
		summary: "Filtered record summary",
		records: "Records",
		hours: "Hours",
		quantity: "Quantity",
		forma2Quantity: "Quantity (Forma 2)",
		cost: "Forma 2 work cost",
		other: "Cost outside Forma 2",
		otherQuantity: "Quantity outside Forma 2",
		withoutCost: "Records without calculated cost",
		withoutHours: "Records without reported hours",
		withoutQuantity: "Records without Forma 2 quantity",
		noForma2: "Forma 2 has not been imported for this project.",
		date: "Date",
		number: "Record no.",
		entriesTitle: "Work records",
		analysisTitle: "Work analysis",
		group: "Group",
		grouping: "Group by",
		groupLevel: "grouping level",
		none: "None",
		groupSort: "Sort groups",
		name: "Name",
		ascending: "Ascending",
		descending: "Descending",
		drill: "View records",
		previous: "Previous page",
		next: "Next page",
		of: "of",
		outside: "Outside Forma 2",
		unitMissing: "no unit",
		otherCostCount: "Records outside Forma 2",
		sharedQuantity: "Shared quantity",
		comparable:
			"Totals cover all filtered work records. Costs and quantities use the actual Forma 2 calculation.",
	},
};
type Language = keyof typeof copy;
type Labels = (typeof copy)[Language];
type Format = ReturnType<typeof createFormatters>;
type Path = { dimension: WorkDiaryDimension; key: string }[];

function createFormatters(language: Language) {
	const locale = language === "lv" ? "lv-LV" : "en-GB";
	const amount = new Intl.NumberFormat(locale, { maximumFractionDigits: 6 });
	const money = new Intl.NumberFormat(locale, {
		style: "currency",
		currency: "EUR",
	});
	const date = new Intl.DateTimeFormat(locale, {
		day: "2-digit",
		month: "2-digit",
		year: "numeric",
		timeZone: "UTC",
	});
	const unit = (value: string) =>
		value === "m2"
			? "m²"
			: value === "m3"
				? "m³"
				: value || copy[language].unitMissing;
	const quantity = (value: number | null, measure: string) =>
		value === null ? "—" : `${amount.format(value)} ${unit(measure)}`;
	return {
		number: (value: number | null) =>
			value === null ? "—" : amount.format(value),
		money: (value: number | null) =>
			value === null ? "—" : money.format(value),
		date: (value: string | null) =>
			value === null ? "—" : date.format(new Date(`${value}T00:00:00Z`)),
		quantity,
		quantities: (quantities: WorkDiarySummary["quantities"]) =>
			quantities
				.map(({ unit, amount }) => quantity(amount, unit))
				.join(" · ") || "—",
	};
}

function Summary({
	summary,
	format,
	t,
	hasForma2,
}: {
	summary: WorkDiarySummary;
	format: Format;
	t: Labels;
	hasForma2: boolean;
}) {
	return (
		<section aria-label={t.summary} className="space-y-2">
			<dl className="grid grid-cols-2 gap-px overflow-hidden rounded-lg border bg-border sm:grid-cols-4">
				{[
					[t.records, format.number(summary.count)],
					[t.hours, format.number(summary.hours)],
					[t.forma2Quantity, format.quantities(summary.quantities)],
					[t.cost, format.money(summary.actualWorkCost)],
				].map(([label, value]) => (
					<div
						key={label}
						className="min-w-0 space-y-1 bg-card px-3 py-3 sm:px-4"
					>
						<dt className="text-xs font-medium text-muted-foreground">
							{label}
						</dt>
						<dd className="break-words text-xl font-semibold tabular-nums tracking-tight sm:text-2xl">
							{value}
						</dd>
					</div>
				))}
			</dl>
			<div className="flex flex-wrap gap-x-5 gap-y-1 text-xs text-muted-foreground">
				{!hasForma2 && <span>{t.noForma2}</span>}
				{summary.unassignedCount > 0 && (
					<span>
						{t.otherCostCount} {summary.unassignedCount} · {t.other}{" "}
						<strong className="font-medium text-foreground">
							{format.money(summary.unassignedCost)}
						</strong>
					</span>
				)}
				{summary.otherQuantities.length > 0 && (
					<span>
						{t.otherQuantity}{" "}
						<strong className="font-medium text-foreground">
							{format.quantities(summary.otherQuantities)}
						</strong>
					</span>
				)}
				{summary.unpricedCount > 0 && (
					<span>
						{t.withoutCost} {summary.unpricedCount}
					</span>
				)}
				{summary.missingHoursCount > 0 && (
					<span>
						{t.withoutHours} {summary.missingHoursCount}
					</span>
				)}
				{summary.excludedQuantityCount > 0 && (
					<span>
						{t.withoutQuantity} {summary.excludedQuantityCount}
					</span>
				)}
			</div>
			<p className="text-xs text-muted-foreground">{t.comparable}</p>
		</section>
	);
}

const entryColumns = (
	t: Labels,
): { key: WorkDiarySort["by"]; title: string; numeric?: boolean }[] => [
	{ key: "number", title: t.number },
	{ key: "date", title: t.date },
	{ key: "floor", title: t.floor },
	{ key: "work", title: t.work },
	{ key: "worker", title: t.worker },
	{ key: "quantity", title: t.quantity, numeric: true },
	{ key: "hours", title: t.hours, numeric: true },
	{ key: "cost", title: t.cost, numeric: true },
	{ key: "unassignedCost", title: t.other, numeric: true },
	{ key: "status", title: t.status },
];

function RecordTable({
	records,
	page,
	setPage,
	sort,
	setSort,
	format,
	t,
	language,
	siteId,
	canManageTeam,
	labelFor,
	onApproved,
	onSaved,
}: {
	records: WorkDiaryRecord[];
	page: number;
	setPage: (page: number) => void;
	sort: WorkDiarySort;
	setSort: (sort: WorkDiarySort) => void;
	format: Format;
	t: Labels;
	language: Language;
	siteId: string;
	canManageTeam: boolean;
	labelFor: (
		dimension: WorkDiaryDimension,
		key: string,
		label: string,
	) => string;
	onApproved: (id: string, previous: string, revision: string) => void;
	onSaved: () => void;
}) {
	const sorted = useMemo(
		() => sortWorkDiaryRecords(records, sort),
		[records, sort],
	);
	const pages = Math.max(1, Math.ceil(sorted.length / pageSize));
	const current = Math.min(page, pages);
	const offset = (current - 1) * pageSize;
	return (
		<div className="overflow-hidden rounded-lg border">
			<div className="overflow-x-auto">
				<table
					aria-label={t.entriesTitle}
					className="w-full min-w-[70rem] text-left text-sm"
				>
					<thead className="border-b bg-muted/50">
						<tr>
							{entryColumns(t).map(({ key, title, numeric }) => {
								const active = sort.by === key;
								const Icon = !active
									? ArrowDownUp
									: sort.direction === "asc"
										? ArrowUp
										: ArrowDown;
								return (
									<th
										key={key}
										scope="col"
										aria-sort={
											active
												? sort.direction === "asc"
													? "ascending"
													: "descending"
												: "none"
										}
										className={cn(headClass, numeric && "text-right")}
									>
										<button
											type="button"
											className={cn(
												"inline-flex items-center gap-1 text-left hover:text-foreground",
												active && "text-foreground",
												numeric && "text-right",
											)}
											onClick={() => {
												setSort({
													by: key,
													direction: active
														? sort.direction === "asc"
															? "desc"
															: "asc"
														: numeric || key === "date" || key === "number"
															? "desc"
															: "asc",
												});
												setPage(1);
											}}
										>
											{title}
											<Icon aria-hidden="true" className="size-3 shrink-0" />
										</button>
									</th>
								);
							})}
						</tr>
					</thead>
					<tbody className="divide-y">
						{sorted.slice(offset, offset + pageSize).map((record) => (
							<tr key={record.id} className="hover:bg-muted/25">
								<td
									className={cn(
										cellClass,
										"whitespace-nowrap font-mono text-xs text-muted-foreground",
									)}
								>
									{formatDiaryRecordId(record.number)}
								</td>
								<td className={cn(cellClass, "whitespace-nowrap")}>
									{format.date(record.date)}
								</td>
								<td className={cellClass}>
									{labelFor("floor", record.floor.key, record.floor.label)}
								</td>
								<td className={cn(cellClass, "min-w-40 font-medium")}>
									{labelFor("work", record.work.key, record.work.label)}
									{!record.forma2PositionId && (
										<span className="mt-1 block text-xs font-normal text-muted-foreground">
											{t.outside}
										</span>
									)}
								</td>
								<td className={cellClass}>
									{labelFor("worker", record.worker.key, record.worker.label)}
								</td>
								<td className={numericClass}>
									{format.quantity(record.quantity, record.unit)}
									{record.sharedReportedQuantity !== undefined && (
										<span className="block text-xs text-muted-foreground">
											{t.sharedQuantity}{" "}
											{format.quantity(
												record.sharedReportedQuantity,
												record.unit,
											)}
										</span>
									)}
									{record.forma2Quantity === null &&
										record.quantity !== null && (
											<span className="block text-xs text-muted-foreground">
												{t.outside}
											</span>
										)}
								</td>
								<td className={numericClass}>{format.number(record.hours)}</td>
								<td className={numericClass}>
									{format.money(
										record.costPositionId ? record.actualCost : null,
									)}
								</td>
								<td className={numericClass}>
									{format.money(
										record.costPositionId ? null : record.actualCost,
									)}
								</td>
								<td className={cn(cellClass, "min-w-44")}>
									<div className="flex items-center justify-between gap-2">
										{record.status === "historical" && (
											<span className="whitespace-nowrap text-xs text-muted-foreground">
												{t.historical}
											</span>
										)}
										<SbStommeLegacyReviewActions
											compact
											siteId={siteId}
											entryId={record.id}
											language={language}
											review={
												record.status === "historical"
													? undefined
													: {
															status: record.status,
															revision: canManageTeam ? record.revision : null,
														}
											}
											onApproved={(previous, revision) =>
												onApproved(record.id, previous, revision)
											}
											onSaved={onSaved}
										/>
									</div>
								</td>
							</tr>
						))}
						{!sorted.length && (
							<tr>
								<td
									colSpan={entryColumns(t).length}
									className="px-4 py-10 text-center text-sm text-muted-foreground"
								>
									{t.empty}
								</td>
							</tr>
						)}
					</tbody>
				</table>
			</div>
			{sorted.length > pageSize && (
				<div className="flex flex-wrap items-center justify-between gap-2 border-t px-3 py-2 text-sm text-muted-foreground">
					<span>
						{offset + 1}–{Math.min(offset + pageSize, sorted.length)} {t.of}{" "}
						{sorted.length}
					</span>
					<div className="flex items-center gap-2">
						<Button
							variant="outline"
							type="button"
							size="icon"
							aria-label={t.previous}
							disabled={current === 1}
							onClick={() => setPage(current - 1)}
						>
							<ChevronLeft aria-hidden="true" />
						</Button>
						<span className="tabular-nums">
							{current} / {pages}
						</span>
						<Button
							variant="outline"
							type="button"
							size="icon"
							aria-label={t.next}
							disabled={current === pages}
							onClick={() => setPage(current + 1)}
						>
							<ChevronRight aria-hidden="true" />
						</Button>
					</div>
				</div>
			)}
		</div>
	);
}

function GroupRows({
	groups,
	path = [],
	expanded,
	toggle,
	drill,
	format,
	t,
	labelFor,
}: {
	groups: WorkDiaryGroup[];
	path?: Path;
	expanded: Set<string>;
	toggle: (key: string) => void;
	drill: (path: Path) => void;
	format: Format;
	t: Labels;
	labelFor: (
		dimension: WorkDiaryDimension,
		key: string,
		label: string,
	) => string;
}) {
	return groups.map((group) => {
		const nextPath = [...path, { dimension: group.dimension, key: group.key }];
		const key = JSON.stringify(nextPath);
		const open = expanded.has(key);
		const label = labelFor(group.dimension, group.key, group.label);
		return (
			<Fragment key={key}>
				<tr
					className={cn(
						"hover:bg-muted/35",
						path.length === 0 && "bg-muted/25 font-semibold",
					)}
				>
					<td
						className={cn(cellClass, "min-w-56")}
						style={{ paddingInlineStart: 12 + path.length * 22 }}
					>
						{group.children.length ? (
							<button
								type="button"
								aria-expanded={open}
								onClick={() => toggle(key)}
								className="inline-flex items-center gap-2 text-left hover:underline"
							>
								{open ? (
									<ChevronDown
										aria-hidden="true"
										className="size-4 shrink-0 text-muted-foreground"
									/>
								) : (
									<ChevronRight
										aria-hidden="true"
										className="size-4 shrink-0 text-muted-foreground"
									/>
								)}
								{label}
							</button>
						) : (
							<span className="pl-6">{label}</span>
						)}
					</td>
					<td className={numericClass}>{format.number(group.summary.count)}</td>
					<td className={cn(cellClass, "min-w-32 text-right tabular-nums")}>
						{format.quantities(group.summary.quantities)}
						{group.summary.otherQuantities.length > 0 && (
							<span className="block text-xs font-normal text-muted-foreground">
								{t.outside} · {format.quantities(group.summary.otherQuantities)}
							</span>
						)}
					</td>
					<td className={numericClass}>{format.number(group.summary.hours)}</td>
					<td className={numericClass}>
						{format.money(group.summary.actualWorkCost)}
						{group.summary.unpricedCount > 0 && (
							<span className="block text-xs font-normal text-muted-foreground">
								{t.withoutCost} {group.summary.unpricedCount}
							</span>
						)}
					</td>
					<td className={numericClass}>
						{group.summary.unassignedCount
							? format.money(group.summary.unassignedCost)
							: "—"}
					</td>
					<td className={cn(cellClass, "text-right")}>
						<Button
							type="button"
							size="sm"
							variant="ghost"
							className="whitespace-nowrap font-normal text-muted-foreground"
							onClick={() => drill(nextPath)}
						>
							{t.drill}
							<ChevronRight aria-hidden="true" className="size-3" />
						</Button>
					</td>
				</tr>
				{open && (
					<GroupRows
						groups={group.children}
						path={nextPath}
						expanded={expanded}
						toggle={toggle}
						drill={drill}
						format={format}
						t={t}
						labelFor={labelFor}
					/>
				)}
			</Fragment>
		);
	});
}

export function SbStommeWorkAnalysis({
	siteId,
	role,
	language,
	locations,
	mode,
	active,
	onShowEntries,
	onChanged,
}: {
	siteId: string;
	role?: ManagerRole;
	language: Language;
	locations: string[];
	mode: "entries" | "analysis";
	active: boolean;
	onShowEntries: () => void;
	onChanged: () => void;
}) {
	const t = copy[language];
	const searchId = useId();
	const format = useMemo(() => createFormatters(language), [language]);
	const cache = useSbStommeProjectCache();
	const load = useCallback(() => getSbStommeDiaryAnalysis(siteId), [siteId]);
	const { data, refreshing, failed, reload, patch } = useSbStommeProjectData(
		cache.workAnalysis,
		{
			siteId,
			role,
			load,
			enabled: active,
			revalidateOnOpen: load,
			poll: load,
		},
	);
	const [filters, setFilters] = useState<WorkDiaryFilters>({});
	const [page, setPage] = useState(1);
	const [sort, setSort] = useState<WorkDiarySort>({
		by: "date",
		direction: "desc",
	});
	const [grouping, setGrouping] = useState<WorkDiaryDimension[]>([
		...dimensions,
	]);
	const [groupSort, setGroupSort] = useState<WorkDiaryGroupSort>({
		by: "label",
		direction: "asc",
	});
	const [expanded, setExpanded] = useState<Set<string>>(new Set());
	const options = useMemo(
		() =>
			Object.fromEntries(
				dimensions.map((dimension) => [
					dimension,
					dimension === "floor"
						? workDiaryLabelOptions(
								locations.map((label) => ({
									key: workDiaryLocationKey(label),
									label,
								})),
							)
						: workDiaryFilterOptions(data?.records ?? [], dimension),
				]),
			) as Record<WorkDiaryDimension, { value: string; label: string }[]>,
		[data, locations],
	);
	const filterOptions = useMemo(() => {
		const records = data?.records ?? [];
		return Object.fromEntries(
			filterDimensions.map((dimension) => {
				const counts = workDiaryFacetCounts(records, filters, dimension);
				const base =
					dimension === "status"
						? statuses.map((value) => ({ value, label: t[value] }))
						: options[dimension];
				const choices = new Map<string, SearchableFilterSelectOption>(
					base.map((option) => [
						option.value,
						{ ...option, count: counts.get(option.value) ?? 0 },
					]),
				);
				for (const value of filters[dimension] ?? []) {
					if (choices.has(value)) continue;
					const label =
						dimension === "floor"
							? records.find(({ floor }) => floor.key === value)?.floor.label
							: undefined;
					choices.set(value, {
						value,
						label: label ?? value,
						count: counts.get(value) ?? 0,
					});
				}
				return [dimension, Array.from(choices.values())];
			}),
		) as Record<
			(typeof filterDimensions)[number],
			SearchableFilterSelectOption[]
		>;
	}, [data, filters, options, t]);
	const labelsByKey = useMemo(
		() =>
			Object.fromEntries(
				dimensions.map((dimension) => [
					dimension,
					new Map(options[dimension].map(({ value, label }) => [value, label])),
				]),
			) as Record<WorkDiaryDimension, Map<string, string>>,
		[options],
	);
	const labelFor = (
		dimension: WorkDiaryDimension,
		key: string,
		label: string,
	) => labelsByKey[dimension].get(key) ?? label;
	const selected = useMemo(
		() => filterWorkDiaryRecords(data?.records ?? [], filters),
		[data, filters],
	);
	const summary = useMemo(
		() => summarizeWorkDiaryRecords(selected),
		[selected],
	);
	const groups = useMemo(
		() =>
			mode === "analysis"
				? groupWorkDiaryRecords(selected, grouping, groupSort)
				: [],
		[selected, grouping, groupSort, mode],
	);

	function changeFilters(next: WorkDiaryFilters) {
		setFilters((current) => ({ ...current, ...next }));
		setPage(1);
	}

	function changeGrouping(index: number, value: WorkDiaryDimension | "") {
		setGrouping((current) => {
			const next = [...current];
			if (!value) return next.filter((_, position) => position !== index);
			const existing = next.indexOf(value);
			if (existing >= 0) {
				if (index === next.length) return next;
				[next[index], next[existing]] = [next[existing], next[index]];
			} else next[index] = value;
			return next;
		});
		setExpanded(new Set());
	}

	function drill(path: Path) {
		changeFilters(
			Object.fromEntries(path.map(({ dimension, key }) => [dimension, [key]])),
		);
		onShowEntries();
	}

	function refreshAfterChange(mediaChanged = false) {
		cache.diary.invalidate(siteId);
		cache.forma2.invalidate(siteId);
		cache.reportPeople.invalidate(siteId);
		if (mediaChanged) cache.gallery.invalidate(siteId);
		reload();
		onChanged();
	}

	function approved(id: string, previous: string, revision: string) {
		patch((current) => ({
			...current,
			records: current.records.map((record) =>
				record.id === id && record.revision === previous
					? { ...record, revision, status: "approved" }
					: record,
			),
		}));
		refreshAfterChange();
	}

	const activeFilters: DiaryActiveFilter[] = filterDimensions.flatMap(
		(dimension) => {
			const selectedValues = filters[dimension] ?? [];
			if (!selectedValues.length) return [];
			const labels = selectedValues.map(
				(value) =>
					filterOptions[dimension].find((option) => option.value === value)
						?.label ?? value,
			);
			return [
				{
					key: dimension,
					label: t[dimension],
					value:
						labels.length > 1
							? `${labels.length} ${t.selectedOptions}`
							: labels[0],
					details: labels.join(", "),
					onRemove: () => changeFilters({ [dimension]: [] }),
				},
			];
		},
	);
	for (const key of ["from", "through"] as const) {
		const value = filters[key];
		if (value)
			activeFilters.push({
				key,
				label: t[key],
				value: format.date(value),
				onRemove: () => changeFilters({ [key]: "" }),
			});
	}
	if (filters.search?.trim())
		activeFilters.push({
			key: "search",
			label: t.search,
			value: filters.search,
			onRemove: () => changeFilters({ search: "" }),
		});

	if (failed)
		return (
			<div
				role="alert"
				className="flex flex-wrap items-center gap-3 rounded-lg border p-4 text-sm"
			>
				{t.error}
				<Button variant="outline" size="sm" onClick={reload}>
					{t.retry}
				</Button>
			</div>
		);
	if (!data)
		return (
			<output className="flex items-center gap-2 p-4 text-sm text-muted-foreground">
				<RefreshCw
					className="size-4 motion-safe:animate-spin"
					aria-hidden="true"
				/>
				{t.loading}
			</output>
		);

	return (
		<div className="space-y-4">
			<div
				role="group"
				aria-label={t.diaryActions}
				className="flex flex-wrap items-center justify-end gap-2"
			>
				<Button
					type="button"
					size="sm"
					variant="outline"
					aria-label={refreshing ? t.refreshing : t.refresh}
					disabled={refreshing}
					onClick={reload}
				>
					<RefreshCw
						aria-hidden="true"
						className={cn("size-4", refreshing && "motion-safe:animate-spin")}
					/>
					<span className="sm:hidden">
						{refreshing ? t.refreshing : t.refreshShort}
					</span>
					<span className="hidden sm:inline">
						{refreshing ? t.refreshing : t.refresh}
					</span>
				</Button>
				{mode === "entries" && data.canManageTeam && (
					<SbStommeCreateDiaryEntry
						key={siteId}
						siteId={siteId}
						language={language}
						onSaved={() => refreshAfterChange(true)}
					/>
				)}
			</div>
			<section
				aria-label={t.filterRegion}
				className="rounded-lg border bg-card p-3 sm:p-4"
			>
				<div className="mb-3 flex flex-wrap items-center justify-between gap-2">
					<div className="flex items-center gap-2 text-sm font-medium">
						<Filter aria-hidden="true" className="size-4" />
						{t.filters}
						{activeFilters.length > 0 && (
							<Badge variant="secondary">{activeFilters.length}</Badge>
						)}
					</div>
					<div className="ml-auto flex flex-wrap items-center gap-1">
						<Button
							type="button"
							size="sm"
							variant="ghost"
							onClick={() => {
								setFilters({});
								setPage(1);
							}}
						>
							{t.clear}
						</Button>
					</div>
				</div>
				<div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
					{dimensions.map((dimension) => (
						<div key={dimension} className="min-w-0 space-y-1">
							<div className="text-xs font-medium text-muted-foreground">
								{t[dimension]}
							</div>
							<SearchableFilterSelect
								multiple
								value={filters[dimension] ?? []}
								options={filterOptions[dimension]}
								allLabel={
									t[
										dimension === "floor"
											? "allFloor"
											: dimension === "work"
												? "allWork"
												: "allWorker"
									]
								}
								placeholder={t[dimension]}
								searchPlaceholder={
									dimension === "work" ? t.searchWork : t.searchOptions
								}
								emptyLabel={t.noMatchingOptions}
								highlightSelection
								countLabel={t.matchingRecords}
								emptyOptionsToggle={
									dimension === "floor"
										? undefined
										: { show: t.showEmptyOptions, hide: t.hideEmptyOptions }
								}
								onValueChange={(values) =>
									changeFilters({ [dimension]: values })
								}
							/>
						</div>
					))}
					<div className="min-w-0 space-y-1">
						<div className="text-xs font-medium text-muted-foreground">
							{t.status}
						</div>
						<SearchableFilterSelect
							multiple
							value={filters.status ?? []}
							options={filterOptions.status}
							allLabel={t.allStatus}
							placeholder={t.status}
							searchPlaceholder={t.searchOptions}
							emptyLabel={t.noMatchingOptions}
							highlightSelection
							countLabel={t.matchingRecords}
							emptyOptionsToggle={{
								show: t.showEmptyOptions,
								hide: t.hideEmptyOptions,
							}}
							onValueChange={(values) =>
								changeFilters({ status: values as WorkDiaryStatus[] })
							}
						/>
					</div>
				</div>
				<div className="mt-3 grid grid-cols-1 items-end gap-3 min-[375px]:grid-cols-2 sm:flex sm:flex-wrap">
					<label className="grid min-w-0 gap-1 text-xs font-medium text-muted-foreground sm:w-44 sm:flex-none">
						{t.from}
						<input
							type="date"
							className={cn(fieldClass, "w-full")}
							value={filters.from ?? ""}
							max={filters.through || undefined}
							onChange={(event) => changeFilters({ from: event.target.value })}
						/>
					</label>
					<label className="grid min-w-0 gap-1 text-xs font-medium text-muted-foreground sm:w-44 sm:flex-none">
						{t.through}
						<input
							type="date"
							className={cn(fieldClass, "w-full")}
							value={filters.through ?? ""}
							min={filters.from || undefined}
							onChange={(event) =>
								changeFilters({ through: event.target.value })
							}
						/>
					</label>
					<label
						htmlFor={searchId}
						className="col-span-full grid w-64 min-w-0 max-w-full flex-none gap-1 text-xs font-medium text-muted-foreground"
					>
						{t.search}
						<Input
							id={searchId}
							value={filters.search ?? ""}
							onChange={(event) =>
								changeFilters({ search: event.target.value })
							}
							className="h-9"
						/>
					</label>
				</div>
				<DiaryActiveFilters
					items={activeFilters}
					label={t.activeFilters}
					removeLabel={t.removeFilter}
					className="mt-3 border-t pt-3"
				/>
			</section>
			<Summary
				summary={summary}
				format={format}
				t={t}
				hasForma2={data.hasForma2}
			/>
			{mode === "entries" ? (
				<RecordTable
					records={selected}
					page={page}
					setPage={setPage}
					sort={sort}
					setSort={setSort}
					format={format}
					t={t}
					language={language}
					siteId={siteId}
					canManageTeam={data.canManageTeam}
					labelFor={labelFor}
					onApproved={approved}
					onSaved={() => refreshAfterChange(true)}
				/>
			) : (
				<div className="overflow-hidden rounded-lg border">
					<div className="flex flex-wrap items-end justify-between gap-3 border-b bg-muted/25 px-3 py-3">
						<div className="flex flex-wrap items-end gap-2">
							<span className="self-center text-sm font-medium">
								{t.grouping}
							</span>
							{dimensions
								.slice(0, Math.min(grouping.length + 1, dimensions.length))
								.map((level, index) => (
									<select
										key={level}
										aria-label={`${index + 1}. ${t.groupLevel}`}
										value={grouping[index] ?? ""}
										className={fieldClass}
										onChange={(event) =>
											changeGrouping(
												index,
												event.target.value as WorkDiaryDimension | "",
											)
										}
									>
										{index > 0 && <option value="">{t.none}</option>}
										{dimensions
											.filter(
												(dimension) =>
													index < grouping.length ||
													!grouping.includes(dimension),
											)
											.map((dimension) => (
												<option key={dimension} value={dimension}>
													{t[dimension]}
												</option>
											))}
									</select>
								))}
						</div>
						<div className="flex flex-wrap items-center gap-2">
							<label className="flex items-center gap-2 text-sm text-muted-foreground">
								{t.groupSort}
								<select
									className={fieldClass}
									value={groupSort.by}
									onChange={(event) => {
										const by = event.target.value as WorkDiaryGroupSort["by"];
										setGroupSort({
											by,
											direction: by === "label" ? "asc" : "desc",
										});
									}}
								>
									<option value="label">{t.name}</option>
									<option value="hours">{t.hours}</option>
									<option value="cost">{t.cost}</option>
									<option value="unassignedCost">{t.other}</option>
									<option value="count">{t.records}</option>
								</select>
							</label>
							<Button
								type="button"
								size="icon"
								variant="outline"
								aria-label={
									groupSort.direction === "asc" ? t.ascending : t.descending
								}
								onClick={() =>
									setGroupSort((current) => ({
										...current,
										direction: current.direction === "asc" ? "desc" : "asc",
									}))
								}
							>
								{groupSort.direction === "asc" ? (
									<ArrowUp aria-hidden="true" />
								) : (
									<ArrowDown aria-hidden="true" />
								)}
							</Button>
						</div>
					</div>
					<div className="overflow-x-auto">
						<table
							aria-label={t.analysisTitle}
							className="w-full min-w-[55rem] text-sm"
						>
							<thead className="border-b bg-muted/50">
								<tr>
									<th className={headClass} scope="col">
										{t.group}
									</th>
									{[t.records, t.forma2Quantity, t.hours, t.cost, t.other].map(
										(label) => (
											<th
												key={label}
												scope="col"
												className={cn(headClass, "text-right")}
											>
												{label}
											</th>
										),
									)}
									<th scope="col" className={headClass} aria-label={t.drill} />
								</tr>
							</thead>
							<tbody className="divide-y">
								<GroupRows
									groups={groups}
									expanded={expanded}
									toggle={(key) =>
										setExpanded((current) => {
											const next = new Set(current);
											if (next.has(key)) next.delete(key);
											else next.add(key);
											return next;
										})
									}
									drill={drill}
									format={format}
									t={t}
									labelFor={labelFor}
								/>
								{!groups.length && (
									<tr>
										<td
											colSpan={7}
											className="px-4 py-10 text-center text-sm text-muted-foreground"
										>
											{t.empty}
										</td>
									</tr>
								)}
							</tbody>
						</table>
					</div>
				</div>
			)}
		</div>
	);
}
