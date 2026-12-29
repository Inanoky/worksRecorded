"use client";

import {
	ArrowDown,
	ArrowDownToLine,
	ArrowLeftRight,
	ArrowUp,
	ArrowUpDown,
	Ellipsis,
	FileSpreadsheet,
	History,
	Plus,
	Search,
	Wrench,
} from "lucide-react";
import {
	type FormEvent,
	type ReactNode,
	useCallback,
	useEffect,
	useId,
	useMemo,
	useRef,
	useState,
} from "react";
import { Button } from "@/components/ui/button";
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
import { StickyTableScroll } from "@/components/ui/sticky-table-scroll";
import { useSbSection } from "../SbWorkspaceData";
import { InventoryPersonPicker } from "./InventoryPersonPicker";
import {
	columnLabels,
	type InventoryColumn,
	type InventorySort,
	inventoryColumns,
	sortInventory,
} from "./inventory-sort";
import {
	changeLabels,
	type ImportTool,
	type InventoryData,
	type InventoryTool,
	inventoryDatePickerValue,
	type LocationKind,
	locationFilterKey,
	locationLabel,
	normalizedText,
	normalizeInventoryDate,
	responsiblePersonLabel,
	responsiblePersonStatus,
	serialCounts,
	type ToolBulkEdit,
	type ToolEdit,
	type ToolHistory,
	type ToolPerson,
	type ToolProject,
	type ToolWriteOff,
	toolPersonOptionLabel,
	toolWarnings,
} from "./model";
import { ToolPhotoInput, ToolThumbnail } from "./ToolPhoto";
import {
	type TransferDecision,
	type TransferRequest,
	transferApprovalSummary,
	transferItemOutcomeLabels,
	transferStatusLabels,
} from "./transfer-model";

const selectClass =
	"h-9 w-full rounded-md border border-input bg-background px-3 text-sm shadow-xs";
const cellClass = "px-3 py-3 align-top";
const headers = Object.values(inventoryColumns);

function SortHeader({
	column,
	sort,
	onSort,
}: {
	column: InventoryColumn;
	sort: InventorySort | null;
	onSort: (sort: InventorySort) => void;
}) {
	const current = sort?.key === column ? sort.direction : "none";
	const next = current === "ascending" ? "descending" : "ascending";
	const Icon =
		current === "none"
			? ArrowUpDown
			: current === "ascending"
				? ArrowUp
				: ArrowDown;
	return (
		<th
			scope="col"
			aria-sort={current}
			className="whitespace-nowrap font-medium"
		>
			<button
				type="button"
				className="group flex w-full items-center gap-1.5 px-3 py-3 hover:bg-muted hover:text-foreground aria-[pressed=true]:text-foreground"
				aria-pressed={current !== "none"}
				title={
					next === "ascending"
						? "Kārtot augošā secībā"
						: "Kārtot dilstošā secībā"
				}
				onClick={() => onSort({ key: column, direction: next })}
			>
				{columnLabels[column]}{" "}
				<Icon
					aria-hidden
					className={
						current === "none"
							? "size-3.5 opacity-50 group-hover:opacity-100"
							: "size-3.5"
					}
				/>
			</button>
		</th>
	);
}

async function inventoryJson<T>(url: string, init?: RequestInit): Promise<T> {
	const response = await fetch(url, { cache: "no-store", ...init });
	const data = await response.json();
	if (!response.ok)
		throw new Error(data.error ?? "Neizdevās izpildīt darbību.");
	return data as T;
}

function errorMessage(error: unknown) {
	return error instanceof Error ? error.message : "Neizdevās izpildīt darbību.";
}

function assignmentHistoryName(
	name: string | null,
	key: string | null,
	distinguish: boolean,
) {
	if (!name) return "Nav norādīta";
	if (!distinguish || !key) return name;
	return `${name} (${key.startsWith("worker:") ? "Darbinieks" : "Vadītājs"}, ID ${key.slice(-8)})`;
}

function FilterSelect({
	compact,
	label,
	allLabel,
	className,
	value,
	onChange,
	children,
}: {
	compact: boolean;
	label: string;
	allLabel: string;
	className: string;
	value: string;
	onChange: (value: string) => void;
	children: ReactNode;
}) {
	const empty = compact && value === "all";
	return (
		<label className={`${className} space-y-1.5 text-sm font-medium`}>
			{!compact && label}
			<select
				aria-label={label}
				className={
					empty
						? `${selectClass} text-gray-400 [&_option]:text-foreground [&_optgroup]:text-foreground`
						: selectClass
				}
				value={value}
				onChange={(event) => onChange(event.target.value)}
			>
				<option value="all">{empty ? label : allLabel}</option>
				{children}
			</select>
		</label>
	);
}

function LocationOptions({
	projects,
	allowUnmapped = true,
}: {
	projects: ToolProject[];
	allowUnmapped?: boolean;
}) {
	return (
		<>
			<optgroup label="Objekti">
				{projects.map((project) => (
					<option key={project.id} value={`project:${project.id}`}>
						{project.name}
					</option>
				))}
			</optgroup>
			<optgroup label="Citas vietas">
				<option value="warehouse">Noliktava</option>
				<option value="repair">Remonts</option>
				<option value="unknown">Nav norādīta</option>
				{allowUnmapped && <option value="unmapped">Nepiesaistīta vieta</option>}
			</optgroup>
		</>
	);
}

function InventoryRowActions({
	tool,
	archived,
	onOpen,
}: {
	tool: InventoryTool;
	archived: boolean;
	onOpen: (trigger: HTMLButtonElement | null) => void;
}) {
	const trigger = useRef<HTMLButtonElement>(null);
	const openRequested = useRef(false);
	return (
		<DropdownMenu>
			<DropdownMenuTrigger asChild>
				<Button
					ref={trigger}
					type="button"
					size="icon"
					variant="ghost"
					className="size-8"
					aria-label={["Instrumenta darbības", tool.name, tool.serialNumber]
						.filter(Boolean)
						.join(" — ")}
				>
					<Ellipsis className="size-4" aria-hidden="true" />
				</Button>
			</DropdownMenuTrigger>
			<DropdownMenuContent
				align="end"
				onCloseAutoFocus={(event) => {
					if (!openRequested.current) return;
					event.preventDefault();
					openRequested.current = false;
					onOpen(trigger.current);
				}}
			>
				<DropdownMenuItem
					onSelect={() => {
						openRequested.current = true;
					}}
				>
					{archived ? "Apskatīt" : "Atvērt"}
				</DropdownMenuItem>
			</DropdownMenuContent>
		</DropdownMenu>
	);
}

function InventoryTable({
	endpoint,
	direct,
	sort,
	onSort,
	onHistory,
	tools,
	projects,
	people,
	archived,
	onEdit,
	counts,
	selectedIds,
	onSelect,
	onSelectAll,
}: {
	endpoint: string;
	direct: boolean;
	sort: InventorySort | null;
	onSort: (sort: InventorySort) => void;
	onHistory: (tool: InventoryTool) => void;
	tools: InventoryTool[];
	projects: ToolProject[];
	people: ToolPerson[];
	archived: boolean;
	onEdit: (tool: InventoryTool, trigger?: HTMLButtonElement | null) => void;
	counts: Map<string, number>;
	selectedIds: Set<string>;
	onSelect: (id: string, checked: boolean) => void;
	onSelectAll: (checked: boolean) => void;
}) {
	const columns: InventoryColumn[] = Object.keys(
		inventoryColumns,
	) as InventoryColumn[];
	if (direct) columns.unshift("photo");
	if (archived) columns.push("writtenOffAt");
	const selectedCount = tools.filter((tool) => selectedIds.has(tool.id)).length;
	return (
		<StickyTableScroll
			className="overflow-clip rounded-lg border bg-card"
			label="Instrumentu tabulas horizontālā ritināšana"
		>
			<table className="w-full text-left text-sm">
				<thead className="border-b bg-muted/50 text-xs font-medium text-muted-foreground">
					<tr>
						{!archived && (
							<th scope="col" className="w-10 px-3 py-3">
								<Checkbox
									aria-label="Atlasīt visus redzamos instrumentus"
									disabled={!tools.length}
									checked={
										selectedCount === 0
											? false
											: selectedCount === tools.length
												? true
												: "indeterminate"
									}
									onCheckedChange={(checked) => onSelectAll(checked === true)}
								/>
							</th>
						)}
						{columns.map((column) =>
							direct ? (
								<SortHeader
									key={column}
									column={column}
									sort={sort}
									onSort={onSort}
								/>
							) : (
								<th
									key={column}
									scope="col"
									className="px-3 py-3 whitespace-nowrap font-medium"
								>
									{columnLabels[column]}
								</th>
							),
						)}
						{direct && (
							<SortHeader column="history" sort={sort} onSort={onSort} />
						)}
						<th scope="col" className="px-3 py-3 text-center font-medium">
							Darbības
						</th>
					</tr>
				</thead>
				<tbody className="divide-y">
					{tools.map((tool) => {
						const warnings = toolWarnings(tool, counts);
						const assignmentStatus = responsiblePersonStatus(tool, people);
						return (
							<tr
								key={tool.id}
								data-selected={selectedIds.has(tool.id)}
								className="hover:bg-muted/30 data-[selected=true]:bg-primary/10"
							>
								{!archived && (
									<td className={cellClass}>
										<Checkbox
											aria-label={`Atlasīt ${tool.name}${tool.serialNumber ? ` (${tool.serialNumber})` : ""}`}
											checked={selectedIds.has(tool.id)}
											onCheckedChange={(checked) =>
												onSelect(tool.id, checked === true)
											}
										/>
									</td>
								)}
								{direct && (
									<td className="px-3 py-2 align-middle">
										<ToolThumbnail
											key={tool.photoUpdatedAt}
											tool={tool}
											endpoint={endpoint}
											onEdit={() => onEdit(tool)}
										/>
									</td>
								)}
								<td className={`${cellClass} min-w-48 max-w-72`}>
									<button
										type="button"
										className="text-left font-medium hover:underline"
										onClick={() => onEdit(tool)}
									>
										{tool.name}
									</button>
									{warnings.length > 0 && (
										<div
											className="mt-1 text-[11px] leading-4 text-muted-foreground"
											title={warnings.join(", ")}
										>
											{warnings.join(" · ")}
										</div>
									)}
								</td>
								<td className={`${cellClass} whitespace-nowrap`}>
									{tool.model ?? "—"}
								</td>
								<td className={cellClass}>{tool.manufacturer ?? "—"}</td>
								<td
									className={`${cellClass} whitespace-nowrap font-mono text-xs`}
								>
									{tool.serialNumber ?? "—"}
								</td>
								<td className={`${cellClass} whitespace-nowrap`}>
									{tool.owner ?? "—"}
								</td>
								<td className={`${cellClass} whitespace-nowrap`}>
									{tool.purchaseDate ?? "—"}
								</td>
								<td className={`${cellClass} whitespace-nowrap`}>
									{tool.warrantyUntil ?? "—"}
								</td>
								<td className={`${cellClass} min-w-36`}>
									<span
										className={
											locationFilterKey(tool) === "unmapped" ||
											tool.locationKind === "unknown"
												? "text-amber-700 dark:text-amber-400"
												: "font-medium"
										}
									>
										{locationLabel(tool, projects)}
									</span>
									{locationFilterKey(tool) === "unmapped" && (
										<p className="text-xs text-muted-foreground">
											Jāpiesaista objektam
										</p>
									)}
								</td>
								<td className={`${cellClass} min-w-28`}>
									{(archived
										? tool.responsiblePerson
										: responsiblePersonLabel(tool, people)) ?? "—"}
									{!archived && assignmentStatus === "unlinked" && (
										<p className="mt-1 text-xs text-amber-700 dark:text-amber-400">
											Jāpiesaista persona
										</p>
									)}
									{!archived && assignmentStatus === "unavailable" && (
										<p className="mt-1 text-xs text-amber-700 dark:text-amber-400">
											Persona vairs nav pieejama
										</p>
									)}
								</td>
								{archived && (
									<td className={`${cellClass} min-w-32`}>
										<p className="font-medium">
											{tool.writtenOffAt
												? new Date(tool.writtenOffAt).toLocaleDateString(
														"lv-LV",
													)
												: "—"}
										</p>
										<p className="text-xs text-muted-foreground">
											{tool.writtenOffByName}
										</p>
										<p className="mt-1 text-xs">{tool.writeOffReason}</p>
									</td>
								)}
								{direct && (
									<td className="px-3 py-2 align-middle">
										<Button
											type="button"
											size="sm"
											variant="ghost"
											className="gap-1.5 text-muted-foreground tabular-nums hover:text-foreground"
											aria-label={["Vēsture", tool.name, tool.serialNumber]
												.filter(Boolean)
												.join(" — ")}
											onClick={() => onHistory(tool)}
										>
											<History className="size-4" />
											{tool.historyCount ?? 0}
										</Button>
									</td>
								)}
								<td className="px-3 py-2 text-center align-middle">
									<InventoryRowActions
										tool={tool}
										archived={archived}
										onOpen={(trigger) => onEdit(tool, trigger)}
									/>
								</td>
							</tr>
						);
					})}
				</tbody>
			</table>
			{!tools.length && (
				<div className="flex flex-col items-center gap-2 px-4 py-14 text-center">
					<Wrench className="size-7 text-muted-foreground" />
					<p className="font-medium">Nav atrastu instrumentu</p>
					<p className="text-sm text-muted-foreground">
						Mainiet filtru vai pievienojiet instrumentus.
					</p>
				</div>
			)}
		</StickyTableScroll>
	);
}

function ImportPanel({
	endpoint,
	projects,
	onClose,
	onImported,
}: {
	endpoint: string;
	projects: ToolProject[];
	onClose: () => void;
	onImported: (count: number) => void;
}) {
	const fileInputId = useId();
	const [file, setFile] = useState<File | null>(null);
	const [rows, setRows] = useState<ImportTool[]>([]);
	const [selection, setSelection] = useState<Set<string>>(new Set());
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState("");
	const available = rows.filter((row) => !row.alreadyImported);

	async function submit(mode: "preview" | "import") {
		if (!file) return;
		setBusy(true);
		setError("");
		try {
			const body = new FormData();
			body.set("file", file);
			body.set("mode", mode);
			if (mode === "preview") {
				const data = await inventoryJson<{ rows: ImportTool[] }>(endpoint, {
					method: "POST",
					body,
				});
				setRows(data.rows);
				setSelection(
					new Set(
						data.rows
							.filter((row) => !row.alreadyImported)
							.map((row) => row.sourceKey),
					),
				);
			} else {
				body.set("selection", JSON.stringify([...selection]));
				const data = await inventoryJson<{ imported: number }>(endpoint, {
					method: "POST",
					body,
				});
				onImported(data.imported);
			}
		} catch (error) {
			setError(errorMessage(error));
		} finally {
			setBusy(false);
		}
	}

	return (
		<section
			className="space-y-4 rounded-lg border bg-card p-4 sm:p-5"
			aria-label="Excel imports"
		>
			<div className="flex flex-wrap items-start justify-between gap-3">
				<div>
					<h2 className="flex items-center gap-2 text-lg font-semibold">
						<FileSpreadsheet className="size-5" /> Excel imports
					</h2>
					<p className="mt-1 text-sm text-muted-foreground">
						Ielādējiet instrumentu sarakstu (.xlsx), pārbaudiet nolasītos datus
						un apstipriniet izvēlētās rindas.
					</p>
				</div>
				<Button variant="ghost" onClick={onClose} disabled={busy}>
					Aizvērt
				</Button>
			</div>
			<div className="flex flex-wrap items-end gap-3">
				<label
					htmlFor={fileInputId}
					className="min-w-0 flex-1 space-y-1.5 text-sm font-medium"
				>
					Excel fails
					<Input
						id={fileInputId}
						type="file"
						accept=".xlsx"
						disabled={busy}
						onChange={(event) => {
							setFile(event.target.files?.[0] ?? null);
							setRows([]);
							setSelection(new Set());
							setError("");
						}}
					/>
				</label>
				<Button
					type="button"
					variant="outline"
					disabled={!file || busy}
					onClick={() => void submit("preview")}
				>
					{busy && !rows.length ? "Nolasa failu…" : "Priekšskatīt"}
				</Button>
			</div>
			{error && (
				<p role="alert" className="text-sm text-destructive">
					{error}
				</p>
			)}
			{rows.length > 0 && (
				<>
					<div className="flex flex-wrap items-center justify-between gap-2">
						<p className="text-sm">
							<strong>{rows.length}</strong> nolasītas rindas ·{" "}
							<strong>{selection.size}</strong> atlasītas ·{" "}
							{rows.length - available.length} jau importētas
						</p>
						<label className="flex items-center gap-2 text-sm">
							<input
								type="checkbox"
								className="size-4 accent-primary"
								disabled={busy || !available.length}
								checked={
									available.length > 0 &&
									available.every((row) => selection.has(row.sourceKey))
								}
								onChange={(event) =>
									setSelection(
										new Set(
											event.target.checked
												? available.map((row) => row.sourceKey)
												: [],
										),
									)
								}
							/>
							Atlasīt visas jaunās rindas
						</label>
					</div>
					<p className="text-sm text-muted-foreground">
						Neaizpildītie lauki tiks saglabāti tukši. Neatpazītas vietas un
						atkārtotus sērijas numurus var pārbaudīt pēc importa.
					</p>
					<div className="max-h-96 overflow-auto rounded-md border">
						<table className="w-full text-left text-sm">
							<thead className="sticky top-0 z-10 bg-muted">
								<tr>
									{["", "Excel rinda", ...headers, "Pārbaude"].map((header) => (
										<th
											key={header}
											scope="col"
											className="whitespace-nowrap px-3 py-2 font-medium"
										>
											{header}
										</th>
									))}
								</tr>
							</thead>
							<tbody className="divide-y">
								{rows.map((row) => (
									<tr
										key={row.sourceKey}
										className={
											row.alreadyImported ? "text-muted-foreground" : ""
										}
									>
										<td className="p-3">
											<input
												aria-label={`Atlasīt ${row.sourceSheet}, rinda ${row.sourceRow}`}
												type="checkbox"
												className="size-4 accent-primary"
												checked={selection.has(row.sourceKey)}
												disabled={row.alreadyImported || busy}
												onChange={(event) => {
													setSelection((current) => {
														const next = new Set(current);
														if (event.target.checked) next.add(row.sourceKey);
														else next.delete(row.sourceKey);
														return next;
													});
												}}
											/>
										</td>
										<td className="whitespace-nowrap p-3 text-xs text-muted-foreground">
											{row.sourceSheet} / {row.sourceRow}
										</td>
										{[
											row.name,
											row.model,
											row.manufacturer,
											row.serialNumber,
											row.owner,
											row.purchaseDate,
											row.warrantyUntil,
											locationLabel(row, projects),
											row.responsiblePerson,
										].map((value, index) => (
											<td key={headers[index]} className="min-w-24 px-3 py-2">
												{value ?? "—"}
											</td>
										))}
										<td className="min-w-44 p-3 text-xs">
											{row.alreadyImported
												? "Jau importēts"
												: row.warnings.length
													? row.warnings.join(" · ")
													: "Gatavs importam"}
										</td>
									</tr>
								))}
							</tbody>
						</table>
					</div>
					<div className="flex justify-end">
						<Button
							disabled={busy || !selection.size}
							onClick={() => void submit("import")}
						>
							{busy ? "Importē…" : `Importēt (${selection.size})`}
						</Button>
					</div>
				</>
			)}
		</section>
	);
}

function useToolHistory(endpoint: string, tool: InventoryTool | null) {
	const [history, setHistory] = useState<ToolHistory | null>(null);
	const [historyError, setHistoryError] = useState("");

	useEffect(() => {
		if (!tool) return;
		const controller = new AbortController();
		void inventoryJson<ToolHistory>(
			`${endpoint}?toolId=${encodeURIComponent(tool.id)}`,
			{ signal: controller.signal },
		)
			.then((data) =>
				setHistory({
					movements: data.movements,
					changes: data.changes ?? [],
					assignments: data.assignments ?? [],
				}),
			)
			.catch((error) => {
				if (!controller.signal.aborted) setHistoryError(errorMessage(error));
			});
		return () => controller.abort();
	}, [endpoint, tool]);

	return { history, historyError };
}

function HistoryDialog({
	endpoint,
	tool,
	onClose,
}: {
	endpoint: string;
	tool: InventoryTool;
	onClose: () => void;
}) {
	const { history, historyError } = useToolHistory(endpoint, tool);
	const events = history
		? [
				...history.movements.map((entry) => ({
					id: `move-${entry.id}`,
					date: entry.createdAt,
					actor: entry.actorName,
					title: entry.fromLocation ? "Pārvietošana" : "Sākotnējā vieta",
					detail: entry.fromLocation
						? `${entry.fromLocation} → ${entry.toLocation}`
						: entry.toLocation,
					note: entry.transferRequest
						? `Pieprasīja ${entry.transferRequest.workerName}`
						: !entry.fromLocation && tool.sourceSheet
							? `Excel · ${tool.sourceSheet}, ${tool.sourceRow}. rinda`
							: "",
				})),
				...history.assignments.map((entry) => {
					const same =
						entry.fromPersonName === entry.toPersonName &&
						entry.fromPersonKey !== entry.toPersonKey;
					return {
						id: `assignment-${entry.id}`,
						date: entry.createdAt,
						actor: entry.actorName,
						title: "Atbildīgā persona",
						detail:
							assignmentHistoryName(
								entry.fromPersonName,
								entry.fromPersonKey,
								same,
							) +
							" → " +
							assignmentHistoryName(
								entry.toPersonName,
								entry.toPersonKey,
								same,
							),
						note: "",
					};
				}),
				...(history.changes ?? []).map((entry) => ({
					id: `change-${entry.id}`,
					date: entry.createdAt,
					actor: entry.actorName,
					title: changeLabels[entry.field] ?? entry.field,
					detail:
						entry.field === "photo"
							? entry.toValue
								? entry.fromValue
									? "Foto nomainīts"
									: "Foto pievienots"
								: "Foto noņemts"
							: `${entry.fromValue ?? "—"} → ${entry.toValue ?? "—"}`,
					note: "",
				})),
				...(tool.writtenOffAt
					? [
							{
								id: "writeoff",
								date: tool.writtenOffAt,
								actor: tool.writtenOffByName,
								title: "Norakstīšana",
								detail: tool.writeOffReason,
								note: "",
							},
						]
					: []),
			].sort((a, b) => Date.parse(b.date) - Date.parse(a.date))
		: [];
	return (
		<Dialog
			open
			onOpenChange={(open) => {
				if (!open) onClose();
			}}
		>
			<DialogContent className="max-h-[88dvh] grid-rows-[auto_minmax(0,1fr)] overflow-hidden sm:max-w-xl">
				<DialogHeader>
					<DialogTitle>Instrumenta vēsture</DialogTitle>
					<DialogDescription>
						{[tool.name, tool.model, tool.serialNumber]
							.filter(Boolean)
							.join(" · ")}
					</DialogDescription>
				</DialogHeader>
				{historyError ? (
					<p role="alert" className="text-sm text-destructive">
						{historyError}
					</p>
				) : !history ? (
					<output>Ielādē vēsturi…</output>
				) : !events.length ? (
					<p className="text-sm text-muted-foreground">
						Vēstures ierakstu vēl nav.
					</p>
				) : (
					<ol className="min-h-0 divide-y overflow-y-auto overscroll-contain border-t pr-2">
						{events.map((event) => (
							<li key={event.id} className="space-y-1 py-3 text-sm">
								<div className="flex flex-wrap items-baseline justify-between gap-1">
									<p className="font-semibold">{event.title}</p>
									<time
										className="text-xs text-muted-foreground"
										dateTime={event.date}
									>
										{new Date(event.date).toLocaleString("lv-LV")}
									</time>
								</div>
								<p className="break-words">{event.detail}</p>
								<p className="text-xs text-muted-foreground">
									{[event.actor, event.note].filter(Boolean).join(" · ")}
								</p>
							</li>
						))}
					</ol>
				)}
			</DialogContent>
		</Dialog>
	);
}

function ToolEditor({
	direct,
	tool,
	projects,
	people,
	endpoint,
	returnFocusTo,
	onClose,
	onSaved,
	onWriteOff,
}: {
	direct: boolean;
	tool: InventoryTool | null;
	projects: ToolProject[];
	people: ToolPerson[];
	endpoint: string;
	returnFocusTo?: HTMLButtonElement | null;
	onClose: () => void;
	onSaved: () => void;
	onWriteOff: (tool: InventoryTool) => void;
}) {
	const inputPrefix = useId();
	const [fields, setFields] = useState<ToolEdit>(() =>
		tool
			? {
					...tool,
					responsiblePersonKey: undefined,
					...(tool.locationKind === "project" && !tool.locationSiteId
						? { locationKind: "unmapped" as const }
						: {}),
				}
			: {
					name: "",
					model: null,
					manufacturer: null,
					serialNumber: null,
					owner: null,
					purchaseDate: null,
					warrantyUntil: null,
					responsiblePerson: null,
					responsiblePersonKey: null,
					locationKind: "unknown",
					locationSiteId: null,
					locationName: null,
				},
	);
	const { history, historyError } = useToolHistory(endpoint, tool);
	const [photo, setPhoto] = useState<File | null | undefined>();
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState("");
	const writtenOff = Boolean(tool?.writtenOffAt);
	const assignmentStatus = tool
		? responsiblePersonStatus(tool, people)
		: "unassigned";
	async function save(event: FormEvent<HTMLFormElement>) {
		event.preventDefault();
		if (writtenOff) return;
		setBusy(true);
		setError("");
		try {
			if (photo !== undefined) {
				const body = new FormData();
				body.set("edit", JSON.stringify(fields));
				if (photo) body.set("photo", photo);
				else body.set("removePhoto", "true");
				await inventoryJson(endpoint, { method: "PATCH", body });
			} else {
				await inventoryJson(endpoint, {
					method: "PATCH",
					headers: { "Content-Type": "application/json" },
					body: JSON.stringify(fields),
				});
			}
			onSaved();
		} catch (error) {
			setError(errorMessage(error));
		} finally {
			setBusy(false);
		}
	}

	const textFields = [
		["name", "Instrumenta nosaukums"],
		["model", "Modelis"],
		["manufacturer", "Ražotājs"],
		["serialNumber", "Sērijas nr."],
		["owner", "Īpašnieks"],
		["warrantyUntil", "Garantijas termiņš"],
	] as const;
	return (
		<Dialog
			open
			onOpenChange={(open) => {
				if (!open && !busy) onClose();
			}}
		>
			<DialogContent
				className="max-h-[90vh] overflow-y-auto sm:max-w-2xl"
				onCloseAutoFocus={(event) => {
					if (!returnFocusTo?.isConnected) return;
					event.preventDefault();
					returnFocusTo.focus();
				}}
			>
				<DialogHeader>
					<DialogTitle>
						{tool ? tool.name : "Pievienot instrumentu"}
					</DialogTitle>
				</DialogHeader>
				<form className="space-y-4" onSubmit={save}>
					{direct && !writtenOff && (
						<fieldset disabled={busy}>
							<ToolPhotoInput
								tool={tool}
								endpoint={endpoint}
								photo={photo}
								onChange={setPhoto}
							/>
						</fieldset>
					)}
					{writtenOff && (
						<div className="rounded-lg border bg-muted/40 p-3 text-sm">
							<p className="font-semibold">Norakstīts instruments</p>
							<p className="mt-1 text-muted-foreground">
								{tool?.writtenOffByName} ·{" "}
								{tool?.writtenOffAt &&
									new Date(tool.writtenOffAt).toLocaleString("lv-LV")}
							</p>
							<p className="mt-2">{tool?.writeOffReason}</p>
						</div>
					)}
					<fieldset
						disabled={busy || writtenOff}
						className="grid gap-3 sm:grid-cols-2"
					>
						{textFields.map(([key, label]) => (
							<label
								key={key}
								htmlFor={`${inputPrefix}-${key}`}
								className="space-y-1.5 text-sm font-medium"
							>
								{label}
								<Input
									id={`${inputPrefix}-${key}`}
									value={fields[key] ?? ""}
									required={key === "name"}
									maxLength={500}
									list={key === "owner" ? `${inputPrefix}-owners` : undefined}
									placeholder={
										key === "owner" ? "SB Stomme / Hilti Fleet" : undefined
									}
									onChange={(event) =>
										setFields((current) => ({
											...current,
											[key]: event.target.value,
										}))
									}
								/>
							</label>
						))}
						<div className="space-y-1.5 text-sm">
							<label
								htmlFor={`${inputPrefix}-purchase-date`}
								className="font-medium"
							>
								Iegādes datums
							</label>
							<Input
								id={`${inputPrefix}-purchase-date`}
								type="date"
								value={inventoryDatePickerValue(fields.purchaseDate)}
								onChange={(event) =>
									setFields((current) => ({
										...current,
										purchaseDate: event.target.value || null,
									}))
								}
							/>
							{fields.purchaseDate &&
								/^\d{4}-\d{2}$/.test(
									normalizeInventoryDate(fields.purchaseDate) ?? "",
								) && (
									<span className="block text-xs font-normal text-muted-foreground">
										Importēts mēnesis{" "}
										{normalizeInventoryDate(fields.purchaseDate)}. Kalendārā
										attēlota mēneša pirmā diena.
									</span>
								)}
							{fields.purchaseDate &&
								!inventoryDatePickerValue(fields.purchaseDate) && (
									<span className="block text-xs font-normal text-muted-foreground">
										Importēts: {fields.purchaseDate}. Izvēlieties datumu vai{" "}
										<button
											type="button"
											className="underline"
											onClick={() =>
												setFields((current) => ({
													...current,
													purchaseDate: null,
												}))
											}
										>
											notīriet vērtību
										</button>
										.
									</span>
								)}
						</div>
						<datalist id={`${inputPrefix}-owners`}>
							<option value="SB Stomme" />
							<option value="Hilti Fleet" />
						</datalist>
						<label className="space-y-1.5 text-sm font-medium">
							Atrašanās vieta
							<select
								className={selectClass}
								value={locationFilterKey(fields)}
								onChange={(event) => {
									const value = event.target.value;
									setFields((current) =>
										value.startsWith("project:")
											? {
													...current,
													locationKind: "project",
													locationSiteId: value.slice(8),
													locationName: null,
												}
											: {
													...current,
													locationKind: value as LocationKind,
													locationSiteId: null,
													locationName:
														value === "unmapped" ? current.locationName : null,
												},
									);
								}}
							>
								<LocationOptions projects={projects} />
							</select>
						</label>
						{fields.locationKind === "unmapped" && (
							<label
								htmlFor={`${inputPrefix}-location-name`}
								className="space-y-1.5 text-sm font-medium"
							>
								Vietas nosaukums
								<Input
									id={`${inputPrefix}-location-name`}
									required
									value={fields.locationName ?? ""}
									onChange={(event) =>
										setFields((current) => ({
											...current,
											locationName: event.target.value,
										}))
									}
								/>
							</label>
						)}
						{writtenOff ? (
							<div className="space-y-1.5 text-sm">
								<p className="font-medium">Atbildīgā persona</p>
								<p>{tool?.responsiblePerson ?? "—"}</p>
							</div>
						) : (
							<div className="space-y-1.5 sm:col-span-2">
								<InventoryPersonPicker
									people={people}
									projects={projects}
									projectId={fields.locationSiteId}
									value={fields.responsiblePersonKey}
									keepLabel={
										tool
											? `Saglabāt: ${responsiblePersonLabel(tool, people) ?? "Nav norādīta"}`
											: undefined
									}
									onChange={(responsiblePersonKey) =>
										setFields((current) => ({
											...current,
											responsiblePersonKey,
										}))
									}
									disabled={busy}
								/>
								{fields.responsiblePersonKey === undefined &&
									assignmentStatus === "unlinked" && (
										<p className="text-xs text-muted-foreground">
											Iepriekš norādīts vārds. Piesaistiet darbinieku no
											organizācijas saraksta.
										</p>
									)}
								{fields.responsiblePersonKey === undefined &&
									assignmentStatus === "unavailable" && (
										<p className="text-xs text-muted-foreground">
											Pašreizējā persona vairs nav pieejama. Varat norādīt citu
											personu.
										</p>
									)}
							</div>
						)}
					</fieldset>
					{tool?.sourceSheet && (
						<p className="text-xs text-muted-foreground">
							Excel avots · {tool.sourceSheet}, {tool.sourceRow}. rinda
						</p>
					)}
					{error && (
						<p role="alert" className="text-sm text-destructive">
							{error}
						</p>
					)}
					<div className="flex flex-wrap justify-end gap-2">
						{tool?.canWriteOff && !writtenOff && (
							<Button
								type="button"
								variant="outline"
								className="mr-auto text-destructive"
								disabled={busy}
								onClick={() => onWriteOff(tool)}
							>
								Norakstīt
							</Button>
						)}
						<Button
							type="button"
							variant="outline"
							disabled={busy}
							onClick={onClose}
						>
							{writtenOff ? "Aizvērt" : "Atcelt"}
						</Button>
						{!writtenOff && (
							<Button disabled={busy} type="submit">
								{busy ? "Saglabā…" : "Saglabāt"}
							</Button>
						)}
					</div>
				</form>
				{tool && (
					<section className="space-y-2 border-t pt-4">
						<h3 className="font-semibold">Pārvietošanas vēsture</h3>
						{historyError ? (
							<p role="alert" className="text-sm text-destructive">
								{historyError}
							</p>
						) : history === null ? (
							<p className="text-sm text-muted-foreground">Ielādē vēsturi…</p>
						) : !history.movements.length ? (
							<p className="text-sm text-muted-foreground">
								Pārvietojumu vēl nav.
							</p>
						) : (
							<ul className="divide-y rounded-md border">
								{history.movements.map((movement) => (
									<li key={movement.id} className="p-3 text-sm">
										<p className="font-medium">
											{movement.fromLocation
												? `${movement.fromLocation} → ${movement.toLocation}`
												: `Sākotnējā vieta: ${movement.toLocation}`}
										</p>
										<p className="mt-1 text-xs text-muted-foreground">
											{movement.actorName} ·{" "}
											{new Date(movement.createdAt).toLocaleString("lv-LV")}
										</p>
										{movement.transferRequest && (
											<p className="text-xs text-muted-foreground">
												Pieprasīja {movement.transferRequest.workerName}
											</p>
										)}
									</li>
								))}
							</ul>
						)}
					</section>
				)}
				{tool && (
					<section className="space-y-2 border-t pt-4">
						<h3 className="font-semibold">Atbildības vēsture</h3>
						{historyError ? (
							<p role="alert" className="text-sm text-destructive">
								{historyError}
							</p>
						) : history === null ? (
							<p className="text-sm text-muted-foreground">Ielādē vēsturi…</p>
						) : !history.assignments.length ? (
							<p className="text-sm text-muted-foreground">
								Atbildības maiņu vēl nav.
							</p>
						) : (
							<ul className="divide-y rounded-md border">
								{history.assignments.map((entry) => {
									const distinguish =
										entry.fromPersonName === entry.toPersonName &&
										entry.fromPersonKey !== entry.toPersonKey;
									return (
										<li key={entry.id} className="p-3 text-sm">
											<p className="font-medium">
												{assignmentHistoryName(
													entry.fromPersonName,
													entry.fromPersonKey,
													distinguish,
												)}{" "}
												→{" "}
												{assignmentHistoryName(
													entry.toPersonName,
													entry.toPersonKey,
													distinguish,
												)}
											</p>
											<p className="mt-1 text-xs text-muted-foreground">
												{entry.actorName} ·{" "}
												{new Date(entry.createdAt).toLocaleString("lv-LV")}
											</p>
										</li>
									);
								})}
							</ul>
						)}
					</section>
				)}
			</DialogContent>
		</Dialog>
	);
}

type BulkAction = "move" | "owner" | "responsible" | "writeoff";

const bulkActionLabels = {
	move: "Pārvietot instrumentus",
	owner: "Mainīt īpašnieku",
	responsible: "Mainīt atbildīgo personu",
	writeoff: "Norakstīt instrumentus",
};

function BulkActionDialog({
	action,
	tools,
	projects,
	people,
	currentSiteId,
	endpoint,
	onClose,
	onSaved,
}: {
	action: BulkAction;
	tools: InventoryTool[];
	projects: ToolProject[];
	people: ToolPerson[];
	currentSiteId: string;
	endpoint: string;
	onClose: () => void;
	onSaved: (result: { updated: number; moved: number }) => void;
}) {
	const [value, setValue] = useState("");
	const [assignment, setAssignment] = useState<string | null | undefined>(
		undefined,
	);
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState("");
	const locations = new Map<string, number>();
	for (const tool of tools) {
		const name = locationLabel(tool, projects);
		locations.set(name, (locations.get(name) ?? 0) + 1);
	}
	const summary = [...locations]
		.map(([name, count]) => `${name} (${count})`)
		.join(" · ");
	const personProjectId =
		action === "move" && value.startsWith("project:")
			? value.slice(8)
			: action === "responsible" &&
					tools.every(
						(tool) => tool.locationSiteId === tools[0]?.locationSiteId,
					)
				? tools[0]?.locationSiteId
				: currentSiteId;
	const canSubmit =
		action === "responsible" ? assignment !== undefined : Boolean(value.trim());

	async function save(event: FormEvent<HTMLFormElement>) {
		event.preventDefault();
		if (!canSubmit) return;
		const selection = tools.map(({ id, revision }) => ({ id, revision }));
		let edit: ToolBulkEdit | ToolWriteOff;
		if (action === "writeoff") {
			edit = { action: "writeoff", tools: selection, reason: value.trim() };
		} else {
			let changes: ToolBulkEdit["changes"];
			if (action === "move") {
				changes = {
					location: value.startsWith("project:")
						? {
								locationKind: "project",
								locationSiteId: value.slice(8),
								locationName: null,
							}
						: {
								locationKind: value as "warehouse" | "repair" | "unknown",
								locationSiteId: null,
								locationName: null,
							},
					...(assignment !== undefined
						? { responsiblePersonKey: assignment }
						: {}),
				};
			} else if (action === "owner") {
				changes = { owner: value === "__clear__" ? null : value };
			} else {
				changes = { responsiblePersonKey: assignment };
			}
			edit = {
				action: "bulk",
				tools: selection,
				changes,
			};
		}
		setBusy(true);
		setError("");
		try {
			const result = await inventoryJson<{ updated: number; moved: number }>(
				endpoint,
				{
					method: "PATCH",
					headers: { "Content-Type": "application/json" },
					body: JSON.stringify(edit),
				},
			);
			onSaved(result);
		} catch (error) {
			setError(errorMessage(error));
		} finally {
			setBusy(false);
		}
	}

	return (
		<Dialog
			open
			onOpenChange={(open) => {
				if (!open && !busy) onClose();
			}}
		>
			<DialogContent className="max-h-[90vh] overflow-y-auto">
				<DialogHeader>
					<DialogTitle>{bulkActionLabels[action]}</DialogTitle>
					<DialogDescription>
						Atlasīti {tools.length} instrumenti. {summary}
					</DialogDescription>
				</DialogHeader>
				<form className="space-y-4" onSubmit={save}>
					{action === "move" && (
						<label className="block space-y-1.5 text-sm font-medium">
							Galamērķis
							<select
								required
								className={selectClass}
								value={value}
								disabled={busy}
								onChange={(event) => setValue(event.target.value)}
							>
								<option value="" disabled>
									Izvēlieties atrašanās vietu
								</option>
								<LocationOptions projects={projects} allowUnmapped={false} />
							</select>
						</label>
					)}
					{action === "owner" && (
						<label className="block space-y-1.5 text-sm font-medium">
							Īpašnieks
							<select
								required
								className={selectClass}
								value={value}
								disabled={busy}
								onChange={(event) => setValue(event.target.value)}
							>
								<option value="" disabled>
									Izvēlieties īpašnieku
								</option>
								<option value="SB Stomme">SB Stomme</option>
								<option value="Hilti Fleet">Hilti Fleet</option>
								<option value="__clear__">Nav norādīts</option>
							</select>
						</label>
					)}
					{(action === "responsible" || action === "move") && (
						<InventoryPersonPicker
							people={people}
							projects={projects}
							projectId={personProjectId}
							value={assignment}
							onChange={setAssignment}
							keepLabel={
								action === "move"
									? "Saglabāt katra instrumenta pašreizējo atbildīgo"
									: undefined
							}
							disabled={busy}
						/>
					)}
					{action === "writeoff" && (
						<label className="block space-y-1.5 text-sm font-medium">
							Norakstīšanas iemesls
							<textarea
								required
								maxLength={500}
								disabled={busy}
								value={value}
								onChange={(event) => setValue(event.target.value)}
								className="min-h-24 w-full rounded-md border border-input bg-background p-3 text-sm"
								placeholder="Norādiet norakstīšanas iemeslu…"
							/>
							<span className="block text-xs font-normal text-muted-foreground">
								Instrumentu dati un vēsture būs pieejami norakstīto instrumentu
								sadaļā.
							</span>
						</label>
					)}
					{error && (
						<p role="alert" className="text-sm text-destructive">
							{error}
						</p>
					)}
					<div className="flex justify-end gap-2">
						<Button
							type="button"
							variant="outline"
							disabled={busy}
							onClick={onClose}
						>
							Atcelt
						</Button>
						<Button
							type="submit"
							variant={action === "writeoff" ? "destructive" : "default"}
							disabled={busy || !canSubmit}
						>
							{busy
								? "Saglabā…"
								: `${action === "move" ? "Pārvietot" : action === "writeoff" ? "Norakstīt" : "Saglabāt"} (${tools.length})`}
						</Button>
					</div>
				</form>
			</DialogContent>
		</Dialog>
	);
}

function TransferRequestsDialog({
	registration,
	endpoint,
	onClose,
	onApproved,
}: {
	registration: boolean;
	endpoint: string;
	onClose: () => void;
	onApproved: () => void;
}) {
	const [requests, setRequests] = useState<TransferRequest[] | null>(null);
	const [error, setError] = useState("");
	const [busy, setBusy] = useState(false);
	const refresh = useCallback(
		async (signal?: AbortSignal) => {
			setError("");
			try {
				const result = await inventoryJson<{ requests: TransferRequest[] }>(
					`${endpoint}?transferRequests=1`,
					{ signal },
				);
				setRequests(result.requests);
			} catch (error) {
				if (!signal?.aborted) setError(errorMessage(error));
			}
		},
		[endpoint],
	);
	useEffect(() => {
		const controller = new AbortController();
		void refresh(controller.signal);
		return () => controller.abort();
	}, [refresh]);

	async function decide(
		requestId: string,
		decision: TransferDecision["decision"],
	) {
		setBusy(true);
		setError("");
		try {
			await inventoryJson(endpoint, {
				method: "PATCH",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({
					action: "decide-transfer",
					requestId,
					decision,
				}),
			});
			if (decision === "approved") onApproved();
			await refresh();
		} catch (error) {
			setError(errorMessage(error));
		} finally {
			setBusy(false);
		}
	}

	return (
		<Dialog
			open
			onOpenChange={(open) => {
				if (!open && !busy) onClose();
			}}
		>
			<DialogContent className="max-h-[85dvh] overflow-y-auto sm:max-w-2xl">
				<DialogHeader>
					<DialogTitle>
						{registration
							? "Instrumentu pieprasījumi"
							: "Pārvietošanas pieprasījumi"}
					</DialogTitle>
					<DialogDescription>
						{registration
							? "Pārskatiet instrumentu pievienošanas un pārvietošanas pieprasījumus."
							: "Pārskatiet darbinieku iesniegtos pārvietojumus."}
					</DialogDescription>
				</DialogHeader>
				{error && (
					<p role="alert" className="text-sm text-destructive">
						{error}
					</p>
				)}
				{requests === null ? (
					!error && (
						<output className="text-sm text-muted-foreground">
							Ielādē pieprasījumus…
						</output>
					)
				) : !requests.length ? (
					<p className="text-sm text-muted-foreground">Pieprasījumu vēl nav.</p>
				) : (
					<ul className="space-y-3">
						{requests.map((request) => (
							<li key={request.id} className="space-y-3 rounded-md border p-4">
								<div className="flex flex-wrap justify-between gap-2">
									<h3 className="font-medium">
										{request.items[0]?.registration ? "Pievienot · " : ""}
										{request.destinationName}
									</h3>
									<span className="text-sm">
										{transferStatusLabels[request.status]}
									</span>
								</div>
								<p className="text-sm text-muted-foreground">
									{request.workerName}
									{request.submittedAt &&
										` · ${new Date(request.submittedAt).toLocaleString("lv-LV")}`}
								</p>
								{request.status === "approved" &&
									request.items.some(({ outcome }) => outcome) && (
										<p className="text-sm">
											{transferApprovalSummary(request.items)}
										</p>
									)}
								<ul className="space-y-1 text-sm">
									{request.items.map((item) => (
										<li key={item.id}>
											{item.name}
											{item.registration?.manufacturer &&
												` · ${item.registration.manufacturer}`}
											{item.registration?.model &&
												` · ${item.registration.model}`}
											{item.serialNumber && ` · ${item.serialNumber}`} ·{" "}
											{item.fromLocation}
											{request.status === "approved" &&
												item.outcome &&
												` · ${transferItemOutcomeLabels[item.outcome]}`}
										</li>
									))}
								</ul>
								{request.status === "pending" ? (
									<div className="flex flex-wrap gap-2">
										<Button
											size="sm"
											disabled={busy}
											onClick={() => void decide(request.id, "approved")}
										>
											{request.items[0]?.registration
												? "Apstiprināt pievienošanu"
												: "Apstiprināt pārvietošanu"}
										</Button>
										<Button
											size="sm"
											variant="outline"
											disabled={busy}
											onClick={() => void decide(request.id, "declined")}
										>
											Noraidīt
										</Button>
									</div>
								) : (
									request.decidedByName && (
										<p className="text-sm text-muted-foreground">
											{request.decidedByName}
											{request.decidedAt &&
												` · ${new Date(request.decidedAt).toLocaleString("lv-LV")}`}
										</p>
									)
								)}
							</li>
						))}
					</ul>
				)}
				<div>
					<Button
						size="sm"
						variant="outline"
						disabled={busy}
						onClick={() => void refresh()}
					>
						Atjaunot
					</Button>
				</div>
			</DialogContent>
		</Dialog>
	);
}

export function SbStommeToolInventory({
	siteId,
	projectName,
}: {
	siteId: string;
	projectName: string;
}) {
	const searchId = useId();
	const endpoint = `/api/sites/${encodeURIComponent(siteId)}/sbstomme/tools`;
	const section = useSbSection("tools");
	const [localData, setData] = useState<InventoryData | null>(null);
	const data = section.managed ? section.data : localData;
	const compact = !!data?.directInventory;
	const [error, setError] = useState("");
	const [notice, setNotice] = useState("");
	const [sort, setSort] = useState<InventorySort | null>(null);
	const [historyTool, setHistoryTool] = useState<InventoryTool | null>(null);
	const [query, setQuery] = useState("");
	const [location, setLocation] = useState("all");
	const [owner, setOwner] = useState("all");
	const [personFilter, setPersonFilter] = useState("all");
	const [archived, setArchived] = useState(false);
	const [incompleteFilter, setIncompleteFilter] = useState(false);
	const onlyIncomplete = !compact && incompleteFilter;
	const [importOpen, setImportOpen] = useState(false);
	const [transferRequestsOpen, setTransferRequestsOpen] = useState(false);
	const [editor, setEditor] = useState<{
		tool: InventoryTool | null;
		returnFocusTo?: HTMLButtonElement | null;
	} | null>(null);
	const [exporting, setExporting] = useState(false);
	const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
	const [bulkAction, setBulkAction] = useState<{
		action: BulkAction;
		tools: InventoryTool[];
	} | null>(null);
	const { managed, reload: refreshTools } = section;
	const reload = useCallback(
		async (signal?: AbortSignal) => {
			setError("");
			if (managed) {
				setSelectedIds(new Set());
				refreshTools();
				return;
			}
			try {
				setData(await inventoryJson<InventoryData>(endpoint, { signal }));
				setSelectedIds(new Set());
			} catch (error) {
				if (!signal?.aborted) setError(errorMessage(error));
			}
		},
		[endpoint, managed, refreshTools],
	);
	useEffect(() => {
		if (managed) return;
		const controller = new AbortController();
		void reload(controller.signal);
		return () => controller.abort();
	}, [reload, managed]);
	const activeTools = useMemo(
		() => (data?.tools ?? []).filter((tool) => !tool.writtenOffAt),
		[data],
	);
	const archivedTools = useMemo(
		() => (data?.tools ?? []).filter((tool) => tool.writtenOffAt),
		[data],
	);
	const listTools = archived ? archivedTools : activeTools;
	const counts = useMemo(() => serialCounts(listTools), [listTools]);
	const owners = useMemo(
		() =>
			[
				...new Set(
					listTools.flatMap((tool) => (tool.owner ? [tool.owner] : [])),
				),
			].sort(),
		[listTools],
	);
	const matching = useMemo(() => {
		const search = normalizedText(query);
		const people = data?.people ?? [];
		return listTools.filter((tool) => {
			const personStatus = responsiblePersonStatus(tool, people);
			const words = [
				tool.name,
				tool.model,
				tool.manufacturer,
				tool.serialNumber,
				tool.owner,
				archived
					? tool.responsiblePerson
					: responsiblePersonLabel(tool, people),
				locationLabel(tool, data?.projects ?? []),
				tool.writeOffReason,
				tool.writtenOffByName,
			];
			return (
				(!search ||
					words.some(
						(word) => word && normalizedText(word).includes(search),
					)) &&
				(location === "all" || locationFilterKey(tool) === location) &&
				(owner === "all" ||
					(owner === "unassigned" ? !tool.owner : tool.owner === owner)) &&
				(personFilter === "all" ||
					personFilter === personStatus ||
					personFilter === tool.responsiblePersonKey) &&
				(!onlyIncomplete ||
					toolWarnings(tool, counts).length > 0 ||
					personStatus === "unlinked" ||
					personStatus === "unavailable")
			);
		});
	}, [
		data,
		listTools,
		archived,
		query,
		location,
		owner,
		personFilter,
		onlyIncomplete,
		counts,
	]);
	const filtered = useMemo(
		() =>
			sortInventory(
				matching,
				sort,
				data?.projects ?? [],
				data?.people ?? [],
				archived,
			),
		[matching, sort, data, archived],
	);
	const selectedTools = filtered.filter((tool) => selectedIds.has(tool.id));
	function changeLocation(value: string) {
		setLocation(value);
		setSelectedIds(new Set());
	}
	function selectTool(id: string, checked: boolean) {
		setSelectedIds((current) => {
			const next = new Set(current);
			if (checked) next.add(id);
			else next.delete(id);
			return next;
		});
	}

	async function exportTools(tools = filtered) {
		setExporting(true);
		try {
			const XLSX = await import("xlsx");
			const exportHeaders = archived
				? [
						...headers,
						"Norakstīšanas datums",
						"Norakstīja",
						"Norakstīšanas iemesls",
					]
				: headers;
			const sheet = XLSX.utils.aoa_to_sheet([
				exportHeaders,
				...tools.map((tool) => [
					tool.name,
					tool.model,
					tool.manufacturer,
					tool.serialNumber,
					tool.owner,
					tool.purchaseDate,
					tool.warrantyUntil,
					tool.locationKind === "unknown"
						? null
						: locationLabel(tool, data?.projects ?? []),
					archived
						? tool.responsiblePerson
						: responsiblePersonLabel(tool, data?.people ?? []),
					...(archived
						? [
								tool.writtenOffAt?.slice(0, 10),
								tool.writtenOffByName,
								tool.writeOffReason,
							]
						: []),
				]),
			]);
			sheet["!cols"] = [
				32,
				18,
				18,
				24,
				18,
				18,
				18,
				28,
				24,
				...(archived ? [18, 24, 32] : []),
			].map((wch) => ({
				wch,
			}));
			sheet["!autofilter"] = { ref: sheet["!ref"] ?? "A1:I1" };
			const workbook = XLSX.utils.book_new();
			XLSX.utils.book_append_sheet(workbook, sheet, "Instrumenti");
			XLSX.writeFile(
				workbook,
				archived ? "norakstitie-instrumenti.xlsx" : "instrumentu-saraksts.xlsx",
			);
		} catch (error) {
			setError(errorMessage(error));
		} finally {
			setExporting(false);
		}
	}

	const clearFilters = (query ||
		location !== "all" ||
		owner !== "all" ||
		personFilter !== "all" ||
		onlyIncomplete) && (
		<Button
			variant="ghost"
			size="sm"
			onClick={() => {
				setQuery("");
				setLocation("all");
				setOwner("all");
				setPersonFilter("all");
				setIncompleteFilter(false);
				setSelectedIds(new Set());
			}}
		>
			Notīrīt filtrus
		</Button>
	);

	return (
		<main className="mx-auto w-full max-w-[1600px] space-y-5 px-4 py-6 sm:px-6 sm:py-8">
			<header className="flex flex-wrap items-end justify-between gap-4 border-b pb-5">
				<div>
					{data && !compact && (
						<p className="mb-1 text-sm text-muted-foreground">
							{projectName} / Organizācijas uzskaite
						</p>
					)}
					<h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">
						Instrumenti
					</h1>
					{data && !compact && (
						<p className="mt-2 text-sm text-muted-foreground">
							Kopīgs instrumentu saraksts visiem organizācijas objektiem.
						</p>
					)}
				</div>
				<div className="flex flex-wrap gap-2">
					{data?.transferRequestsEnabled && !data.directInventory && (
						<Button
							variant="outline"
							onClick={() => setTransferRequestsOpen(true)}
						>
							<ArrowLeftRight className="size-4" />
							{data.registrationRequestsEnabled
								? "Instrumentu pieprasījumi"
								: "Pārvietošanas pieprasījumi"}
						</Button>
					)}
					<Button
						variant="outline"
						disabled={!data || !filtered.length || exporting}
						onClick={() => void exportTools()}
					>
						<ArrowDownToLine className="size-4" />
						Eksportēt Excel
					</Button>
					<Button
						variant="outline"
						disabled={!data || importOpen || archived}
						onClick={() => setImportOpen(true)}
					>
						<FileSpreadsheet className="size-4" />
						Importēt Excel
					</Button>
					<Button
						disabled={!data || archived}
						onClick={() => setEditor({ tool: null })}
					>
						<Plus className="size-4" />
						Pievienot
					</Button>
				</div>
			</header>
			{transferRequestsOpen && (
				<TransferRequestsDialog
					registration={!!data?.registrationRequestsEnabled}
					endpoint={endpoint}
					onClose={() => setTransferRequestsOpen(false)}
					onApproved={() => void reload()}
				/>
			)}
			{(error || section.failed) && (
				<div
					role="alert"
					className="flex items-center justify-between gap-3 rounded-lg border border-destructive/40 p-3 text-sm text-destructive"
				>
					{error || "Neizdevās ielādēt instrumentus."}
					<Button variant="outline" size="sm" onClick={() => void reload()}>
						Mēģināt vēlreiz
					</Button>
				</div>
			)}
			{notice && (
				<output className="block rounded-lg border bg-muted/40 p-3 text-sm">
					{notice}
				</output>
			)}
			{data ? (
				<>
					{!compact && (
						<div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
							{[
								{
									label: "Aktīvi instrumenti",
									value: activeTools.length,
									filter: "all",
								},
								{
									label: "Šajā objektā",
									value: activeTools.filter(
										(tool) => tool.locationSiteId === siteId,
									).length,
									filter: `project:${siteId}`,
								},
								{
									label: "Noliktavā",
									value: activeTools.filter(
										(tool) => tool.locationKind === "warehouse",
									).length,
									filter: "warehouse",
								},
								{
									label: "Remontā",
									value: activeTools.filter(
										(tool) => tool.locationKind === "repair",
									).length,
									filter: "repair",
								},
							].map((item) => (
								<button
									key={item.filter}
									type="button"
									aria-pressed={!archived && location === item.filter}
									onClick={() => {
										setArchived(false);
										changeLocation(item.filter);
									}}
									className={`rounded-lg border bg-card p-4 text-left transition-colors hover:bg-muted/30 ${!archived && location === item.filter ? "border-primary" : ""}`}
								>
									<p className="text-sm font-medium text-muted-foreground">
										{item.label}
									</p>
									<p className="mt-2 text-3xl font-semibold tabular-nums">
										{item.value}
									</p>
								</button>
							))}
						</div>
					)}
					<section
						className="flex flex-wrap gap-2"
						aria-label="Instrumentu statuss"
					>
						<Button
							type="button"
							variant={archived ? "outline" : "default"}
							aria-pressed={!archived}
							onClick={() => {
								setArchived(false);
								setSelectedIds(new Set());
							}}
						>
							Aktīvie ({activeTools.length})
						</Button>
						<Button
							type="button"
							variant={archived ? "default" : "outline"}
							aria-pressed={archived}
							onClick={() => {
								setArchived(true);
								setImportOpen(false);
								setSelectedIds(new Set());
								setIncompleteFilter(false);
							}}
						>
							Norakstītie ({archivedTools.length})
						</Button>
					</section>
					{importOpen && (
						<ImportPanel
							endpoint={endpoint}
							projects={data.projects}
							onClose={() => setImportOpen(false)}
							onImported={(count) => {
								setImportOpen(false);
								setNotice(`Importēti instrumenti: ${count}.`);
								void reload();
							}}
						/>
					)}
					<section className="space-y-3" aria-label="Instrumentu saraksts">
						<div className="flex flex-wrap items-end gap-3">
							<label
								htmlFor={searchId}
								className="min-w-52 flex-1 space-y-1.5 text-sm font-medium"
							>
								<span className={compact ? "sr-only" : undefined}>
									Meklēt instrumentu
								</span>
								<div className="relative">
									<Search className="absolute top-2.5 left-3 size-4 text-muted-foreground" />
									<Input
										id={searchId}
										className={
											compact ? "pl-9 placeholder:text-gray-400" : "pl-9"
										}
										value={query}
										placeholder={
											compact
												? "Meklēt instrumentu"
												: "Nosaukums, modelis, sērijas nr.…"
										}
										onChange={(event) => {
											setQuery(event.target.value);
											setSelectedIds(new Set());
										}}
									/>
								</div>
							</label>
							<FilterSelect
								compact={compact}
								label="Atrašanās vieta"
								allLabel="Visas atrašanās vietas"
								className="min-w-48 max-w-full"
								value={location}
								onChange={changeLocation}
							>
								<LocationOptions projects={data.projects} />
							</FilterSelect>
							<FilterSelect
								compact={compact}
								label="Īpašnieks"
								allLabel="Visi īpašnieki"
								className="min-w-36 max-w-full"
								value={owner}
								onChange={(value) => {
									setOwner(value);
									setSelectedIds(new Set());
								}}
							>
								{owners.map((value) => (
									<option key={value} value={value}>
										{value}
									</option>
								))}
								<option value="unassigned">Nav norādīts</option>
							</FilterSelect>
							<FilterSelect
								compact={compact}
								label="Atbildīgā persona"
								allLabel="Visas atbildīgās personas"
								className="min-w-40 max-w-64"
								value={personFilter}
								onChange={(value) => {
									setPersonFilter(value);
									setSelectedIds(new Set());
								}}
							>
								{(data.people ?? []).map((person) => (
									<option key={person.key} value={person.key}>
										{toolPersonOptionLabel(
											person,
											data.people ?? [],
											data.projects,
										)}
									</option>
								))}
								<option value="unassigned">Nav atbildīgās personas</option>
								<option value="unlinked">Jāpiesaista persona</option>
								<option value="unavailable">Persona vairs nav pieejama</option>
							</FilterSelect>
							{compact ? (
								clearFilters
							) : (
								<label className="flex h-9 items-center gap-2 text-sm font-medium">
									<input
										className="size-4 accent-primary"
										type="checkbox"
										checked={onlyIncomplete}
										onChange={(event) => {
											setIncompleteFilter(event.target.checked);
											setSelectedIds(new Set());
										}}
									/>
									Jāpārbauda dati
								</label>
							)}
						</div>
						{!compact && (
							<div className="flex items-center justify-between">
								<p className="text-sm text-muted-foreground">
									Rāda {filtered.length} no {listTools.length} instrumentiem
								</p>
								{clearFilters}
							</div>
						)}
						{!archived && selectedTools.length > 0 && (
							<section
								className="sticky top-14 z-30 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-primary bg-card p-3 shadow-md lg:top-16"
								aria-label="Atlasīto instrumentu darbības"
							>
								<p className="text-sm font-medium">
									{selectedTools.length === 1
										? "Atlasīts 1 instruments"
										: `Atlasīti ${selectedTools.length} instrumenti`}
								</p>
								<div className="flex max-w-full gap-2 overflow-x-auto py-0.5 sm:flex-wrap">
									<Button
										size="sm"
										onClick={() =>
											setBulkAction({ action: "move", tools: selectedTools })
										}
									>
										<ArrowLeftRight className="size-4" />
										Pārvietot
									</Button>
									<Button
										variant="outline"
										size="sm"
										onClick={() =>
											setBulkAction({ action: "owner", tools: selectedTools })
										}
									>
										Mainīt īpašnieku
									</Button>
									<Button
										variant="outline"
										size="sm"
										onClick={() =>
											setBulkAction({
												action: "responsible",
												tools: selectedTools,
											})
										}
									>
										Mainīt atbildīgo
									</Button>
									{selectedTools.some((tool) => tool.canWriteOff) && (
										<Button
											variant="outline"
											size="sm"
											className="text-destructive"
											disabled={
												!selectedTools.every((tool) => tool.canWriteOff)
											}
											onClick={() =>
												setBulkAction({
													action: "writeoff",
													tools: selectedTools,
												})
											}
										>
											Norakstīt
										</Button>
									)}
									<Button
										variant="outline"
										size="sm"
										disabled={exporting}
										onClick={() => void exportTools(selectedTools)}
									>
										<ArrowDownToLine className="size-4" />
										Eksportēt atlasītos
									</Button>
									<Button
										variant="ghost"
										size="sm"
										onClick={() => setSelectedIds(new Set())}
									>
										Notīrīt atlasi
									</Button>
								</div>
							</section>
						)}
						{!archived && activeTools.length === 0 && !importOpen ? (
							<div className="flex flex-col items-center gap-3 rounded-lg border bg-card px-4 py-14 text-center">
								<Wrench className="size-9 text-muted-foreground" />
								<h2 className="text-lg font-semibold">
									Instrumentu saraksts ir tukšs
								</h2>
								<p className="max-w-sm text-sm text-muted-foreground">
									Importējiet esošo Excel sarakstu, lai sāktu instrumentu
									uzskaiti.
								</p>
								<Button onClick={() => setImportOpen(true)}>
									<FileSpreadsheet className="size-4" />
									Importēt Excel sarakstu
								</Button>
							</div>
						) : (
							<InventoryTable
								endpoint={endpoint}
								direct={!!data.directInventory}
								sort={sort}
								onSort={setSort}
								onHistory={setHistoryTool}
								tools={filtered}
								projects={data.projects}
								people={data.people ?? []}
								archived={archived}
								onEdit={(tool, returnFocusTo) =>
									setEditor({ tool, returnFocusTo })
								}
								counts={counts}
								selectedIds={selectedIds}
								onSelect={selectTool}
								onSelectAll={(checked) =>
									setSelectedIds(
										new Set(checked ? filtered.map(({ id }) => id) : []),
									)
								}
							/>
						)}
					</section>
					{bulkAction && (
						<BulkActionDialog
							action={bulkAction.action}
							tools={bulkAction.tools}
							projects={data.projects}
							people={data.people ?? []}
							currentSiteId={siteId}
							endpoint={endpoint}
							onClose={() => setBulkAction(null)}
							onSaved={(result) => {
								setBulkAction(null);
								setSelectedIds(new Set());
								setNotice(
									bulkAction.action === "move"
										? `Pārvietoti instrumenti: ${result.moved}.`
										: bulkAction.action === "writeoff"
											? `Norakstīti instrumenti: ${result.updated}.`
											: `Atjaunoti instrumenti: ${result.updated}.`,
								);
								void reload();
							}}
						/>
					)}
					{historyTool && (
						<HistoryDialog
							key={historyTool.id}
							tool={historyTool}
							endpoint={endpoint}
							onClose={() => setHistoryTool(null)}
						/>
					)}
					{editor && (
						<ToolEditor
							direct={!!data.directInventory}
							tool={editor.tool}
							projects={data.projects}
							people={data.people ?? []}
							endpoint={endpoint}
							returnFocusTo={editor.returnFocusTo}
							onWriteOff={(tool) => {
								setEditor(null);
								setBulkAction({ action: "writeoff", tools: [tool] });
							}}
							onClose={() => setEditor(null)}
							onSaved={() => {
								setEditor(null);
								setNotice("Instrumenta dati saglabāti.");
								void reload();
							}}
						/>
					)}
				</>
			) : (
				!error && (
					<output className="block py-10 text-sm text-muted-foreground">
						Ielādē instrumentu sarakstu…
					</output>
				)
			)}
		</main>
	);
}
