import { FileText, Pencil, Plus } from "lucide-react";
import { useEffect, useState } from "react";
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
import { DEMO_SITE_ID } from "../constants";
import { parseAmount } from "./accounting";
import { ContractPanel } from "./ContractPanel";
import {
	type ContractFile,
	contractFiles,
	type VersionChange,
} from "./contract-files";
import { money, total } from "./offer";
import { dateLabel, useProjectDetails, warrantyEnd } from "./project";

type Row = { id: string; title: string; due: string };
type Payment = Row & { cents: number; paid: string };
type Paper = Row & { status: string; file: string };

function useRegister<T extends Row>(name: string, defaults: T[]) {
	const key = `worksrecorded:${DEMO_SITE_ID}:warranty:${name}:v1`;
	const [saved, setSaved] = useState<T[] | null | undefined>(() => {
		try {
			const raw = localStorage.getItem(key);
			if (raw === null) return undefined;
			const value = JSON.parse(raw);
			return Array.isArray(value) &&
				value.every(
					(row) =>
						row &&
						Object.entries(defaults[0]).every(
							([k, v]) => typeof row[k] === typeof v,
						),
				)
				? value
				: null;
		} catch {
			return null;
		}
	});
	const rows = saved ?? defaults;
	const [error, setError] = useState("");
	const [editing, setEditing] = useState<T | null>(null);
	function edit(row: T | null) {
		setError("");
		setEditing(row);
	}
	function save(row: T, remove = false) {
		try {
			if (saved === null) throw Error();
			const next = remove
				? rows.filter((r) => r.id !== row.id)
				: row.id
					? rows.map((r) => (r.id === row.id ? row : r))
					: [...rows, { ...row, id: crypto.randomUUID() }];
			localStorage.setItem(key, JSON.stringify(next));
			setSaved(next);
			edit(null);
		} catch {
			setError("Neizdevās saglabāt izmaiņas pārlūkā.");
		}
	}
	return { rows, edit, editing, error, setError, save, failed: saved === null };
}

function Fields({ row }: { row: Row }) {
	return (
		<>
			<label htmlFor="warranty-title" className="grid gap-1">
				Nosaukums
				<Input
					id="warranty-title"
					required
					name="title"
					defaultValue={row.title}
					maxLength={150}
				/>
			</label>
			<label htmlFor="warranty-due" className="grid gap-1">
				Termiņš
				<Input
					id="warranty-due"
					type="date"
					name="due"
					required
					defaultValue={row.due}
				/>
			</label>
		</>
	);
}
function fields(form: FormData) {
	const title = String(form.get("title") ?? "").trim(),
		due = String(form.get("due") ?? "");
	if (!title || !due) throw Error("Norādiet nosaukumu un termiņu.");
	return { title, due };
}
function Actions({
	error,
	remove,
	cancel,
	busy,
}: {
	error: string;
	remove?: () => void;
	cancel: () => void;
	busy?: boolean;
}) {
	const [confirm, setConfirm] = useState(false);
	return (
		<>
			{error && (
				<p role="alert" className="text-sm text-destructive">
					{error}
				</p>
			)}
			<DialogFooter>
				{remove && (
					<Button
						variant="ghost"
						className="sm:mr-auto text-destructive"
						type="button"
						disabled={busy}
						onClick={() => (confirm ? remove() : setConfirm(true))}
					>
						{confirm ? "Apstiprināt dzēšanu" : "Dzēst ierakstu"}
					</Button>
				)}
				<Button
					type="button"
					variant="outline"
					disabled={busy}
					onClick={cancel}
				>
					Atcelt
				</Button>
				<Button disabled={busy} type="submit">
					Saglabāt
				</Button>
			</DialogFooter>
		</>
	);
}
function Header({ labels }: { labels: string[] }) {
	return (
		<TableHeader>
			<TableRow>
				{labels.map((label) => (
					<TableHead key={label} className="px-4">
						{label}
					</TableHead>
				))}
				<TableHead className="w-16">
					<span className="sr-only">Labot</span>
				</TableHead>
			</TableRow>
		</TableHeader>
	);
}
function Edit({ row, open }: { row: Row; open: () => void }) {
	return (
		<TableCell>
			<Button
				size="icon"
				variant="ghost"
				aria-label={`Labot ${row.title}`}
				onClick={open}
			>
				<Pencil />
			</Button>
		</TableCell>
	);
}
const unavailable = (
	<p role="alert">
		Neizdevās nolasīt saglabātos ierakstus. Pārbaudiet vietnes datu atļaujas.
	</p>
);
function day() {
	return new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Riga" }).format(
		new Date(),
	);
}
export function WarrantyPayments({ active }: { active: boolean }) {
	const { sales } = useProjectDetails();
	const retained = Math.round(total * 0.05);
	const first = Math.round(retained / 2);
	const { rows, edit, editing, error, setError, save, failed } =
		useRegister<Payment>("payments", [
			{
				id: "accept",
				title: "Pēc darbu nodošanas",
				due: sales.deadline,
				cents: first,
				paid: "",
			},
			{
				id: "end",
				title: "Garantijas termiņa beigās",
				due: warrantyEnd(sales),
				cents: retained - first,
				paid: "",
			},
		]);
	if (failed) return unavailable;
	const scheduled = rows.reduce((sum, row) => sum + row.cents, 0);
	const paid = rows.reduce((sum, row) => sum + (row.paid ? row.cents : 0), 0);
	const today = day();
	return (
		<div className="space-y-4">
			<div className="flex flex-wrap gap-3 justify-between items-center">
				<h2 className="text-lg font-semibold">Ieturējumu izmaksas grafiks</h2>
				<Button
					onClick={() =>
						edit({ id: "", title: "", due: sales.deadline, cents: 0, paid: "" })
					}
				>
					<Plus /> Pievienot izmaksu
				</Button>
			</div>
			<div className="grid gap-3 sm:grid-cols-3">
				{Object.entries({
					Ieturējums: scheduled,
					Izmaksāts: paid,
					Atlikums: scheduled - paid,
				}).map(([label, value]) => (
					<Card className="p-4 gap-1 shadow-none" key={label}>
						<span className="text-sm text-muted-foreground">{label}</span>
						<strong className="text-xl tabular-nums">{money(value)}</strong>
					</Card>
				))}
			</div>
			<Card className="py-0 shadow-none">
				<Table>
					<Header
						labels={[
							"Nosacījums",
							"Termiņš",
							"Summa",
							"Statuss",
							"Izmaksas datums",
						]}
					/>
					<TableBody>
						{[...rows]
							.sort((a, b) => a.due.localeCompare(b.due))
							.map((row) => (
								<TableRow key={row.id} className="[&>td]:px-4">
									<TableCell>{row.title}</TableCell>
									<TableCell>{dateLabel(row.due)}</TableCell>
									<TableCell>{money(row.cents)}</TableCell>
									<TableCell
										className={
											row.paid
												? "text-emerald-700"
												: row.due < today
													? "text-destructive"
													: ""
										}
									>
										{row.paid
											? "Izmaksāts"
											: row.due < today
												? "Kavēts"
												: "Plānots"}
									</TableCell>
									<TableCell>{row.paid ? dateLabel(row.paid) : "—"}</TableCell>
									<Edit row={row} open={() => edit(row)} />
								</TableRow>
							))}
					</TableBody>
				</Table>
			</Card>
			{editing && active && (
				<Dialog
					open
					onOpenChange={(open) => {
						if (!open) edit(null);
					}}
				>
					<DialogContent>
						<DialogTitle>
							{editing.id ? "Labot izmaksu" : "Pievienot izmaksu"}
						</DialogTitle>
						<DialogDescription>
							Norādiet faktisko izmaksas datumu, kad maksājums veikts. Līdz tam
							atstājiet to tukšu.
						</DialogDescription>
						<form
							className="grid gap-4 text-sm"
							onSubmit={(event) => {
								event.preventDefault();
								const form = new FormData(event.currentTarget);
								try {
									const cents = parseAmount(String(form.get("amount")));
									if (scheduled - editing.cents + cents > total)
										throw Error("Ieturējumi pārsniedz līguma summu.");
									save({
										...editing,
										...fields(form),
										cents,
										paid: String(form.get("paid") ?? ""),
									});
								} catch (issue) {
									setError(
										issue instanceof Error
											? issue.message
											: "Pārbaudiet summu.",
									);
								}
							}}
						>
							<Fields row={editing} />
							<label htmlFor="warranty-amount" className="grid gap-1">
								Summa, EUR
								<Input
									id="warranty-amount"
									name="amount"
									inputMode="decimal"
									required
									defaultValue={
										editing.cents
											? (editing.cents / 100).toFixed(2).replace(".", ",")
											: ""
									}
								/>
							</label>
							<label htmlFor="warranty-paid" className="grid gap-1">
								Izmaksas datums
								<Input
									id="warranty-paid"
									name="paid"
									type="date"
									max={today}
									defaultValue={editing.paid}
								/>
							</label>
							<Actions
								error={error}
								cancel={() => edit(null)}
								remove={editing.id ? () => save(editing, true) : undefined}
							/>
						</form>
					</DialogContent>
				</Dialog>
			)}
		</div>
	);
}

export function WarrantyDocuments({
	active,
	handover,
}: {
	active: boolean;
	handover: boolean;
}) {
	const { sales } = useProjectDetails();
	const states = handover
		? ["Sagatavošanā", "Nodots parakstīšanai", "Parakstīts"]
		: ["Nav saņemts", "Saņemts", "Pārbaudīts"];
	const { rows, edit, editing, error, setError, save, failed } =
		useRegister<Paper>(
			handover ? "handover" : "required",
			handover
				? [
						{
							id: "site",
							title: "Būvlaukuma nodošanas akts",
							status: states[2],
							due: sales.start,
							file: "handover",
						},
						{
							id: "works",
							title: "Būvdarbu nodošanas un pieņemšanas akts",
							status: states[0],
							due: sales.deadline,
							file: "",
						},
					]
				: [
						"Izpildrasējumi",
						"Materiālu atbilstības deklarācijas",
						"Garantijas apliecinājumi",
						"Iekārtu ekspluatācijas instrukcijas",
					].map((title, i) => ({
						id: String(i + 1),
						title,
						due: sales.deadline,
						status: states[0],
						file: "",
					})),
		);
	const [files, setFiles] = useState<ContractFile[]>([]);
	const [preview, setPreview] = useState("");
	const [busy, setBusy] = useState(false);
	const [readError, setReadError] = useState("");
	const doc = files.find((f) => f.id === preview);
	useEffect(() => {
		if (!active) return;
		let ignore = false;
		setReadError("");
		contractFiles()
			.then((result) => {
				if (!ignore) setFiles(result);
			})
			.catch(() => {
				if (!ignore) setReadError("Dokumenti nav pieejami šajā pārlūkā.");
			});
		return () => {
			ignore = true;
		};
	}, [active]);
	async function revise(change: VersionChange) {
		setBusy(true);
		setError("");
		try {
			setFiles(await contractFiles(change));
			return true;
		} catch (issue) {
			setError(
				issue instanceof Error
					? issue.message
					: "Neizdevās saglabāt dokumentu.",
			);
			return false;
		} finally {
			setBusy(false);
		}
	}
	if (failed) return unavailable;
	const add = handover ? "Pievienot aktu" : "Pievienot prasību";
	return (
		<div className="space-y-4">
			<div className="flex items-center justify-between flex-wrap gap-3">
				<h2 className="text-lg font-semibold">
					{handover ? "Nodošanas akti" : "Obligātie dokumenti"}{" "}
					<span className="text-sm text-muted-foreground">
						· {states[2]} {rows.filter((r) => r.status === states[2]).length}/
						{rows.length}
					</span>
				</h2>
				<Button
					onClick={() =>
						edit({
							id: "",
							title: "",
							status: states[0],
							file: "",
							due: sales.deadline,
						})
					}
				>
					<Plus />
					{add}
				</Button>
			</div>
			{readError && <p role="alert">{readError}</p>}
			<Card className="py-0 shadow-none">
				<Table>
					<Header labels={["Nosaukums", "Termiņš", "Statuss", "Dokuments"]} />
					<TableBody>
						{rows.map((row) => {
							const linked = files.find((f) => f.id === row.file);
							return (
								<TableRow key={row.id} className="[&>td]:px-4">
									<TableCell>{row.title}</TableCell>
									<TableCell>{dateLabel(row.due)}</TableCell>
									<TableCell
										className={
											row.status === states[2] ? "text-emerald-700" : ""
										}
									>
										{row.status}
									</TableCell>
									<TableCell>
										{linked ? (
											<button
												type="button"
												className="flex items-center gap-2 text-primary hover:underline"
												onClick={() => {
													setError("");
													setPreview(linked.id);
												}}
											>
												<FileText className="size-4" />
												{linked.name}
											</button>
										) : (
											<Button
												variant="outline"
												size="sm"
												onClick={() => edit(row)}
											>
												{row.file
													? "Aizstāt trūkstošo failu"
													: "Pievienot failu"}
											</Button>
										)}
									</TableCell>
									<Edit row={row} open={() => edit(row)} />
								</TableRow>
							);
						})}
					</TableBody>
				</Table>
			</Card>
			{doc && active && (
				<ContractPanel
					key={doc.id}
					doc={doc}
					busy={busy}
					error={error}
					onChange={revise}
					onClose={() => setPreview("")}
				/>
			)}
			{editing && active && (
				<Dialog
					open
					onOpenChange={(open) => {
						if (!open && !busy) edit(null);
					}}
				>
					<DialogContent>
						<DialogTitle>{editing.id ? "Labot ierakstu" : add}</DialogTitle>
						<DialogDescription>
							Izvēlieties dokumentu vai augšupielādējiet jaunu. Faili paliek
							sadaļā Dokumenti arī pēc ieraksta dzēšanas.
						</DialogDescription>
						<form
							className="grid gap-4 text-sm"
							onSubmit={async (event) => {
								event.preventDefault();
								if (busy) return;
								const form = new FormData(event.currentTarget);
								const file =
									event.currentTarget.querySelector<HTMLInputElement>(
										'input[type="file"]',
									)?.files?.[0];
								setBusy(true);
								try {
									const row = {
										...editing,
										...fields(form),
										status: String(form.get("status")),
										file: String(form.get("document") ?? ""),
									};
									if (file) {
										if (!file.size) throw Error("Fails ir tukšs.");
										row.file = crypto.randomUUID();
										setFiles(
											await contractFiles({ attach: file, fileId: row.file }),
										);
									}
									save(row);
								} catch (issue) {
									setError(
										issue instanceof Error
											? issue.message
											: "Neizdevās saglabāt dokumentu.",
									);
								} finally {
									setBusy(false);
								}
							}}
						>
							<Fields row={editing} />
							<label htmlFor="warranty-status" className="grid gap-1">
								Statuss
								<select
									id="warranty-status"
									className="rounded-md border bg-background p-2"
									name="status"
									defaultValue={editing.status}
								>
									{states.map((state) => (
										<option key={state}>{state}</option>
									))}
								</select>
							</label>
							<label htmlFor="warranty-document" className="grid gap-1">
								Dokuments
								<select
									id="warranty-document"
									className="w-full rounded-md border bg-background p-2"
									name="document"
									defaultValue={editing.file}
								>
									<option value="">Bez faila</option>
									{editing.file &&
										!files.some((f) => f.id === editing.file) && (
											<option value={editing.file}>Fails nav pieejams</option>
										)}
									{files.map((file) => (
										<option key={file.id} value={file.id}>
											{file.name} · v{1 + (file.history?.length ?? 0)}
										</option>
									))}
								</select>
							</label>
							<label htmlFor="warranty-file" className="grid gap-1">
								Augšupielādēt jaunu failu
								<Input id="warranty-file" type="file" />
							</label>
							<Actions
								busy={busy}
								error={error}
								cancel={() => edit(null)}
								remove={editing.id ? () => save(editing, true) : undefined}
							/>
						</form>
					</DialogContent>
				</Dialog>
			)}
		</div>
	);
}
