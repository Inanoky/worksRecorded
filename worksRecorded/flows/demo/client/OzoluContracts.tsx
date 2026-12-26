"use client";

import {
	Download,
	FileText,
	FolderOpen,
	Search,
	Trash2,
	Upload,
} from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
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
import { cn } from "@/lib/utils/utils";
import { ContractPanel } from "./ContractPanel";
import { type ContractFile, contractFiles } from "./contract-files";
import { DriveFolder } from "./DriveFolder";
import { downloadFile } from "./offer";

function sizeLabel(size: number) {
	if (size < 1024) return `${size} B`;
	if (size < 1048576) return `${Math.ceil(size / 1024)} KB`;
	return `${(size / 1048576).toLocaleString("lv-LV", { maximumFractionDigits: 1 })} MB`;
}

export function OzoluContracts({ active }: { active: boolean }) {
	const input = useRef<HTMLInputElement>(null);
	const [files, setFiles] = useState<ContractFile[]>([]);
	const [selected, setSelected] = useState<string | null>(null);
	const doc = files.find((item) => item.id === selected);
	const [search, setSearch] = useState("");
	const [pending, setPending] = useState<ContractFile | null>(null);
	const [busy, setBusy] = useState(true);
	const [error, setError] = useState("");
	const [dragging, setDragging] = useState(false);
	const revision = useRef(0);

	const refresh = useCallback(
		async (change?: Parameters<typeof contractFiles>[0]) => {
			const id = ++revision.current;
			setBusy(true);
			setError("");
			try {
				const result = await contractFiles(change);
				if (id !== revision.current) return false;
				setFiles(result);
				if (change && "add" in change) setSearch("");
				return true;
			} catch (issue) {
				if (id === revision.current)
					setError(
						issue instanceof Error && !(issue instanceof DOMException)
							? issue.message
							: "Neizdevās piekļūt dokumentiem. Pārbaudiet pārlūka krātuves atļaujas un brīvo vietu.",
					);
				return false;
			} finally {
				if (id === revision.current) setBusy(false);
			}
		},
		[],
	);
	useEffect(() => {
		if (active) void refresh();
	}, [active, refresh]);
	const addFiles = (selected: FileList | null) => {
		if (!busy && selected?.length) void refresh({ add: Array.from(selected) });
	};
	const query = search.trim().toLocaleLowerCase("lv-LV");
	const visible = files.filter((item) =>
		item.name.toLocaleLowerCase("lv-LV").includes(query),
	);
	return (
		<div className="mx-auto max-w-7xl space-y-5">
			<div className="flex flex-wrap items-center justify-between gap-3">
				<div>
					<h1 className="text-2xl font-semibold tracking-tight">Līgumi</h1>
					<p className="mt-1 text-sm text-muted-foreground">
						Līgumi, pielikumi, vienošanās un citi juridiskie dokumenti.
					</p>
				</div>
				<div className="flex flex-wrap gap-2">
					<DriveFolder />
					<DriveFolder provider="sharepoint" />
					<Button disabled={busy} onClick={() => input.current?.click()}>
						<Upload /> Pievienot dokumentus
					</Button>
				</div>
				<input
					ref={input}
					hidden
					type="file"
					multiple
					aria-label="Izvēlēties dokumentus"
					onChange={(event) => {
						addFiles(event.currentTarget.files);
						event.currentTarget.value = "";
					}}
				/>
			</div>
			<Card
				className={cn(
					"gap-0 overflow-hidden py-0 shadow-none",
					dragging &&
						"border-emerald-500 bg-emerald-500/5 ring-2 ring-emerald-500/20",
				)}
				onDragOver={(event) => {
					event.preventDefault();
					setDragging(true);
				}}
				onDragLeave={(event) => {
					if (
						!(event.relatedTarget instanceof Node) ||
						!event.currentTarget.contains(event.relatedTarget)
					)
						setDragging(false);
				}}
				onDrop={(event) => {
					event.preventDefault();
					setDragging(false);
					addFiles(event.dataTransfer.files);
				}}
			>
				<div className="flex flex-wrap items-center justify-between gap-3 border-b p-4">
					<h2 className="flex items-center gap-2 font-semibold">
						<FolderOpen className="size-5 text-emerald-700" />
						Dokumenti{" "}
						<span className="text-sm font-normal text-muted-foreground">
							{files.length}
						</span>
					</h2>
					<div className="relative w-full sm:max-w-72">
						<Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
						<Input
							type="search"
							className="pl-9"
							placeholder="Meklēt dokumentu…"
							aria-label="Meklēt dokumentu"
							value={search}
							onChange={(event) => setSearch(event.target.value)}
						/>
					</div>
				</div>
				{error && (
					<div
						role="alert"
						className="flex flex-wrap items-center gap-2 p-4 text-sm text-destructive"
					>
						{error}
						<Button variant="outline" size="sm" onClick={() => void refresh()}>
							Mēģināt vēlreiz
						</Button>
					</div>
				)}
				<ul className="divide-y" aria-busy={busy}>
					{visible.map((file) => (
						<li
							key={file.id}
							className="flex items-center gap-3 px-4 py-3 hover:bg-muted/30"
						>
							<button
								type="button"
								className="flex min-w-0 flex-1 items-center gap-3 text-left hover:underline"
								title={file.name}
								onClick={() => setSelected(file.id)}
							>
								<FileText
									className="size-5 shrink-0 text-muted-foreground"
									aria-hidden="true"
								/>
								<span className="min-w-0 flex-1">
									<span className="block truncate text-sm font-medium">
										{file.name}
									</span>
									<span className="text-xs text-muted-foreground">
										{new Date(file.date).toLocaleDateString("lv-LV")} ·{" "}
										{sizeLabel(file.blob.size)} · v
										{(file.history?.length ?? 0) + 1}
										{file.signed?.length ? " · Pievienots paraksta fails" : ""}
									</span>
								</span>
							</button>
							<Button
								size="icon"
								variant="ghost"
								title="Lejupielādēt"
								aria-label={`Lejupielādēt ${file.name}`}
								onClick={() => downloadFile(file.name, file.blob)}
							>
								<Download />
							</Button>
							<Button
								size="icon"
								variant="ghost"
								title="Dzēst"
								disabled={busy}
								aria-label={`Dzēst ${file.name}`}
								className="text-muted-foreground hover:text-destructive"
								onClick={() => setPending(file)}
							>
								<Trash2 />
							</Button>
						</li>
					))}
				</ul>
				{!visible.length && !error && (
					<p className="py-8 text-center text-sm text-muted-foreground">
						{busy
							? "Ielādē dokumentus…"
							: query
								? "Dokumenti nav atrasti."
								: "Mape ir tukša."}
					</p>
				)}
				<div className="border-t bg-muted/30 px-4 py-3 text-xs text-muted-foreground">
					<span className="hidden sm:inline">Ievelciet failus šajā mapē. </span>
					Faili tiek glabāti tikai šajā pārlūkā. Dzēšot vietnes datus, tie tiks
					zaudēti.
				</div>
			</Card>
			{doc && active && (
				<ContractPanel
					key={doc.id}
					doc={doc}
					onClose={() => setSelected(null)}
					busy={busy}
					error={error}
					onChange={refresh}
				/>
			)}
			{pending && active && (
				<Dialog
					open
					onOpenChange={(open) => {
						if (!open) setPending(null);
					}}
				>
					<DialogContent>
						<DialogTitle>Dzēst dokumentu?</DialogTitle>
						<DialogDescription className="break-all">
							Fails “{pending.name}” kopā ar visām versijām un pielikumiem tiks
							neatgriezeniski dzēsts no šī pārlūka.
						</DialogDescription>
						<DialogFooter>
							<Button variant="outline" onClick={() => setPending(null)}>
								Atcelt
							</Button>
							<Button
								variant="destructive"
								disabled={busy}
								onClick={() => {
									void refresh({ remove: pending.id });
									setPending(null);
								}}
							>
								Dzēst
							</Button>
						</DialogFooter>
					</DialogContent>
				</Dialog>
			)}
		</div>
	);
}
