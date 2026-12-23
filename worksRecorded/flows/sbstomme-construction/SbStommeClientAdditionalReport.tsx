"use client";

import {
	Check,
	Download,
	FileSpreadsheet,
	FileText,
	Languages,
	Loader2,
	X,
} from "lucide-react";
import Image from "next/image";
import { useCallback, useEffect, useId, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils/utils";
import {
	type ClientAdditionalEntry,
	type ClientAdditionalPeriod,
	type ClientAdditionalPeriodChoice,
	type ClientAdditionalSource,
	type ClientAdditionalWork,
	clientAdditionalPeriod,
	clientAdditionalPeriodChoiceSchema,
	clientAdditionalPhotoLimit,
	clientAdditionalWorksSchema,
	totalClientAdditionalQuantity,
} from "./client-additional-report";
import type { ClientReportLanguage } from "./client-weekly-report";
import { SbStommeReportPhotos } from "./SbStommeReportPhotos";

type Format = "pdf" | "xlsx";
type Action = "load" | "translate" | Format;
type PreparedFile = { url: string; filename: string; format: Format };
const quantityFormat = new Intl.NumberFormat("lv-LV", {
	maximumFractionDigits: 6,
});
const selectClass =
	"h-9 rounded-md border border-input bg-background px-2 text-sm disabled:opacity-50";

async function responseError(response: Response) {
	const result = await response.json().catch(() => null);
	return new Error(
		typeof result?.error === "string"
			? result.error
			: "Neizdevās sagatavot papildu darbu atskaiti.",
	);
}

function entryIds(works: ClientAdditionalWork[]) {
	return new Set(
		works.flatMap((work) => work.entries.map((entry) => entry.id)),
	);
}

function samePeriod(
	a: ClientAdditionalPeriod | undefined,
	b: ClientAdditionalPeriod | null,
) {
	return Boolean(a && b && a.from === b.from && a.through === b.through);
}

export function SbStommeClientAdditionalReport({
	siteId,
	projectName,
	initialWeek,
	initialMonth,
}: {
	siteId: string;
	projectName: string;
	initialWeek: string;
	initialMonth: string;
}) {
	const base = `/api/sites/${encodeURIComponent(siteId)}/sbstomme/reports/client-additional`;
	const fieldId = useId();
	const inFlight = useRef<AbortController | null>(null);
	const [choice, setChoice] = useState<ClientAdditionalPeriodChoice>({
		type: "week",
		date: initialWeek,
	});
	const [data, setData] = useState<ClientAdditionalSource | null>(null);
	const [works, setWorks] = useState<ClientAdditionalWork[]>([]);
	const [photoKeys, setPhotoKeys] = useState<string[]>([]);
	const [language, setLanguage] = useState<ClientReportLanguage>("en");
	const [translatedLanguage, setTranslatedLanguage] =
		useState<ClientReportLanguage | null>(null);
	const [dirty, setDirty] = useState(false);
	const [action, setAction] = useState<Action | null>("load");
	const [error, setError] = useState("");
	const [notice, setNotice] = useState("");
	const [file, setFile] = useState<PreparedFile | null>(null);
	const busy = action !== null;

	const parsedChoice = clientAdditionalPeriodChoiceSchema.safeParse(choice);
	const period =
		parsedChoice.success &&
		(choice.type !== "range" || choice.from <= choice.through)
			? clientAdditionalPeriod(parsedChoice.data)
			: null;
	const periodLoaded = samePeriod(data?.period, period);
	const valid = clientAdditionalWorksSchema.safeParse(works).success;
	const currentEntries = entryIds(works);
	const visiblePhotos = (data?.photos ?? [])
		.map((photo, index) => ({ photo, index }))
		.filter(({ photo }) => photo.entryIds.some((id) => currentEntries.has(id)));
	const availableKeys = new Set(visiblePhotos.map(({ photo }) => photo.key));
	const selectedKeys = photoKeys.filter((key) => availableKeys.has(key));

	const run = useCallback(
		async (
			nextAction: Action,
			work: (signal: AbortSignal) => Promise<void>,
		) => {
			inFlight.current?.abort();
			const controller = new AbortController();
			inFlight.current = controller;
			setAction(nextAction);
			setError("");
			setNotice("");
			try {
				await work(controller.signal);
			} catch (failure) {
				if (!controller.signal.aborted)
					setError(
						failure instanceof Error
							? failure.message
							: "Neizdevās sagatavot papildu darbu atskaiti.",
					);
			} finally {
				if (inFlight.current === controller) {
					inFlight.current = null;
					if (!controller.signal.aborted) setAction(null);
				}
			}
		},
		[],
	);

	const load = useCallback(
		(range: ClientAdditionalPeriod) =>
			run("load", async (signal) => {
				const query = new URLSearchParams({
					from: range.from,
					through: range.through,
				});
				const response = await fetch(`${base}?${query}`, {
					cache: "no-store",
					signal,
				});
				if (!response.ok) throw await responseError(response);
				const loaded: ClientAdditionalSource = await response.json();
				if (signal.aborted) return;
				setData(loaded);
				setWorks(loaded.works);
				setPhotoKeys(
					loaded.photos
						.slice(0, clientAdditionalPhotoLimit)
						.map((photo) => photo.key),
				);
				setTranslatedLanguage(null);
				setDirty(false);
				setFile(null);
			}),
		[base, run],
	);

	useEffect(() => {
		void load(clientAdditionalPeriod({ type: "week", date: initialWeek }));
		return () => inFlight.current?.abort();
	}, [initialWeek, load]);

	useEffect(
		() => () => {
			if (file) URL.revokeObjectURL(file.url);
		},
		[file],
	);

	function openPeriod() {
		if (!period || busy) return;
		if (
			dirty &&
			!window.confirm(
				"Vai ielādēt projekta datus no jauna? Pašreizējie atskaites labojumi tiks aizstāti.",
			)
		)
			return;
		void load(period);
	}

	function changePeriod(choice: ClientAdditionalPeriodChoice) {
		setChoice(choice);
		setFile(null);
		setNotice("");
	}

	function markEdited() {
		setDirty(true);
		setFile(null);
		setNotice("");
	}

	function editWork(id: string, field: "name" | "unit", value: string) {
		setWorks((current) =>
			current.map((work) =>
				work.id === id ? { ...work, [field]: value } : work,
			),
		);
		markEdited();
	}

	function editEntry(
		workId: string,
		id: string,
		values: Partial<ClientAdditionalEntry>,
	) {
		setWorks((current) =>
			current.map((work) =>
				work.id === workId
					? {
							...work,
							entries: work.entries.map((entry) =>
								entry.id === id ? { ...entry, ...values } : entry,
							),
						}
					: work,
			),
		);
		markEdited();
	}

	function remove(workId: string, id?: string) {
		const remaining = works.flatMap((work) => {
			if (work.id !== workId) return [work];
			const entries = id ? work.entries.filter((entry) => entry.id !== id) : [];
			return entries.length ? [{ ...work, entries }] : [];
		});
		const retained = entryIds(remaining);
		const available = new Set(
			(data?.photos ?? [])
				.filter((photo) => photo.entryIds.some((entry) => retained.has(entry)))
				.map((photo) => photo.key),
		);
		setWorks(remaining);
		setPhotoKeys((keys) => keys.filter((key) => available.has(key)));
		markEdited();
	}

	function togglePhoto(key: string) {
		if (selectedKeys.includes(key))
			setPhotoKeys(selectedKeys.filter((value) => value !== key));
		else if (selectedKeys.length < clientAdditionalPhotoLimit)
			setPhotoKeys([...selectedKeys, key]);
		markEdited();
	}

	async function translate(signal: AbortSignal) {
		const response = await fetch(`${base}/translate`, {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({ period: data?.period, language, works }),
			signal,
		});
		if (!response.ok) throw await responseError(response);
		const translated: { works: ClientAdditionalWork[] } = await response.json();
		if (!signal.aborted) {
			setWorks(translated.works);
			setTranslatedLanguage(language);
			markEdited();
		}
		return translated.works;
	}

	function translateDraft() {
		if (!data || !valid || !periodLoaded || busy) return;
		void run("translate", async (signal) => {
			await translate(signal);
			if (!signal.aborted)
				setNotice("Tulkojums sagatavots. To var labot pirms eksporta.");
		});
	}

	function prepareFile(format: Format) {
		if (!data || !valid || !periodLoaded || busy) return;
		setFile(null);
		void run(format, async (signal) => {
			const content =
				translatedLanguage === language ? works : await translate(signal);
			if (signal.aborted) return;
			const response = await fetch(`${base}/export`, {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({
					period: data.period,
					language,
					works: content,
					photoKeys: selectedKeys,
					format,
				}),
				signal,
			});
			if (!response.ok) throw await responseError(response);
			const blob = await response.blob();
			if (signal.aborted) return;
			const filename =
				response.headers
					.get("content-disposition")
					?.match(/filename="([^"]+)"/)?.[1] ??
				`additional-works-${data.period.from}-${data.period.through}-${language}.${format}`;
			setFile({ url: URL.createObjectURL(blob), filename, format });
			setNotice("Atskaite sagatavota.");
		});
	}

	const exportDisabled = busy || !valid || !periodLoaded;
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
						Papildu darbi klientam
					</h1>
					<p className="mt-1 text-sm text-muted-foreground">
						Forma 2 pozīcijas un apstiprinātā izpilde izvēlētajā periodā.
					</p>
				</div>
				<div className="flex flex-wrap gap-2">
					<Button
						type="button"
						variant="outline"
						onClick={() => prepareFile("xlsx")}
						disabled={exportDisabled}
					>
						{action === "xlsx" ? (
							<Loader2 className="animate-spin" />
						) : (
							<FileSpreadsheet />
						)}
						Sagatavot Excel
					</Button>
					<Button
						type="button"
						onClick={() => prepareFile("pdf")}
						disabled={exportDisabled}
					>
						{action === "pdf" ? (
							<Loader2 className="animate-spin" />
						) : (
							<FileText />
						)}
						Sagatavot PDF
					</Button>
				</div>
			</header>

			<div className="mt-5 flex flex-wrap items-end gap-3">
				<label
					className="grid gap-1.5 text-sm font-medium"
					htmlFor={`${fieldId}-period`}
				>
					Periods
					<select
						id={`${fieldId}-period`}
						className={selectClass}
						value={choice.type}
						disabled={busy}
						onChange={(event) => {
							const type = event.target.value;
							if (type === "week")
								changePeriod({ type, date: data?.period.from ?? initialWeek });
							else if (type === "month")
								changePeriod({
									type,
									month: data?.period.from.slice(0, 7) ?? initialMonth,
								});
							else
								changePeriod({
									type: "range",
									from: data?.period.from ?? initialWeek,
									through: data?.period.through ?? initialWeek,
								});
						}}
					>
						<option value="week">Nedēļa</option>
						<option value="month">Mēnesis</option>
						<option value="range">Datumu intervāls</option>
					</select>
				</label>
				{choice.type === "week" && (
					<label
						htmlFor={`${fieldId}-week`}
						className="grid gap-1.5 text-sm font-medium"
					>
						Nedēļas datums
						<Input
							id={`${fieldId}-week`}
							type="date"
							disabled={busy}
							value={choice.date}
							onChange={(event) =>
								changePeriod({ ...choice, date: event.target.value })
							}
						/>
					</label>
				)}
				{choice.type === "month" && (
					<label
						htmlFor={`${fieldId}-month`}
						className="grid gap-1.5 text-sm font-medium"
					>
						Mēnesis
						<Input
							id={`${fieldId}-month`}
							type="month"
							disabled={busy}
							value={choice.month}
							onChange={(event) =>
								changePeriod({ ...choice, month: event.target.value })
							}
						/>
					</label>
				)}
				{choice.type === "range" && (
					<>
						<label
							htmlFor={`${fieldId}-from`}
							className="grid gap-1.5 text-sm font-medium"
						>
							No
							<Input
								id={`${fieldId}-from`}
								type="date"
								disabled={busy}
								value={choice.from}
								onChange={(event) =>
									changePeriod({ ...choice, from: event.target.value })
								}
							/>
						</label>
						<label
							htmlFor={`${fieldId}-through`}
							className="grid gap-1.5 text-sm font-medium"
						>
							Līdz
							<Input
								id={`${fieldId}-through`}
								type="date"
								disabled={busy}
								value={choice.through}
								onChange={(event) =>
									changePeriod({ ...choice, through: event.target.value })
								}
							/>
						</label>
					</>
				)}
				<Button
					type="button"
					variant="outline"
					onClick={openPeriod}
					disabled={busy || !period}
				>
					{action === "load" && <Loader2 className="animate-spin" />}
					Atvērt periodu
				</Button>
				{data && (
					<span className="pb-2 text-sm text-muted-foreground">
						{data.period.from} – {data.period.through}
					</span>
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
			{file && (
				<section className="mt-5 space-y-3 rounded-lg border bg-card p-4 sm:p-5">
					<div className="flex flex-wrap items-center justify-between gap-3">
						<h2 className="font-semibold">
							{file.format === "pdf" ? "PDF priekšskatījums" : "Excel atskaite"}
						</h2>
						<div className="flex items-center gap-2">
							<Button asChild>
								<a href={file.url} download={file.filename}>
									<Download aria-hidden="true" /> Lejupielādēt{" "}
									{file.format === "pdf" ? "PDF" : "Excel"}
								</a>
							</Button>
							<Button
								type="button"
								size="icon"
								variant="ghost"
								aria-label="Aizvērt sagatavoto atskaiti"
								onClick={() => {
									setFile(null);
									setNotice("");
								}}
							>
								<X aria-hidden="true" />
							</Button>
						</div>
					</div>
					{file.format === "pdf" && (
						<iframe
							title="Papildu darbu PDF priekšskatījums"
							src={file.url}
							className="h-[42rem] w-full rounded-md border"
						/>
					)}
				</section>
			)}
			{action === "load" && (
				<output className="flex items-center gap-2 py-10 text-sm text-muted-foreground">
					<Loader2 className="size-5 animate-spin" aria-hidden="true" /> Ielādē
					papildu darbus…
				</output>
			)}
			{data && action !== "load" && (
				<>
					<div className="mt-5 flex flex-wrap items-end justify-between gap-3 rounded-lg border bg-card p-4">
						<div className="flex flex-wrap items-end gap-3">
							<label
								className="grid gap-1.5 text-sm font-medium"
								htmlFor={`${fieldId}-language`}
							>
								Eksporta valoda
								<select
									id={`${fieldId}-language`}
									className={selectClass}
									value={language}
									disabled={busy}
									onChange={(event) => {
										setLanguage(event.target.value === "sv" ? "sv" : "en");
										setFile(null);
										setNotice("");
									}}
								>
									<option value="en">Angļu</option>
									<option value="sv">Zviedru</option>
								</select>
							</label>
							<Button
								type="button"
								variant="outline"
								disabled={exportDisabled}
								onClick={translateDraft}
							>
								{action === "translate" ? (
									<Loader2 className="animate-spin" />
								) : (
									<Languages />
								)}
								{language === "sv" ? "Tulkot zviedriski" : "Tulkot angliski"}
							</Button>
						</div>
						<p className="text-xs text-muted-foreground">
							Labojumi tiek izmantoti šajā klienta atskaitē.
						</p>
						{works.length > 0 && translatedLanguage !== language && (
							<p className="w-full text-xs text-muted-foreground">
								Pirms eksporta teksts tiks sagatavots izvēlētajā valodā.
							</p>
						)}
						{data.pendingCount > 0 && (
							<p className="w-full text-sm text-muted-foreground">
								Gaida apstiprinājumu {data.pendingCount} papildu darbu ieraksti.
							</p>
						)}
						{works.length > 0 && !valid && (
							<p className="w-full text-sm text-destructive">
								Pārbaudiet darba nosaukumu, mērvienības, apjomus un aprakstu.
								Klienta tekstā nedrīkst iekļaut iekšējo darba laiku vai finanšu
								datus.
							</p>
						)}
					</div>
					<div className="mt-5 grid items-start gap-5 lg:grid-cols-[minmax(0,1.65fr)_minmax(0,1fr)]">
						<div className="min-w-0 space-y-4">
							{works.length === 0 && (
								<div className="rounded-lg border bg-card p-5 text-sm text-muted-foreground">
									{data.works.length === 0
										? "Šajā periodā nav apstiprinātu papildu darbu."
										: "Atskaitei nav atlasītu papildu darbu."}
								</div>
							)}
							{works.map((work) => {
								const total = totalClientAdditionalQuantity(work);
								const missing = work.entries.filter(
									(entry) => entry.quantity === null,
								).length;
								return (
									<section
										key={work.id}
										className="min-w-0 overflow-hidden rounded-lg border bg-card"
									>
										<div className="space-y-3 border-b bg-muted/25 p-4">
											<div className="flex flex-wrap items-center justify-between gap-2">
												<h2 className="font-semibold">
													{work.code || "Papildu darbs"}
												</h2>
												<div className="flex items-center gap-2">
													<span className="text-sm font-medium tabular-nums">
														Kopā{" "}
														{total === null
															? "–"
															: `${quantityFormat.format(total)} ${work.unit}`}
													</span>
													<Button
														type="button"
														size="icon"
														variant="ghost"
														aria-label={`Noņemt pozīciju ${work.code}`}
														disabled={busy}
														onClick={() => remove(work.id)}
													>
														<X aria-hidden="true" />
													</Button>
												</div>
											</div>
											<div className="grid grid-cols-[minmax(0,1fr)_6rem] gap-3">
												<label
													htmlFor={`${fieldId}-${work.id}-name`}
													className="grid gap-1 text-xs font-medium"
												>
													Darba nosaukums
													<Input
														id={`${fieldId}-${work.id}-name`}
														aria-label={`Darba nosaukums ${work.code}`}
														disabled={busy}
														maxLength={600}
														value={work.name}
														onChange={(event) =>
															editWork(work.id, "name", event.target.value)
														}
													/>
												</label>
												<label
													htmlFor={`${fieldId}-${work.id}-unit`}
													className="grid gap-1 text-xs font-medium"
												>
													Mērvienība
													<Input
														id={`${fieldId}-${work.id}-unit`}
														aria-label={`Mērvienība ${work.code}`}
														disabled={busy}
														maxLength={40}
														value={work.unit}
														onChange={(event) =>
															editWork(work.id, "unit", event.target.value)
														}
													/>
												</label>
											</div>
											{missing > 0 && (
												<p className="text-xs text-muted-foreground">
													Ieraksti, kuru apjoms jāpārbauda ({missing})
												</p>
											)}
										</div>
										<div className="divide-y">
											{work.entries.map((entry, index) => {
												const label = `${work.code} ${entry.date} ${index + 1}`;
												const rowId = `${fieldId}-${entry.id}`;
												return (
													<div
														key={entry.id}
														className="grid items-start grid-cols-[minmax(0,1fr)_6rem_auto] gap-2 p-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_6rem_auto] sm:p-4"
													>
														<div className="col-span-2 text-sm font-medium sm:col-span-1 sm:pt-5">
															{entry.date}
														</div>
														<Button
															className="col-start-3 row-start-1 sm:col-start-4"
															type="button"
															variant="ghost"
															size="icon"
															aria-label={`Noņemt ierakstu ${label}`}
															disabled={busy}
															onClick={() => remove(work.id, entry.id)}
														>
															<X aria-hidden="true" />
														</Button>
														<label
															htmlFor={`${rowId}-location`}
															className="grid gap-1 text-xs font-medium sm:col-start-2 sm:row-start-1"
														>
															Vieta
															<Input
																id={`${rowId}-location`}
																aria-label={`Vieta ${label}`}
																disabled={busy}
																value={entry.location}
																maxLength={600}
																onChange={(event) =>
																	editEntry(work.id, entry.id, {
																		location: event.target.value,
																	})
																}
															/>
														</label>
														<label
															htmlFor={`${rowId}-quantity`}
															className="grid gap-1 text-xs font-medium sm:col-start-3 sm:row-start-1"
														>
															Apjoms
															<Input
																id={`${rowId}-quantity`}
																aria-label={`Apjoms ${label}`}
																type="number"
																min={0}
																step="any"
																disabled={busy || !work.unit}
																value={entry.quantity ?? ""}
																onChange={(event) =>
																	editEntry(work.id, entry.id, {
																		quantity:
																			event.target.value === ""
																				? null
																				: event.target.valueAsNumber,
																	})
																}
															/>
														</label>
														<label
															htmlFor={`${rowId}-description`}
															className="col-span-full grid gap-1 text-xs font-medium"
														>
															Apraksts
															<Textarea
																id={`${rowId}-description`}
																aria-label={`Apraksts ${label}`}
																disabled={busy}
																value={entry.description}
																maxLength={6000}
																onChange={(event) =>
																	editEntry(work.id, entry.id, {
																		description: event.target.value,
																	})
																}
																className="min-h-12"
															/>
														</label>
													</div>
												);
											})}
										</div>
									</section>
								);
							})}
						</div>
						<fieldset
							aria-labelledby={`${fieldId}-photos`}
							className="min-w-0 rounded-lg border bg-card p-4 sm:p-5"
						>
							<div className="mb-3 flex flex-wrap items-center justify-between gap-2">
								<h2 id={`${fieldId}-photos`} className="font-semibold">
									Situācijas bildes
								</h2>
								<span className="text-sm text-muted-foreground tabular-nums">
									{selectedKeys.length} / {clientAdditionalPhotoLimit}
								</span>
							</div>
							{visiblePhotos.length > 0 ? (
								<>
									<div className="mb-3 flex flex-wrap items-center justify-between gap-2">
										<p className="text-xs text-muted-foreground">
											Pieejami {visiblePhotos.length} foto
										</p>
										<SbStommeReportPhotos
											compact
											photos={visiblePhotos.map(({ photo }) => photo.url)}
											title="Papildu darbu foto"
										/>
									</div>
									<div className="grid max-h-[34rem] grid-cols-2 gap-3 overflow-y-auto p-0.5">
										{visiblePhotos.map(({ photo, index }) => {
											const selected = selectedKeys.includes(photo.key);
											return (
												<button
													key={photo.key}
													type="button"
													aria-pressed={selected}
													aria-label={`Foto ${index + 1}: ${photo.label}`}
													disabled={
														busy ||
														(!selected &&
															selectedKeys.length >= clientAdditionalPhotoLimit)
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
														<div className="text-muted-foreground">
															{photo.date}
														</div>
													</div>
												</button>
											);
										})}
									</div>
								</>
							) : (
								<p className="text-sm text-muted-foreground">
									Atlasītajiem darbiem nav pievienotu foto.
								</p>
							)}
						</fieldset>
					</div>
				</>
			)}
		</main>
	);
}
