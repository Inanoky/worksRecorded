import {
	ChevronRight,
	Download,
	FileText,
	Mail,
	Paperclip,
	Plus,
	Trash2,
	Upload,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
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
import { Textarea } from "@/components/ui/textarea";
import { downloadFile } from "./offer";
import { dateLabel, useProjectDetails } from "./project";
import {
	correspondence,
	projectDay,
	type SalesAttachment,
	type SalesItem,
	salesArchive,
	salesUploads,
} from "./sales-archive";

function Attachment({ file }: { file: SalesAttachment }) {
	const label = (
		<>
			<FileText className="size-4 shrink-0 text-muted-foreground" />
			<span className="min-w-0 break-all">{file.name}</span>
			<Download className="size-3.5 shrink-0" />
		</>
	);
	const style =
		"inline-flex max-w-full items-center gap-2 text-left text-sm text-emerald-700 hover:underline dark:text-emerald-300";
	return "url" in file ? (
		<a className={style} href={file.url} download={file.name}>
			{label}
		</a>
	) : (
		<button
			type="button"
			className={style}
			onClick={() => downloadFile(file.name, file.blob)}
		>
			{label}
		</button>
	);
}

function EmailForm({
	busy,
	save,
}: {
	busy: boolean;
	save: (item: SalesItem) => void;
}) {
	const { sales } = useProjectDetails();
	return (
		<form
			className="grid gap-3 text-sm sm:grid-cols-2"
			onSubmit={(event) => {
				event.preventDefault();
				const fields = new FormData(event.currentTarget);
				const field = (key: string) => String(fields.get(key) ?? "").trim();
				const files = Array.from(
					event.currentTarget.querySelector<HTMLInputElement>(
						"[name=attachments]",
					)?.files ?? [],
				);
				save({
					id: crypto.randomUUID(),
					date: field("date"),
					message: {
						subject: field("subject"),
						from: field("from"),
						to: field("to"),
						body: field("body"),
					},
					files: files.map((blob) => ({ name: blob.name, blob })),
				});
			}}
		>
			<label htmlFor="oz-mail-subject" className="grid gap-1 sm:col-span-2">
				Temats
				<Input id="oz-mail-subject" name="subject" required maxLength={300} />
			</label>
			<label htmlFor="oz-mail-from" className="grid gap-1">
				No
				<Input
					id="oz-mail-from"
					name="from"
					required
					placeholder={sales.email}
					maxLength={240}
				/>
			</label>
			<label htmlFor="oz-mail-to" className="grid gap-1">
				Kam
				<Input
					id="oz-mail-to"
					name="to"
					required
					placeholder={sales.manager}
					maxLength={240}
				/>
			</label>
			<label htmlFor="oz-mail-date" className="grid gap-1">
				Datums
				<Input
					id="oz-mail-date"
					name="date"
					type="date"
					required
					defaultValue={projectDay()}
				/>
			</label>
			<label htmlFor="oz-mail-files" className="grid min-w-0 gap-1">
				Pielikumi
				<Input id="oz-mail-files" name="attachments" type="file" multiple />
			</label>
			<label htmlFor="oz-mail-body" className="grid gap-1 sm:col-span-2">
				E-pasta saturs
				<Textarea
					className="min-h-32"
					id="oz-mail-body"
					name="body"
					placeholder="Ielīmējiet vēstules tekstu…"
					required
				/>
			</label>
			<DialogFooter className="sm:col-span-2">
				<Button type="submit" disabled={busy}>
					Saglabāt e-pastu
				</Button>
			</DialogFooter>
		</form>
	);
}

export function SalesArchive({ active }: { active: boolean }) {
	const [saved, setSaved] = useState<SalesItem[]>([]);
	const [mail, setMail] = useState(true);
	const [dialog, setDialog] = useState<"mail" | SalesItem | null>(null);
	const [error, setError] = useState("");
	const [busy, setBusy] = useState(false);
	const picker = useRef<HTMLInputElement>(null);
	const revision = useRef(0);
	useEffect(() => {
		if (!active || typeof indexedDB === "undefined") return;
		function reload() {
			const current = ++revision.current;
			salesArchive().then(
				(items) => {
					if (current === revision.current) setSaved(items);
				},
				() => {
					if (current === revision.current)
						setError("Neizdevās atvērt saraksti šajā pārlūkā.");
				},
			);
		}
		reload();
		window.addEventListener("focus", reload);
		return () => {
			revision.current++;
			window.removeEventListener("focus", reload);
		};
	}, [active]);
	async function update(change: { add: SalesItem[] } | { remove: string }) {
		setError("");
		if ("add" in change) {
			if (
				change.add.some(
					(item) =>
						item.message &&
						(!item.message.subject ||
							(!item.files.length &&
								(!item.message.from ||
									!item.message.to ||
									!item.message.body))),
				)
			) {
				setError("Aizpildiet vēstules laukus.");
				return;
			}
			if (
				change.add.some((item) =>
					item.files.some((file) => "blob" in file && !file.blob.size),
				)
			) {
				setError("Pielikums ir tukšs.");
				return;
			}
		}
		setBusy(true);
		try {
			const items = await salesArchive(change);
			revision.current++;
			setSaved(items);
			setDialog(null);
		} catch {
			setError(
				"Neizdevās saglabāt izmaiņas. Pārbaudiet vietu pārlūka krātuvē.",
			);
		} finally {
			setBusy(false);
		}
	}
	const all = [...saved, ...correspondence].sort((a, b) =>
		b.date.localeCompare(a.date),
	);
	const emails = all.filter((item) => item.message);
	const files = all.flatMap((item) =>
		item.files.map((file, index) => ({ item, file, index })),
	);
	function remove(item: SalesItem) {
		return (
			saved.includes(item) && (
				<Button
					size="icon"
					variant="ghost"
					aria-label={`Dzēst · ${item.message?.subject ?? item.files[0]?.name}`}
					disabled={busy}
					onClick={() => {
						setError("");
						setDialog(item);
					}}
				>
					<Trash2 className="size-4" />
				</Button>
			)
		);
	}
	return (
		<Card className="min-w-0 gap-4 p-5 shadow-none">
			<div className="flex flex-wrap items-center justify-between gap-2">
				<h2 className="font-semibold">Sarakste un dokumenti</h2>
				<div className="flex flex-wrap gap-2">
					<input
						type="file"
						hidden
						ref={picker}
						multiple
						aria-label={mail ? "E-pasta faili" : "Cenu pieprasījuma dokumenti"}
						accept={mail ? ".eml,.msg" : undefined}
						onChange={(event) => {
							const files = Array.from(event.currentTarget.files ?? []);
							event.currentTarget.value = "";
							if (!files.length) return;
							try {
								void update({ add: salesUploads(files, mail) });
							} catch (issue) {
								setError(
									issue instanceof Error
										? issue.message
										: "Failu nevar nolasīt.",
								);
							}
						}}
					/>
					<Button
						size="sm"
						variant="outline"
						disabled={busy}
						onClick={() => picker.current?.click()}
					>
						<Upload />
						{mail ? "Importēt EML / MSG" : "Pievienot dokumentus"}
					</Button>
					{mail && (
						<Button
							size="sm"
							variant="outline"
							onClick={() => {
								setError("");
								setDialog("mail");
							}}
						>
							<Plus />
							Pievienot e-pastu
						</Button>
					)}
				</div>
			</div>
			<div className="flex flex-wrap gap-1 self-start rounded-lg bg-muted p-1">
				<Button
					size="sm"
					aria-pressed={mail}
					variant={mail ? "outline" : "ghost"}
					onClick={() => setMail(true)}
				>
					<Mail />
					E-pasti ({emails.length})
				</Button>
				<Button
					size="sm"
					aria-pressed={!mail}
					variant={!mail ? "outline" : "ghost"}
					onClick={() => setMail(false)}
				>
					<Paperclip />
					Dokumenti ({files.length})
				</Button>
			</div>
			{error && !dialog && (
				<p role="alert" className="text-sm text-destructive">
					{error}
				</p>
			)}
			<div className="max-h-96 divide-y overflow-auto text-sm">
				{mail
					? emails.map(
							(item) =>
								item.message && (
									<div className="flex items-start gap-2" key={item.id}>
										<details className="group min-w-0 flex-1">
											<summary className="flex cursor-pointer list-none items-center gap-2 py-3 hover:bg-muted/30">
												<ChevronRight className="size-4 shrink-0 group-open:rotate-90" />
												<span className="mr-auto min-w-0 break-words font-medium">
													{item.message.subject}
													{item.message.from && (
														<span className="mt-1 block text-xs font-normal text-muted-foreground">
															{item.message.from} → {item.message.to}
														</span>
													)}
												</span>
												{item.files.length > 0 && (
													<Paperclip className="size-3.5 shrink-0 text-muted-foreground" />
												)}
												<time
													dateTime={item.date}
													className="text-xs tabular-nums text-muted-foreground"
												>
													{dateLabel(item.date)}
												</time>
											</summary>
											<div className="grid gap-3 pb-4 pl-6">
												{item.message.body && (
													<p className="whitespace-pre-wrap break-words">
														{item.message.body}
													</p>
												)}
												{item.files.map((file, index) => (
													<Attachment
														key={`${file.name}-${index}`}
														file={file}
													/>
												))}
											</div>
										</details>
										{remove(item)}
									</div>
								),
						)
					: files.map(({ item, file, index }) => (
							<div
								key={`${item.id}-${index}`}
								className="flex items-center justify-between gap-3 py-3"
							>
								<div className="min-w-0">
									<Attachment file={file} />
									<p className="mt-1 truncate text-xs text-muted-foreground">
										{item.message?.subject ?? "Cenu pieprasījuma dokuments"}
									</p>
								</div>
								<time
									className="ml-auto text-xs text-muted-foreground"
									dateTime={item.date}
								>
									{dateLabel(item.date)}
								</time>
								{!item.message && remove(item)}
							</div>
						))}
			</div>
			{dialog && active && (
				<Dialog
					open
					onOpenChange={(open) => {
						if (!open && !busy) {
							setDialog(null);
							setError("");
						}
					}}
				>
					<DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-xl">
						{dialog === "mail" ? (
							<>
								<DialogTitle>Pievienot e-pastu</DialogTitle>
								<DialogDescription>
									Vēstule un pielikumi saglabāsies šajā pārlūkā. Vēstule netiks
									nosūtīta.
								</DialogDescription>
								<EmailForm
									busy={busy}
									save={(item) => void update({ add: [item] })}
								/>
							</>
						) : (
							<>
								<DialogTitle>
									{dialog.message
										? "Dzēst e-pastu un tā pielikumus?"
										: "Dzēst dokumentu?"}
								</DialogTitle>
								<DialogDescription className="break-all">
									{dialog.message?.subject ?? dialog.files[0]?.name}
								</DialogDescription>
								<DialogFooter>
									<Button variant="outline" onClick={() => setDialog(null)}>
										Atcelt
									</Button>
									<Button
										disabled={busy}
										variant="destructive"
										onClick={() => void update({ remove: dialog.id })}
									>
										Dzēst
									</Button>
								</DialogFooter>
							</>
						)}
						{error && (
							<p role="alert" className="text-sm text-destructive">
								{error}
							</p>
						)}
					</DialogContent>
				</Dialog>
			)}
		</Card>
	);
}
