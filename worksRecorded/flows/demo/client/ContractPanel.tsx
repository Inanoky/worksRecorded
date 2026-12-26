import {
	Download,
	ExternalLink,
	FileCheck2,
	History,
	PenLine,
	Upload,
} from "lucide-react";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogTitle,
} from "@/components/ui/dialog";
import { DefaultConstructionForma2PdfPreview } from "@/flows/default-construction/frontend/DefaultConstructionForma2PdfPreview";
import { InvoicePreviewViewport } from "@/flows/default-construction/frontend/InvoicePreviewViewport";
import {
	type ContractAsset,
	type ContractFile,
	revisions,
	type VersionChange,
} from "./contract-files";
import { downloadFile } from "./offer";

function DocumentPreview({ file }: { file: ContractAsset }) {
	const [url, setUrl] = useState("");
	const [text, setText] = useState<string>();
	const [failed, setFailed] = useState(false);
	const [loaded, setLoaded] = useState(false);
	const isPdf =
		/\.pdf$/i.test(file.name) || file.blob.type === "application/pdf";
	const image = /\.(jpe?g|png|gif|webp|bmp|avif)$/i.test(file.name);
	const plain = /\.(txt|csv|md)$/i.test(file.name);
	useEffect(() => {
		if (plain) {
			const reader = new FileReader();
			reader.onload = () => setText(String(reader.result));
			reader.onerror = () => setFailed(true);
			reader.readAsText(file.blob.slice(0, 1048576));
			return () => reader.abort();
		}
		if (isPdf || image) {
			const src = URL.createObjectURL(file.blob);
			setUrl(src);
			return () => URL.revokeObjectURL(src);
		}
	}, [file.blob, isPdf, image, plain]);
	if (failed || !(isPdf || image || plain))
		return (
			<div className="grid min-h-56 place-content-center gap-3 p-6 text-center text-sm text-muted-foreground">
				<p>Šī faila priekšskatījums nav pieejams.</p>
				<Button
					variant="outline"
					onClick={() => downloadFile(file.name, file.blob)}
				>
					<Download />
					Lejupielādēt failu
				</Button>
			</div>
		);
	if (plain)
		return (
			<article className="mx-auto my-4 max-w-xl whitespace-pre-wrap break-words rounded border bg-background p-6 text-sm leading-7 shadow-sm">
				{text ?? "Ielādē…"}
				{file.blob.size > 1048576 && (
					<p className="mt-4 text-muted-foreground">Parādīts teksta sākums.</p>
				)}
			</article>
		);
	if (!url) return null;
	if (isPdf)
		return (
			<DefaultConstructionForma2PdfPreview
				url={url}
				title={file.name}
				documentLabel={`Dokumenta priekšskatījums · ${file.name}`}
				isLatvian
			/>
		);
	return (
		<div className="absolute inset-0 flex min-h-0 flex-col">
			<InvoicePreviewViewport isLatvian ready={loaded} fit="contain">
				<img
					src={url}
					alt={file.name}
					draggable={false}
					onLoad={() => setLoaded(true)}
					onError={() => setFailed(true)}
					className="size-full select-none object-contain"
				/>
			</InvoicePreviewViewport>
		</div>
	);
}

export function ContractPanel({
	doc,
	busy,
	error,
	onChange,
	onClose,
}: {
	doc: ContractFile;
	busy: boolean;
	error: string;
	onChange: (change: VersionChange) => Promise<boolean>;
	onClose: () => void;
}) {
	const versions = revisions(doc);
	const latest = versions.length;
	const [chosen, setChosen] = useState<number | null>(null);
	const version = chosen ?? latest;
	const current = versions[version - 1];
	const [signing, setSigning] = useState(false);
	const [signedIndex, setSignedIndex] = useState<number | null>(null);
	const [validation, setValidation] = useState("");
	const viewing =
		signedIndex === null ? current : (current.signed?.[signedIndex] ?? current);
	function select(number: number | null) {
		setChosen(number);
		setSignedIndex(null);
		setSigning(false);
		setValidation("");
	}
	async function update(change: VersionChange) {
		if (await onChange(change)) {
			if ("signed" in change) {
				setSigning(false);
				setValidation("");
			} else select(null);
		}
	}
	return (
		<Dialog
			open
			onOpenChange={(v) => {
				if (!v) onClose();
			}}
		>
			<DialogContent className="top-0 right-0 left-auto flex h-dvh w-full max-w-full translate-x-0 translate-y-0 flex-col gap-0 overflow-y-auto rounded-none p-0 sm:max-w-3xl">
				<div className="space-y-1 border-b p-4 pr-12">
					<DialogTitle className="break-words">{current.name}</DialogTitle>
					<DialogDescription>
						Versija {version} no {latest} ·{" "}
						{new Date(current.date).toLocaleString("lv-LV")}
						{current.restoredFrom
							? ` · Atjaunota no v${current.restoredFrom}`
							: ""}
					</DialogDescription>
				</div>
				<div className="flex flex-wrap items-center gap-2 border-b p-3">
					<History className="size-4 text-muted-foreground" />
					<select
						aria-label="Versiju vēsture"
						className="h-9 max-w-full rounded-md border bg-background px-2 text-sm"
						disabled={busy}
						value={version}
						onChange={(e) => select(Number(e.target.value))}
					>
						{versions
							.map((v, i) => (
								<option value={i + 1} key={`${doc.id}-${v.date}-${v.name}`}>
									v{i + 1} · {new Date(v.date).toLocaleDateString("lv-LV")}{" "}
									{i + 1 === latest ? "(aktuālā)" : ""}{" "}
									{v.signed?.length ? "· ar pielikumu" : ""}
								</option>
							))
							.reverse()}
					</select>
					{version === latest ? (
						<label className="inline-flex h-9 cursor-pointer items-center gap-2 rounded-md border px-3 text-sm font-medium hover:bg-muted focus-within:ring-2">
							<Upload className="size-4" />
							Jauna versija
							<input
								className="sr-only"
								type="file"
								disabled={busy}
								onChange={(e) => {
									const next = e.target.files?.[0];
									e.target.value = "";
									if (next) void update({ id: doc.id, version: latest, next });
								}}
							/>
						</label>
					) : (
						<Button
							disabled={busy}
							variant="outline"
							onClick={() =>
								void update({ id: doc.id, version: latest, restore: version })
							}
						>
							Atjaunot kā v{latest + 1}
						</Button>
					)}
					<Button
						variant="outline"
						aria-label="Lejupielādēt atlasīto failu"
						onClick={() => downloadFile(viewing.name, viewing.blob)}
					>
						<Download />
						Lejupielādēt
					</Button>
					<Button
						aria-expanded={signing}
						onClick={() => {
							setChosen(version);
							setSigning(!signing);
							setSignedIndex(null);
						}}
					>
						<PenLine />
						Parakstīt
					</Button>
				</div>
				{signing && (
					<div className="space-y-3 border-b bg-muted/40 p-4 text-sm">
						<strong>Parakstīšana ar eParakstu · v{version}</strong>
						<p>
							Lejupielādējiet oriģinālu, parakstiet to eParaksta vietnē un
							saglabājiet parakstīto failu. Pievienojiet to šai versijai.
						</p>
						<div className="flex flex-wrap gap-2">
							<Button
								size="sm"
								variant="outline"
								onClick={() => downloadFile(current.name, current.blob)}
							>
								1. Lejupielādēt v{version}
							</Button>
							<Button size="sm" variant="outline" asChild>
								<a
									href="https://risinam.eparaksts.lv/"
									target="_blank"
									rel="noopener noreferrer"
								>
									2. Atvērt eParakstu <ExternalLink />
								</a>
							</Button>
							<label className="inline-flex h-8 cursor-pointer items-center rounded-md bg-primary px-3 text-sm font-medium text-primary-foreground focus-within:ring-2">
								3. Pievienot parakstīto failu
								<input
									type="file"
									className="sr-only"
									accept=".edoc,.asice,.sce,.pdf"
									disabled={busy}
									onChange={(e) => {
										const signed = e.target.files?.[0];
										e.target.value = "";
										if (!signed) return;
										if (
											!signed.size ||
											!/[.](edoc|asice|sce|pdf)$/i.test(signed.name)
										) {
											setValidation(
												"Izvēlieties EDOC, ASiC-E vai PDF dokumentu.",
											);
											return;
										}
										void update({ id: doc.id, version, signed });
									}}
								/>
							</label>
						</div>
						<p className="text-xs text-muted-foreground">
							EDOC, ASiC-E vai PDF. Pievienojot failu, paraksta derīgums netiek
							pārbaudīts.
						</p>
					</div>
				)}
				{(error || validation) && (
					<p className="p-3 text-sm text-destructive" role="alert">
						{validation || error}
					</p>
				)}
				{!!current.signed?.length && (
					<div className="border-b px-4 py-2 text-sm">
						<div className="flex flex-wrap items-center gap-2">
							<Button
								size="sm"
								variant={signedIndex === null ? "secondary" : "ghost"}
								onClick={() => setSignedIndex(null)}
							>
								Oriģināls
							</Button>
							{current.signed.map((attachment, i) => (
								<Button
									className="max-w-full"
									key={`${attachment.date}-${attachment.name}`}
									size="sm"
									variant={signedIndex === i ? "secondary" : "ghost"}
									onClick={() => setSignedIndex(i)}
								>
									<FileCheck2 />
									<span className="truncate">{attachment.name}</span>
								</Button>
							))}
						</div>
						<p className="mt-1 text-xs text-muted-foreground">
							Parakstīšanai pievienotie faili · paraksti nav pārbaudīti
						</p>
					</div>
				)}
				<div className="relative min-h-80 flex-1 overflow-auto bg-muted/50 px-3">
					<DocumentPreview key={`${version}-${signedIndex}`} file={viewing} />
				</div>
			</DialogContent>
		</Dialog>
	);
}
