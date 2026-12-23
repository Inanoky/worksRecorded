"use client";

import {
	Check,
	Download,
	FileText,
	Languages,
	Loader2,
	RefreshCw,
	Save,
} from "lucide-react";
import Image from "next/image";
import { useCallback, useEffect, useId, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils/utils";
import {
	type ClientReportLanguage,
	type ClientReportSection,
	type ClientWeeklyContent,
	type ClientWeeklyDraft,
	type ClientWeeklyEditorData,
	type ClientWeeklyTranslation,
	clientIsoWeek,
	clientReportSections,
	clientWeeklyContentSchema,
	clientWeeklyPhotoTag,
	clientWeeklyReportFilename,
} from "./client-weekly-report";

const sectionLabels: Record<ClientReportSection, string> = {
	deviations: "Neatbilstības",
	additionalWorks: "Papildu darbi",
	delays: "Kavējumi",
	defects: "Brāķēti elementi",
	nonconformities: "Neatbilstības projektam",
};
const dayFormat = new Intl.DateTimeFormat("lv-LV", {
	weekday: "long",
	day: "numeric",
	month: "numeric",
	timeZone: "UTC",
});

function dayLabel(day: string) {
	return dayFormat.format(new Date(`${day}T00:00:00.000Z`));
}

function hasContent(content: ClientWeeklyContent) {
	return (
		content.days.some((value) => value.trim()) ||
		clientReportSections.some((section) => content[section].trim())
	);
}

async function responseError(response: Response) {
	const result = await response.json().catch(() => null);
	return new Error(
		typeof result?.error === "string"
			? result.error
			: "Neizdevās sagatavot klienta atskaiti.",
	);
}

async function requestJson<T>(
	url: string,
	method?: "POST" | "PUT",
	body?: unknown,
): Promise<T> {
	const response = await fetch(
		url,
		method
			? {
					method,
					headers: { "Content-Type": "application/json" },
					body: JSON.stringify(body),
				}
			: { cache: "no-store" },
	);
	if (!response.ok) throw await responseError(response);
	return response.json();
}

function availableDraft(data: ClientWeeklyEditorData): ClientWeeklyDraft {
	return {
		...data.draft,
		photoKeys: data.draft.photoKeys.filter((key) =>
			data.photos.some((photo) => photo.key === key),
		),
	};
}

type Preview = { url: string; filename: string };
type Action = "load" | "refresh" | "translate" | "save" | "pdf";

export function SbStommeClientWeeklyReport({
	siteId,
	projectName,
	initialWeek,
}: {
	siteId: string;
	projectName: string;
	initialWeek: string;
}) {
	const base = `/api/sites/${encodeURIComponent(siteId)}/sbstomme/reports/client-weekly`;
	const fieldId = useId();
	const loadSequence = useRef(0);
	const [weekInput, setWeekInput] = useState(initialWeek);
	const [data, setData] = useState<ClientWeeklyEditorData | null>(null);
	const [draft, setDraft] = useState<ClientWeeklyDraft | null>(null);
	const [language, setLanguage] = useState<ClientReportLanguage>("en");
	const [needsEnglish, setNeedsEnglish] = useState(false);
	const [action, setAction] = useState<Action | null>("load");
	const [error, setError] = useState("");
	const [notice, setNotice] = useState("");
	const [preview, setPreview] = useState<Preview | null>(null);
	const busy = action !== null;
	const isoWeek = data ? clientIsoWeek(data.week) : null;
	const content = language === "en" ? draft?.english : draft?.swedish?.content;
	const changed = Boolean(
		draft && data && JSON.stringify(draft) !== JSON.stringify(data.draft),
	);
	const valid =
		draft &&
		clientWeeklyContentSchema.safeParse(draft.english).success &&
		(!draft.swedish ||
			clientWeeklyContentSchema.safeParse(draft.swedish.content).success);

	const loadWeek = useCallback(
		async (week: string) => {
			const sequence = ++loadSequence.current;
			setAction("load");
			setError("");
			setNotice("");
			setPreview(null);
			try {
				const loaded = await requestJson<ClientWeeklyEditorData>(
					`${base}?week=${encodeURIComponent(week)}`,
				);
				if (sequence !== loadSequence.current) return;
				const restored = availableDraft(loaded);
				setData(loaded);
				setDraft(restored);
				setWeekInput(loaded.week.start);
				setNeedsEnglish(
					restored.revision === 0 && hasContent(restored.english),
				);
				if (restored.photoKeys.length !== loaded.draft.photoKeys.length) {
					setNotice("Daži iepriekš izvēlētie foto vairs nav pieejami.");
				}
			} catch (failure) {
				if (sequence !== loadSequence.current) return;
				setError(
					failure instanceof Error
						? failure.message
						: "Neizdevās ielādēt atskaiti.",
				);
			} finally {
				if (sequence === loadSequence.current) setAction(null);
			}
		},
		[base],
	);

	useEffect(() => {
		void loadWeek(initialWeek);
		return () => {
			loadSequence.current++;
		};
	}, [initialWeek, loadWeek]);

	useEffect(
		() => () => {
			if (preview) URL.revokeObjectURL(preview.url);
		},
		[preview],
	);

	async function run(nextAction: Action, work: () => Promise<void>) {
		if (busy) return;
		setAction(nextAction);
		setError("");
		setNotice("");
		try {
			await work();
		} catch (failure) {
			setError(
				failure instanceof Error
					? failure.message
					: "Neizdevās sagatavot klienta atskaiti.",
			);
		} finally {
			setAction(null);
		}
	}

	function openWeek() {
		if (changed && !window.confirm("Vai atvērt nedēļu, nesaglabājot izmaiņas?"))
			return;
		void loadWeek(weekInput);
	}

	function refreshFromDiary() {
		if (!data || !draft) return;
		if (
			changed &&
			!window.confirm(
				"Vai aizstāt pašreizējo tekstu ar jaunākajiem projekta datiem?",
			)
		)
			return;
		void run("refresh", async () => {
			const loaded = await requestJson<ClientWeeklyEditorData>(
				`${base}?week=${data.week.start}`,
			);
			if (loaded.draft.revision !== draft.revision) {
				throw new Error(
					"Melnraksts ir mainīts. Atveriet nedēļu no jauna pirms datu atjaunošanas.",
				);
			}
			setData(loaded);
			setDraft({
				...draft,
				english: loaded.generated,
				swedish: null,
				photoKeys: draft.photoKeys.filter((key) =>
					loaded.photos.some((photo) => photo.key === key),
				),
			});
			setNeedsEnglish(hasContent(loaded.generated));
			setLanguage("en");
			setPreview(null);
			setNotice("Ielādēti jaunākie apstiprinātie projekta dati.");
		});
	}

	function edit(field: ClientReportSection | number, value: string) {
		if (!draft || !content) return;
		const updated =
			typeof field === "number"
				? {
						...content,
						days: content.days.map((day, index) =>
							index === field ? value : day,
						),
					}
				: { ...content, [field]: value };
		if (language === "en")
			setDraft({ ...draft, english: updated, swedish: null });
		else if (draft.swedish)
			setDraft({ ...draft, swedish: { ...draft.swedish, content: updated } });
		setPreview(null);
		setNotice(
			language === "en" && draft.swedish
				? "Angļu avots mainīts. Atjaunojiet zviedru tulkojumu."
				: "",
		);
	}

	async function requestTranslation(
		source: ClientWeeklyDraft,
		target: ClientReportLanguage,
	) {
		return requestJson<ClientWeeklyTranslation>(`${base}/translate`, "POST", {
			week: data?.week.start,
			language: target,
			content: source.english,
		});
	}

	async function prepareEnglish(source: ClientWeeklyDraft) {
		if (!needsEnglish) return source;
		const translated = await requestTranslation(source, "en");
		const prepared = { ...source, english: translated.content, swedish: null };
		setDraft(prepared);
		setNeedsEnglish(false);
		return prepared;
	}

	function translate(target: ClientReportLanguage) {
		if (!draft) return;
		void run("translate", async () => {
			const source = target === "sv" ? await prepareEnglish(draft) : draft;
			const translated = await requestTranslation(source, target);
			if (target === "en") {
				setDraft({ ...source, english: translated.content, swedish: null });
				setNeedsEnglish(false);
			} else setDraft({ ...source, swedish: translated });
			setLanguage(target);
			setPreview(null);
			setNotice("Tulkojums sagatavots. To var rediģēt pirms eksporta.");
		});
	}

	function togglePhoto(key: string) {
		if (!draft) return;
		const keys = draft.photoKeys;
		if (!keys.includes(key) && keys.length >= 2) return;
		setDraft({
			...draft,
			photoKeys: keys.includes(key)
				? keys.filter((item) => item !== key)
				: [...keys, key],
		});
		setPreview(null);
		setNotice("");
	}

	function save() {
		if (!data?.canSave || !draft) return;
		void run("save", async () => {
			const source = await prepareEnglish(draft);
			const saved = await requestJson<{ revision: number }>(base, "PUT", {
				week: data.week.start,
				...source,
			});
			const updated = { ...source, revision: saved.revision };
			setDraft(updated);
			setData({ ...data, draft: updated });
			setNotice("Nedēļas melnraksts saglabāts.");
		});
	}

	function preparePdf() {
		if (!data || !draft) return;
		void run("pdf", async () => {
			setPreview(null);
			const source = await prepareEnglish(draft);
			let exportContent = source.english;
			if (language === "sv") {
				const translation =
					source.swedish ?? (await requestTranslation(source, "sv"));
				if (!source.swedish) setDraft({ ...source, swedish: translation });
				exportContent = translation.content;
			}
			const response = await fetch(`${base}/pdf`, {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({
					week: data.week.start,
					language,
					content: exportContent,
					photoKeys: source.photoKeys,
				}),
			});
			if (!response.ok) throw await responseError(response);
			const url = URL.createObjectURL(await response.blob());
			const filename =
				response.headers
					.get("content-disposition")
					?.match(/filename="([^"]+)"/)?.[1] ??
				clientWeeklyReportFilename(data.projectName, data.week, language);
			setPreview({ url, filename });
		});
	}

	const renderField = (field: ClientReportSection | number, label: string) => {
		const id = `${fieldId}-${field}`;
		return (
			<div key={id} className="grid gap-1.5">
				<label htmlFor={id} className="text-sm font-medium">
					{label}
				</label>
				<Textarea
					id={id}
					value={
						(typeof field === "number"
							? content?.days[field]
							: content?.[field]) ?? ""
					}
					maxLength={6000}
					disabled={busy || !content}
					onChange={(event) => edit(field, event.target.value)}
					className="min-h-12"
				/>
			</div>
		);
	};

	return (
		<main
			className="mx-auto w-full max-w-6xl px-4 py-6 sm:px-6 sm:py-8"
			aria-busy={busy}
		>
			<header className="flex flex-wrap items-end justify-between gap-4 border-b pb-5">
				<div>
					<p className="text-sm text-muted-foreground">
						{data?.projectName ?? projectName}
					</p>
					<h1 className="mt-1 text-2xl font-semibold tracking-tight sm:text-3xl">
						Atskaites
					</h1>
					<p className="mt-1 text-sm text-muted-foreground">
						Nedēļas atskaite klientam · viena A4 lapa
					</p>
				</div>
				<div className="flex flex-wrap items-center gap-2">
					{data?.canSave && (
						<Button
							variant="outline"
							type="button"
							disabled={busy || !valid}
							onClick={save}
						>
							{action === "save" ? (
								<Loader2 className="animate-spin" aria-hidden="true" />
							) : (
								<Save aria-hidden="true" />
							)}
							Saglabāt melnrakstu
						</Button>
					)}
					<Button type="button" onClick={preparePdf} disabled={busy || !valid}>
						{action === "pdf" ? (
							<Loader2 className="animate-spin" aria-hidden="true" />
						) : (
							<FileText aria-hidden="true" />
						)}
						Sagatavot PDF
					</Button>
				</div>
			</header>

			<div className="mt-5 flex flex-wrap items-end gap-3">
				<label
					htmlFor={`${fieldId}-week`}
					className="grid gap-1.5 text-sm font-medium"
				>
					Nedēļas datums
					<Input
						id={`${fieldId}-week`}
						type="date"
						disabled={busy}
						value={weekInput}
						onChange={(event) => setWeekInput(event.target.value)}
					/>
				</label>
				<Button
					type="button"
					variant="outline"
					onClick={openWeek}
					disabled={busy || !weekInput}
				>
					Atvērt nedēļu
				</Button>
				{data && isoWeek && (
					<>
						<Button
							type="button"
							variant="outline"
							onClick={refreshFromDiary}
							disabled={busy}
						>
							<RefreshCw
								className={action === "refresh" ? "animate-spin" : undefined}
								aria-hidden="true"
							/>
							Atjaunot no žurnāla
						</Button>
						<span className="pb-2 text-sm text-muted-foreground">
							{isoWeek.year}. gada {isoWeek.number}. nedēļa · {data.week.start}{" "}
							– {data.week.through}
						</span>
					</>
				)}
			</div>

			{error && (
				<p
					role="alert"
					className="mt-4 rounded-md border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive"
				>
					{error}
				</p>
			)}
			{notice && (
				<output className="mt-4 block text-sm text-muted-foreground">
					{notice}
				</output>
			)}
			{action === "load" && (
				<output className="flex items-center gap-2 py-10 text-sm text-muted-foreground">
					<Loader2 className="size-5 animate-spin" aria-hidden="true" /> Ielādē
					nedēļas atskaiti…
				</output>
			)}

			{data && draft && action !== "load" && (
				<div className="mt-5 grid items-start gap-5 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
					<div className="space-y-5">
						<div className="rounded-lg border bg-card p-4 sm:p-5 space-y-4">
							<div className="flex flex-wrap items-center justify-between gap-3">
								<fieldset className="flex gap-4">
									<legend className="mb-2 text-sm font-semibold">
										Eksporta valoda
									</legend>
									{(
										[
											{ value: "en", label: "Angļu" },
											{ value: "sv", label: "Zviedru" },
										] as const
									).map((item) => (
										<label
											className="flex cursor-pointer items-center gap-2 text-sm"
											key={item.value}
										>
											<input
												type="radio"
												name={`${fieldId}-language`}
												className="size-4 accent-primary"
												checked={language === item.value}
												disabled={busy}
												onChange={() => {
													setLanguage(item.value);
													setPreview(null);
												}}
											/>
											{item.label}
										</label>
									))}
								</fieldset>
								<Button
									type="button"
									variant="outline"
									onClick={() => translate(language)}
									disabled={busy || !valid}
								>
									{action === "translate" ? (
										<Loader2 className="animate-spin" aria-hidden="true" />
									) : (
										<Languages aria-hidden="true" />
									)}
									{language === "sv" ? "Tulkot zviedriski" : "Tulkot angliski"}
								</Button>
							</div>
							{needsEnglish && (
								<p className="text-sm text-muted-foreground">
									Žurnāla avots pirms saglabāšanas vai eksporta tiks sagatavots
									angļu valodā.
								</p>
							)}
							<p className="text-xs text-muted-foreground">
								{changed
									? "Nesaglabātas izmaiņas."
									: draft.revision > 0
										? "Saglabāts nedēļas melnraksts."
										: "Jauns nedēļas melnraksts."}{" "}
								Labojumi neietekmē projekta iekšējos ierakstus.
							</p>
							{!valid && (
								<p className="text-sm text-destructive">
									Pārbaudiet tekstu. Klienta saturā nedrīkst būt stundas vai
									finanšu dati.
								</p>
							)}
						</div>

						{content ? (
							<>
								<section className="space-y-4 rounded-lg border bg-card p-4 sm:p-5">
									<h2 className="font-semibold">Paveiktie darbi pa dienām</h2>
									{data.week.days.map((day, index) =>
										renderField(index, dayLabel(day)),
									)}
								</section>
								<section className="space-y-4 rounded-lg border bg-card p-4 sm:p-5">
									<h2 className="font-semibold">Papildu informācija</h2>
									{clientReportSections.map((section) =>
										renderField(section, sectionLabels[section]),
									)}
								</section>
							</>
						) : (
							<div className="rounded-lg border bg-card p-5 text-sm text-muted-foreground">
								Sagatavojiet zviedru tulkojumu no angļu avota, lai rediģētu
								atskaiti šajā valodā.
							</div>
						)}
					</div>

					<aside className="space-y-5">
						<section className="rounded-lg border bg-card p-4 sm:p-5">
							<div className="mb-3 flex items-center justify-between gap-2">
								<h2 className="font-semibold">Situācijas bildes</h2>
								<span className="text-sm tabular-nums text-muted-foreground">
									{draft.photoKeys.length} / 2
								</span>
							</div>
							{data.photos.length ? (
								<div className="grid max-h-[28rem] grid-cols-2 gap-3 overflow-y-auto p-0.5">
									{data.photos.map((photo) => {
										const selected = draft.photoKeys.includes(photo.key);
										return (
											<button
												type="button"
												key={photo.key}
												aria-label={`Izvēlēties foto ${photo.label}`}
												aria-pressed={selected}
												disabled={
													busy || (!selected && draft.photoKeys.length >= 2)
												}
												onClick={() => togglePhoto(photo.key)}
												className={cn(
													"relative overflow-hidden rounded-md border text-left focus-visible:outline-2 focus-visible:outline-primary disabled:opacity-50",
													selected && "ring-2 ring-primary",
												)}
											>
												<div className="relative aspect-[4/3] bg-muted">
													<Image
														src={photo.url}
														alt={photo.label}
														fill
														sizes="160px"
														unoptimized
														className="object-cover"
													/>
													{selected && (
														<span className="absolute right-2 top-2 rounded-full bg-primary p-1 text-primary-foreground">
															<Check className="size-4" aria-hidden="true" />
														</span>
													)}
												</div>
												<div className="space-y-1 p-2 text-xs">
													<div
														className="truncate font-medium"
														title={photo.label}
													>
														{photo.label}
													</div>
													{photo.sources?.map((source) => (
														<div
															key={`${source.kind}:${source.reference}:${source.date}:${source.label}`}
															className="break-words text-muted-foreground"
														>
															{clientWeeklyPhotoTag(source, "lv")}
														</div>
													))}
													<div className="text-muted-foreground">
														{photo.date}
													</div>
												</div>
											</button>
										);
									})}
								</div>
							) : (
								<p className="text-sm text-muted-foreground">
									Šajā nedēļā nav pieejamu foto.
								</p>
							)}
						</section>
						<section className="rounded-lg border bg-card p-4 sm:p-5">
							<div className="mb-3 flex flex-wrap items-center gap-3 justify-between">
								<h2 className="font-semibold">PDF priekšskatījums</h2>
								{preview && (
									<Button asChild size="sm">
										<a href={preview.url} download={preview.filename}>
											<Download aria-hidden="true" /> Lejupielādēt PDF
										</a>
									</Button>
								)}
							</div>
							{preview ? (
								<iframe
									title="PDF priekšskatījums"
									src={preview.url}
									className="h-[34rem] w-full rounded-md border"
								/>
							) : (
								<div className="flex min-h-32 items-center justify-center rounded-md border border-dashed p-5 text-center text-sm text-muted-foreground">
									{action === "pdf"
										? "Gatavo vienas lapas PDF…"
										: "Sagatavojiet PDF, lai pārbaudītu gala atskaiti."}
								</div>
							)}
						</section>
					</aside>
				</div>
			)}
		</main>
	);
}
