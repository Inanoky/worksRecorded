import { Plus, Search, ShieldCheck } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import {
	Table,
	TableBody,
	TableCell,
	TableHead,
	TableHeader,
	TableRow,
} from "@/components/ui/table";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils/utils";
import { DEMO_PROJECT_NAME, DEMO_SITE_ID } from "../constants";

import { WarrantyDocuments, WarrantyPayments } from "./WarrantyRegisters";

const states = {
	open: "Pieteikts",
	working: "Novēršanā",
	resolved: "Novērsts",
};
type Status = keyof typeof states;
type Defect = {
	id: string;
	title: string;
	location: string;
	owner: string;
	reported: string;
	due: string;
	status: Status;
	notes: string;
};
const examples: Defect[] = [
	{
		id: "G-003",
		title: "Radiatora ventiļa noplūde",
		location: "2. stāvs · 206",
		owner: "Andris Eglītis",
		reported: "2026-12-21",
		due: "2027-01-05",
		status: "open",
		notes: "Pārbaudīt savienojumu un nomainīt blīvi.",
	},
	{
		id: "G-002",
		title: "Plaisa grīdas šuvē",
		location: "1. stāvs · 104",
		owner: "Jānis Ozols",
		reported: "2026-12-18",
		due: "2027-01-12",
		status: "working",
		notes: "Veikta apsekošana. Saskaņot remonta datumu.",
	},
	{
		id: "G-001",
		title: "Nostiprināt ventilācijas resti",
		location: "2. stāvs · 204",
		owner: "Andris Eglītis",
		reported: "2026-12-10",
		due: "2026-12-16",
		status: "resolved",
		notes: "Nomainīti stiprinājumi. Darbs pieņemts 15.12.2026.",
	},
];
function today() {
	const d = new Date();
	return new Date(d.getTime() - d.getTimezoneOffset() * 60000)
		.toISOString()
		.slice(0, 10);
}
const snagExamples: Defect[] = [
	{
		id: "D-002",
		title: "Pielāgot durvju aizvērēju",
		location: "1. stāvs · 104",
		owner: "Jānis Ozols",
		reported: "2026-11-25",
		due: "2026-11-29",
		status: "working",
		notes: "Durvis neaizveras līdz galam.",
	},
	{
		id: "D-001",
		title: "Atjaunot krāsojumu pie palodzes",
		location: "2. stāvs · 206",
		owner: "Ilze Krūmiņa",
		reported: "2026-11-24",
		due: "2026-11-28",
		status: "resolved",
		notes: "Krāsojums atjaunots un pārbaudīts.",
	},
];
function read(key: string, initial: Defect[]) {
	try {
		const saved = localStorage.getItem(key);
		if (saved === null) return initial;
		const records: Defect[] = JSON.parse(saved);
		if (
			Array.isArray(records) &&
			records.every(
				(row) =>
					row &&
					Object.hasOwn(states, row.status) &&
					typeof row.title === "string",
			)
		)
			return records;
	} catch {
		return null;
	}
	return null;
}
function date(value: string) {
	return value.split("-").reverse().join(".");
}
export function OzoluWarranty({ active }: { active: boolean }) {
	const sections = [
		"Pieteikumi",
		"Defektu saraksts",
		"Ieturējumu izmaksa",
		"Obligātie dokumenti",
		"Nodošanas akti",
	] as const;
	const [tab, setTab] = useState<(typeof sections)[number]>("Pieteikumi");
	return (
		<div className="mx-auto max-w-7xl space-y-5">
			<header className="flex items-center justify-between flex-wrap gap-3">
				<h1 className="text-2xl font-semibold tracking-tight">Garantija</h1>
				<nav
					aria-label="Garantijas sadaļas"
					className="flex flex-wrap gap-1 rounded-lg bg-muted p-1"
				>
					{sections.map((section) => (
						<Button
							key={section}
							size="sm"
							variant={tab === section ? "outline" : "ghost"}
							aria-current={tab === section ? "page" : undefined}
							onClick={() => setTab(section)}
						>
							{section}
						</Button>
					))}
				</nav>
			</header>
			{tab === "Pieteikumi" || tab === "Defektu saraksts" ? (
				<DefectRegister
					active={active}
					key={tab}
					snags={tab === "Defektu saraksts"}
				/>
			) : tab === "Ieturējumu izmaksa" ? (
				<WarrantyPayments active={active} />
			) : (
				<WarrantyDocuments
					key={tab}
					active={active}
					handover={tab === "Nodošanas akti"}
				/>
			)}
		</div>
	);
}
function DefectRegister({
	active,
	snags,
}: {
	active: boolean;
	snags: boolean;
}) {
	const key = `worksrecorded:${DEMO_SITE_ID}:${snags ? "snags" : "warranty"}:v1`;
	const title = snags ? "Defektu saraksts" : "Garantijas pieteikumi";
	const addLabel = snags ? "Jauns defekts" : "Jauns pieteikums";
	const [rows, setRows] = useState(() =>
		read(key, snags ? snagExamples : examples),
	);
	const [edit, setEdit] = useState<Defect | null>(null);
	const [query, setQuery] = useState("");
	const [filter, setFilter] = useState("all");
	const [error, setError] = useState("");
	if (!rows)
		return (
			<p role="alert">
				Neizdevās nolasīt ierakstus. Pārbaudiet vietnes datu atļaujas.
			</p>
		);
	const visible = rows.filter(
		(row) =>
			(filter === "all" || row.status === filter) &&
			[row.id, row.title, row.location, row.owner, row.notes]
				.join(" ")
				.toLocaleLowerCase("lv")
				.includes(query.trim().toLocaleLowerCase("lv")),
	);
	function open(row: Defect) {
		setEdit(row);
		setError("");
	}
	return (
		<div className="mx-auto max-w-7xl space-y-5">
			<div className="flex flex-wrap items-center justify-between gap-3">
				<span className="text-sm text-muted-foreground">
					Novērsti {rows.filter((r) => r.status === "resolved").length} no{" "}
					{rows.length}
				</span>
				<Button
					onClick={() =>
						open({
							id: "",
							title: "",
							location: "",
							owner: "",
							reported: today(),
							due: "",
							status: "open",
							notes: "",
						})
					}
				>
					<Plus />
					{addLabel}
				</Button>
			</div>
			<Card className="gap-0 overflow-hidden py-0 shadow-none">
				<div className="flex flex-wrap items-center justify-between gap-3 border-b p-4">
					<h2 className="flex items-center gap-2 font-semibold">
						<ShieldCheck className="size-5 text-emerald-700" />
						{title} ({visible.length})
					</h2>
					<div className="flex flex-wrap items-center gap-2">
						<select
							className="h-9 rounded-md border bg-background px-2 text-sm"
							aria-label="Filtrēt pēc statusa"
							value={filter}
							onChange={(e) => setFilter(e.target.value)}
						>
							<option value="all">Visi statusi</option>
							{Object.entries(states).map(([v, label]) => (
								<option key={v} value={v}>
									{label}
								</option>
							))}
						</select>
						<div className="relative">
							<Search className="absolute top-2.5 left-3 size-4 text-muted-foreground" />
							<Input
								className="pl-9"
								type="search"
								aria-label={snags ? "Meklēt defektu" : "Meklēt pieteikumu"}
								placeholder="Defekts, vieta, atbildīgais…"
								value={query}
								onChange={(e) => setQuery(e.target.value)}
							/>
						</div>
					</div>
				</div>
				<Table>
					<TableHeader className="bg-muted/40">
						<TableRow>
							{[
								"Nr.",
								"Defekts",
								"Vieta",
								"Atbildīgais",
								"Pieteikts",
								"Termiņš",
								"Statuss",
							].map((label) => (
								<TableHead key={label} className="px-4">
									{label}
								</TableHead>
							))}
						</TableRow>
					</TableHeader>
					<TableBody>
						{visible.map((row) => {
							const overdue = row.status !== "resolved" && row.due < today();
							return (
								<TableRow
									key={row.id}
									className="cursor-pointer"
									onClick={() => open(row)}
								>
									<TableCell className="px-4 text-muted-foreground">
										{row.id}
									</TableCell>
									<TableCell className="px-4">
										<button
											type="button"
											className="max-w-72 whitespace-normal py-2 text-left font-medium text-emerald-700 hover:underline dark:text-emerald-400"
										>
											{row.title}
										</button>
									</TableCell>
									<TableCell className="px-4">{row.location}</TableCell>
									<TableCell className="px-4">{row.owner}</TableCell>
									<TableCell className="px-4">{date(row.reported)}</TableCell>
									<TableCell
										className={cn("px-4", overdue && "text-destructive")}
									>
										{date(row.due)}
										{overdue && " · Kavēts"}
									</TableCell>
									<TableCell className="px-4">
										<span
											className={cn(
												"rounded-full px-2.5 py-1 text-xs font-medium",
												{
													open: "bg-amber-100 text-amber-900",
													working: "bg-blue-100 text-blue-800",
													resolved: "bg-emerald-100 text-emerald-800",
												}[row.status],
											)}
										>
											{states[row.status]}
										</span>
									</TableCell>
								</TableRow>
							);
						})}
						{!visible.length && (
							<TableRow>
								<TableCell
									colSpan={7}
									className="py-12 text-center text-muted-foreground"
								>
									Ieraksti nav atrasti.
								</TableCell>
							</TableRow>
						)}
					</TableBody>
				</Table>
				<p className="border-t bg-muted/30 p-4 text-xs text-muted-foreground">
					Izmaiņas saglabājas tikai šajā pārlūkā.
				</p>
			</Card>
			{active && edit && (
				<Dialog
					open
					onOpenChange={(v) => {
						if (!v) setEdit(null);
					}}
				>
					<DialogContent className="max-h-[90dvh] overflow-y-auto">
						<DialogTitle>{edit.id || addLabel}</DialogTitle>
						<DialogDescription>
							{title} · {DEMO_PROJECT_NAME}
						</DialogDescription>
						<form
							className="grid gap-3 text-sm"
							onSubmit={(e) => {
								e.preventDefault();
								const record = {
									...edit,
									id:
										edit.id ||
										`${snags ? "D" : "G"}-${String(rows.length + 1).padStart(3, "0")}`,
								};
								if (
									!record.title.trim() ||
									!record.location.trim() ||
									!record.owner.trim() ||
									(record.status === "resolved" && !record.notes.trim())
								) {
									setError(
										"Aizpildiet obligātos laukus un aprakstiet paveikto, ja defekts novērsts.",
									);
									return;
								}
								const next = edit.id
									? rows.map((r) => (r.id === edit.id ? record : r))
									: [record, ...rows];
								try {
									localStorage.setItem(key, JSON.stringify(next));
									setRows(next);
									setEdit(null);
									setFilter("all");
									setQuery("");
								} catch {
									setError("Neizdevās saglabāt ierakstu.");
								}
							}}
						>
							{(
								[
									["title", "Defekts"],
									["location", "Vieta"],
									["owner", "Atbildīgais"],
								] as const
							).map(([k, label]) => (
								<div key={k}>
									<label htmlFor={`w-${k}`}>{label}</label>
									<Input
										required
										id={`w-${k}`}
										maxLength={220}
										value={edit[k]}
										onChange={(e) => setEdit({ ...edit, [k]: e.target.value })}
									/>
								</div>
							))}
							<div className="grid grid-cols-2 gap-3">
								<div>
									<label htmlFor="reported">Pieteikts</label>
									<Input
										id="reported"
										type="date"
										required
										value={edit.reported}
										onChange={(e) =>
											setEdit({ ...edit, reported: e.target.value })
										}
									/>
								</div>
								<div>
									<label htmlFor="due">Termiņš</label>
									<Input
										id="due"
										type="date"
										required
										min={edit.reported}
										value={edit.due}
										onChange={(e) => setEdit({ ...edit, due: e.target.value })}
									/>
								</div>
							</div>
							<div className="grid gap-1">
								<label htmlFor="w-status">Statuss</label>
								<select
									className="h-9 rounded-md border bg-background px-2"
									id="w-status"
									value={edit.status}
									onChange={(e) =>
										setEdit({ ...edit, status: e.target.value as Status })
									}
								>
									{Object.entries(states).map(([v, label]) => (
										<option key={v} value={v}>
											{label}
										</option>
									))}
								</select>
							</div>
							<div>
								<label htmlFor="w-notes">Piezīmes un paveiktais</label>
								<Textarea
									id="w-notes"
									required={edit.status === "resolved"}
									value={edit.notes}
									onChange={(e) => setEdit({ ...edit, notes: e.target.value })}
								/>
							</div>
							{error && (
								<p role="alert" className="text-destructive">
									{error}
								</p>
							)}
							<DialogFooter>
								<Button
									type="button"
									variant="outline"
									onClick={() => setEdit(null)}
								>
									Atcelt
								</Button>
								<Button type="submit">Saglabāt</Button>
							</DialogFooter>
						</form>
					</DialogContent>
				</Dialog>
			)}
		</div>
	);
}
