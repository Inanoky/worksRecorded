import {
	Download,
	ExternalLink,
	FileText,
	History,
	Layers,
	RotateCcw,
	Upload,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { DefaultConstructionForma2PdfPreview } from "@/flows/default-construction/frontend/DefaultConstructionForma2PdfPreview";
import {
	type DrawingVersion,
	drawingVersions,
	windowRevisions,
} from "./drawing-versions";
import { navigate } from "./navigation";
import { dateLabel } from "./project";
import { projectDay } from "./sales-archive";
import type { LocalData } from "./store";

type Sheet = { id: string; name: string; location?: string; createdAt: string };
const windows = {
	id: "ozolu-ar-05",
	name: "AR-05 · Logu specifikācija.pdf",
	location: "1. un 2. stāvs",
	createdAt: windowRevisions[0].date,
};

function VersionedDrawing({
	sheet,
	original,
	active,
}: {
	sheet: Sheet;
	original?: string;
	active: boolean;
}) {
	const upload = useRef<HTMLInputElement>(null);
	const [saved, setSaved] = useState<DrawingVersion[] | null>(null);
	const [selected, select] = useState<number | null>(null);
	const [saving, setSaving] = useState(false);
	const [error, setError] = useState("");
	const [objectUrl, setObjectUrl] = useState<{ blob: Blob; url: string }>();
	const originals: DrawingVersion[] =
		sheet.id === windows.id
			? windowRevisions
			: original &&
					/^(?:\/demo\/[\w.-]+\.pdf$|data:application\/pdf;base64,|blob:)/i.test(
						original,
					)
				? [{ name: sheet.name, date: sheet.createdAt, url: original }]
				: [];
	const versions = [...originals, ...(saved ?? [])].map((revision, i) => ({
		...revision,
		number: i + 1,
	}));
	const index = selected ?? versions.length - 1;
	const version = versions[index];
	const blob = version && "blob" in version ? version.blob : null;
	const pdf =
		version && "url" in version
			? version.url
			: objectUrl?.blob === blob
				? objectUrl?.url
				: null;
	const current = index === versions.length - 1;

	useEffect(() => {
		let live = true;
		drawingVersions(sheet.id)
			.then((values) => {
				if (live) setSaved(values);
			})
			.catch(() => {
				if (live)
					setError(
						"Neizdevās ielādēt saglabātās versijas. Pieejami tikai sākotnējie rasējumi.",
					);
			});
		return () => {
			live = false;
		};
	}, [sheet.id]);
	useEffect(() => {
		if (!blob) {
			setObjectUrl(undefined);
			return;
		}
		const url = URL.createObjectURL(blob);
		setObjectUrl({ blob, url });
		return () => URL.revokeObjectURL(url);
	}, [blob]);

	async function add(revision: DrawingVersion) {
		if (!saved || saving) return;
		setSaving(true);
		setError("");
		try {
			const next = await drawingVersions(sheet.id, {
				expected: saved.length,
				revision,
			});
			setSaved(next);
			select(null);
		} catch (e) {
			setError(
				e instanceof Error && !(e instanceof DOMException)
					? e.message
					: "Neizdevās saglabāt rasējuma versiju šajā pārlūkā.",
			);
		} finally {
			setSaving(false);
		}
	}
	return (
		<div className="min-w-0">
			<div className="flex flex-wrap items-center justify-between gap-2 border-b px-4 py-3 text-sm">
				<span className="truncate font-medium">{sheet.name}</span>
				<div className="flex flex-wrap items-center gap-2">
					{pdf && version && (
						<>
							{pdf.startsWith("/demo/") && (
								<Button variant="ghost" size="icon" asChild>
									<a
										href={pdf}
										target="_blank"
										rel="noopener noreferrer"
										aria-label="Atvērt rasējumu jaunā cilnē"
										title="Atvērt rasējumu jaunā cilnē"
									>
										<ExternalLink />
									</a>
								</Button>
							)}
							<Button variant="outline" size="sm" asChild>
								<a href={pdf} download={version.name}>
									<Download /> Lejupielādēt
								</a>
							</Button>
						</>
					)}
					<input
						ref={upload}
						type="file"
						accept=".pdf,application/pdf"
						aria-label="Izvēlēties rasējuma PDF"
						className="hidden"
						onChange={(e) => {
							const file = e.target.files?.[0];
							e.target.value = "";
							if (file)
								void add({
									name: file.name,
									date: projectDay(),
									blob: file.slice(0, file.size, "application/pdf"),
								});
						}}
					/>
					<Button
						size="sm"
						disabled={!saved || saving}
						onClick={() => upload.current?.click()}
					>
						<Upload />
						{saving ? "Saglabā…" : "Jauna versija"}
					</Button>
				</div>
			</div>
			{version && (
				<div className="flex flex-wrap items-center gap-3 border-b bg-muted/30 px-4 py-2 text-sm">
					<label className="flex items-center gap-2">
						<History className="size-4 text-muted-foreground" />
						<select
							aria-label="Rasējuma versija"
							className="h-8 rounded-md border bg-background px-2 text-sm"
							disabled={saving}
							value={index}
							onChange={(e) => select(Number(e.target.value))}
						>
							{versions
								.map((v) => (
									<option key={v.number} value={v.number - 1}>
										V{v.number} · {dateLabel(v.date)}
										{v.number === versions.length ? " · Aktuālā" : ""}
									</option>
								))
								.reverse()}
						</select>
					</label>
					<span className="min-w-36 flex-1 text-xs text-muted-foreground break-words">
						{version.description ?? version.name}
					</span>
					{!current && (
						<Button
							variant="outline"
							size="sm"
							disabled={!saved || saving}
							onClick={() =>
								void add({
									...("url" in version
										? { url: version.url }
										: { blob: version.blob }),
									name: version.name,
									date: projectDay(),
									description: `Atjaunota V${index + 1} · ${version.name}`,
								})
							}
						>
							<RotateCcw /> Atjaunot kā jaunu versiju
						</Button>
					)}
				</div>
			)}
			{error && (
				<p className="p-3 text-sm text-destructive" role="alert">
					{error}
				</p>
			)}
			{version ? (
				<div className="relative min-h-96 h-[calc(100dvh-18rem)] bg-muted/40">
					{active && pdf && (
						<DefaultConstructionForma2PdfPreview
							key={index}
							url={pdf}
							title={version.name}
							documentLabel={`Rasējuma priekšskatījums · ${sheet.name} · V${index + 1}`}
							isLatvian
						/>
					)}
				</div>
			) : (
				<p className="p-10 text-center text-sm text-muted-foreground">
					Rasējuma fails nav pieejams.
				</p>
			)}
		</div>
	);
}

export function OzoluDrawings({
	data,
	active,
}: {
	data: LocalData;
	active: boolean;
}) {
	const [selected, select] = useState("");
	const [query, search] = useState("");
	const drawings: Sheet[] = [windows, ...data.snapshot.index.drawings];
	const matches = drawings.filter((d) =>
		[d.name, d.location]
			.join(" ")
			.toLocaleLowerCase("lv")
			.includes(query.trim().toLocaleLowerCase("lv")),
	);
	const current = matches.find((d) => d.id === selected) ?? matches[0];
	const url: string | undefined =
		current && data.documents.find((d) => d.id === current.id)?.url;
	return (
		<div className="space-y-5">
			<header className="flex items-center justify-between gap-3 flex-wrap">
				<h1 className="text-2xl font-semibold tracking-tight">Projekts</h1>
				<Button variant="outline" onClick={() => navigate("visual")}>
					<Layers /> Plānošana
				</Button>
			</header>
			<div className="grid overflow-hidden rounded-xl border bg-card lg:grid-cols-[20rem_1fr]">
				<aside className="min-w-0 border-b lg:border-b-0 lg:border-r">
					<div className="space-y-3 p-4">
						<h2 className="font-semibold">Rasējumi · {matches.length}</h2>
						<Input
							type="search"
							aria-label="Meklēt rasējumus"
							placeholder="Nosaukums vai stāvs"
							value={query}
							onChange={(event) => search(event.target.value)}
						/>
					</div>
					<div className="max-h-52 overflow-y-auto lg:max-h-[60dvh]">
						{matches.map((sheet) => (
							<button
								type="button"
								className="flex gap-3 w-full items-start border-t p-4 text-left text-sm hover:bg-muted aria-current:bg-emerald-50 aria-current:text-emerald-900 dark:aria-current:bg-emerald-950 dark:aria-current:text-emerald-100"
								key={sheet.id}
								aria-current={current === sheet ? "true" : undefined}
								onClick={() => select(sheet.id)}
							>
								<FileText className="mt-0.5 size-4 shrink-0" />
								<span className="break-words">
									{sheet.name}
									<span className="block mt-1 text-xs text-muted-foreground">
										{sheet.location}
									</span>
								</span>
							</button>
						))}
					</div>
				</aside>
				{current ? (
					<VersionedDrawing
						key={current.id}
						sheet={current}
						original={url}
						active={active}
					/>
				) : (
					<p className="p-10 text-center text-sm text-muted-foreground">
						Rasējumi nav atrasti.
					</p>
				)}
			</div>
		</div>
	);
}
