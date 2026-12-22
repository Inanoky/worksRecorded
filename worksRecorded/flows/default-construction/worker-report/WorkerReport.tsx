"use client";
import {
	ArrowLeft,
	ArrowRight,
	Camera,
	Check,
	ChevronDown,
	ChevronRight,
	ClipboardCheck,
	Copy,
	Download,
	FilePenLine,
	Layers,
	MapPin,
	MessageCircle,
	Move,
	PenTool,
	RotateCcw,
	UserRound,
	UsersRound,
	X,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Drawing, Editor } from "./Drawing";
import {
	caption,
	displayDate,
	lv,
	materialFor,
	measure,
	type Pilot,
	type Point,
	type ReportFields,
	TEST_GROUP,
	today,
	validateFields,
	validateZone,
	type Work,
	zoneFrame,
} from "./report";
import { imageAspect, makeDrawing } from "./report-image";
import "./worker-report.css";

type Screen = "form" | "map" | "review";
type Source = { task: number } | { floor: number; type: Work };
const filledExample = (): ReportFields => ({
	date: today(),
	thickness: "65",
	bags: "96",
	notes: "",
});
const empty = (): ReportFields => ({
	date: today(),
	thickness: "",
	bags: "",
	notes: "",
});
function stepText(text: string) {
	return text
		.split("\n")
		.map((line, i) => (
			<div key={`${i}-${line}`}>
				{line.startsWith("*") && line.endsWith("*") ? (
					<strong>{line.slice(1, -1)}</strong>
				) : (
					line || "\u00a0"
				)}
			</div>
		));
}
function saveSample(payload: unknown, id: string) {
	return new Promise<void>((resolve, reject) => {
		const request = indexedDB.open("limeni-worker-preview-v1", 1);
		request.onupgradeneeded = () => request.result.createObjectStore("samples");
		request.onerror = () => reject(request.error);
		request.onsuccess = () => {
			const db = request.result;
			const tx = db.transaction("samples", "readwrite");
			tx.oncomplete = () => {
				db.close();
				resolve();
			};
			tx.onabort = () => {
				db.close();
				reject(tx.error);
			};
			tx.objectStore("samples").put(payload, id);
		};
	});
}
function photoKey(photo: File) {
	return [photo.name, photo.lastModified, photo.size].join("-");
}
function Photo({ file, remove }: { file: File; remove?: () => void }) {
	const [url, setUrl] = useState("");
	useEffect(() => {
		const next = URL.createObjectURL(file);
		setUrl(next);
		return () => URL.revokeObjectURL(next);
	}, [file]);
	return (
		<div className="wr-photo">
			{url && <img src={url} alt="Darba foto" />}
			{remove && (
				<button type="button" onClick={remove} aria-label="Noņemt foto">
					<X />
				</button>
			)}
		</div>
	);
}
type Delivery = {
	ready: boolean;
	problem: string;
	refresh: () => void;
	send: (
		payload: {
			requestId: string;
			task: number | null;
			floor: number;
			type: Work;
			fields: ReportFields;
			points: Point[] | null;
		},
		photos: File[],
	) => Promise<void>;
};
export function WorkerReport({
	data,
	delivery,
}: {
	data: Pilot;
	delivery?: Delivery;
}) {
	const requestId = useRef<string | null>(null);
	const [screen, setScreen] = useState<Screen>("form");
	const [source, setSource] = useState<Source>({ task: 0 });
	const [fields, setFields] = useState<ReportFields>(
		delivery ? empty : filledExample,
	);
	const [photos, setPhotos] = useState<File[]>([]);
	const [points, setPoints] = useState(data.tasks[0].polygons[0]);
	const [undo, setUndo] = useState<Point[][]>([]);
	const [mode, setMode] = useState<"whole" | "part">("whole");
	const [saved, setSaved] = useState(false);
	const [busy, setBusy] = useState(false);
	const [notice, setNotice] = useState("");
	const [error, setError] = useState("");
	const [mapKey, setMapKey] = useState(0);
	const file = useRef<HTMLInputElement>(null);
	const form = useRef<HTMLDivElement>(null);
	const map = useRef<HTMLDivElement>(null);
	const review = useRef<HTMLDivElement>(null);
	const task = "task" in source ? data.tasks[source.task] : null;
	const floorIndex =
		"floor" in source ? source.floor : data.tasks[source.task].floor;
	const floor = data.floors[floorIndex];
	const type = "type" in source ? source.type : data.tasks[source.task].type;
	const planned = task?.polygons ?? [];
	const whole = Boolean(task && mode === "whole");
	const result = whole
		? {
				zones: planned,
				area: measure(floor, planned),
				error: "",
				clipped: false,
			}
		: validateZone(floor, points, planned);
	const valid = Boolean(result.area && validateFields(fields));
	const text =
		result.area && valid ? caption(data, floor, type, fields, result.area) : "";
	const total = measure(floor, planned);
	const amount = result.area ? `${lv(result.area)} m²` : "—";
	const mismatch = task && total && Math.abs(total - task.quantity) > 0.01;
	function go(next: Screen) {
		setScreen(next);
		setNotice("");
		setError("");
		const ref = { form, map, review }[next];
		if (window.matchMedia?.("(max-width: 999px)").matches) {
			requestAnimationFrame(() => {
				window.scrollTo(0, 0);
				ref.current?.focus({ preventScroll: true });
			});
		} else if (next === "map") {
			map.current?.focus({ preventScroll: true });
		} else if (next === "review") {
			review.current?.focus({ preventScroll: true });
		} else form.current?.focus({ preventScroll: true });
	}
	function dirty() {
		requestId.current = null;
		setSaved(false);
		setError("");
		setNotice("");
	}
	function pick(next: Source) {
		const nextTask = "task" in next ? data.tasks[next.task] : null;
		dirty();
		setSource(next);
		setFields({ ...empty(), date: fields.date });
		setPhotos([]);
		setMode(nextTask ? "whole" : "part");
		setPoints(nextTask?.polygons[0] ?? []);
		setUndo([]);
		setMapKey((i) => i + 1);
	}
	function edit(next: Point[], initial?: Point[]) {
		dirty();
		setMode("part");
		if (initial) setUndo((prev) => [...prev.slice(-49), initial]);
		setPoints(next);
	}
	function chooseWhole() {
		if (!task) return;
		dirty();
		setPoints(task.polygons[0]);
		setMode("whole");
		setUndo([]);
		setMapKey((i) => i + 1);
	}
	function change(key: keyof ReportFields, value: string) {
		dirty();
		setFields((f) => ({ ...f, [key]: value }));
	}
	function reset() {
		pick({ task: 0 });
		setFields(delivery ? empty() : filledExample());
		go("form");
	}
	async function save() {
		if (!valid || busy || saved || (delivery && !delivery.ready)) return;
		setBusy(true);
		setError("");
		try {
			if (delivery) {
				requestId.current ??= crypto.randomUUID();
				await delivery.send(
					{
						requestId: requestId.current,
						task: "task" in source ? source.task : null,
						floor: floorIndex,
						type,
						fields,
						points: whole ? null : points,
					},
					photos,
				);
				setSaved(true);
				setNotice(
					"WaSenderAPI pieņēma atskaiti nosūtīšanai uz Limeni API test.",
				);
				return;
			}
			const drawing = await makeDrawing(floor, result.zones);
			await saveSample(
				{
					site: data.site,
					worker: data.worker,
					group: TEST_GROUP,
					source: task?.work ?? type,
					taskDate: task?.finish,
					floor: floor.label,
					fields,
					polygons: result.zones,
					area: result.area,
					photos,
					drawing,
					text,
				},
				crypto.randomUUID(),
			);
			setSaved(true);
			setNotice("Atskaite saglabāta šajā ierīcē. Ziņa nav nosūtīta.");
		} catch (error) {
			if (delivery) {
				setError(
					error instanceof Error ? error.message : "Pārbaudiet testa grupu.",
				);
				return;
			}
			setError(
				"Neizdevās saglabāt šajā ierīcē. Lejupielādējiet attēlu un nokopējiet ziņu.",
			);
		} finally {
			setBusy(false);
		}
	}
	async function download() {
		try {
			const url = URL.createObjectURL(await makeDrawing(floor, result.zones));
			const link = document.createElement("a");
			link.href = url;
			link.download = `Limeni-${type}-${fields.date}.jpg`;
			link.click();
			setTimeout(() => URL.revokeObjectURL(url), 20000);
		} catch {
			setError("Neizdevās sagatavot attēlu.");
		}
	}
	function summary() {
		return (
			<div className="wr-context">
				<strong>{type}</strong>
				<span>
					{data.site} · {floor.label}
				</span>
			</div>
		);
	}
	const back = (
		<button
			type="button"
			className="wr-icon wr-mobile"
			aria-label="Atpakaļ"
			onClick={() => go("form")}
		>
			<ArrowLeft />
		</button>
	);
	return (
		<main className="wr-pilot" data-step={screen} inert={busy} aria-busy={busy}>
			<header className="wr-top">
				<div className="wr-brand">LĪMENĪ</div>
				<span className="wr-top-title">Dienas atskaite</span>
				<span className="wr-badge">TESTA VIDE</span>
				<button
					type="button"
					className="wr-icon"
					aria-label="Atiestatīt piemēru"
					title="Atiestatīt piemēru"
					onClick={reset}
				>
					<RotateCcw />
				</button>
			</header>
			<div className="wr-grid">
				<section
					className="wr-pane wr-form"
					ref={form}
					tabIndex={-1}
					aria-label="Darba atskaite"
				>
					<div className="wr-head">
						<div>
							<h1>Darba atskaite</h1>
							<p>
								<UserRound />
								{data.worker}
							</p>
						</div>
						<FilePenLine />
					</div>
					<div className="wr-body">
						<div className="wr-toggle">
							<button
								type="button"
								aria-pressed={!!task}
								onClick={() => {
									if (!task) pick({ task: 0 });
								}}
							>
								<ClipboardCheck />
								Mans uzdevums
							</button>
							<button
								type="button"
								aria-pressed={!task}
								onClick={() => {
									if (task) pick({ floor: floorIndex, type });
								}}
							>
								<Layers />
								Pēc stāva
							</button>
						</div>
						<label>
							Datums
							<input
								type="date"
								required
								max={today()}
								value={fields.date}
								onChange={(e) => change("date", e.target.value)}
							/>
						</label>
						<div className="wr-project">
							<MapPin />
							<strong>{data.site}</strong>
						</div>
						{task ? (
							<div>
								<label>
									Uzdevums
									<span className="wr-select">
										<select
											aria-label="Uzdevums"
											value={"task" in source ? source.task : 0}
											onChange={(e) => pick({ task: Number(e.target.value) })}
										>
											{data.tasks.map((t, i) => (
												<option key={t.finish + t.work} value={i}>
													{t.type} · {data.floors[t.floor].label} ·{" "}
													{displayDate(t.finish).slice(0, 5)} · {lv(t.quantity)}{" "}
													m²
												</option>
											))}
										</select>
										<ChevronDown />
									</span>
								</label>
								<p className="wr-sub">{task.work}</p>
							</div>
						) : (
							<div className="wr-row">
								<label>
									Stāvs
									<span className="wr-select">
										<select
											aria-label="Stāvs"
											value={floorIndex}
											onChange={(e) =>
												pick({ floor: Number(e.target.value), type })
											}
										>
											{data.floors.map((f, i) => (
												<option key={f.label} value={i}>
													{f.label}
												</option>
											))}
										</select>
										<ChevronDown />
									</span>
								</label>
								<label>
									Darba veids
									<span className="wr-select">
										<select
											aria-label="Darba veids"
											value={type}
											onChange={(e) =>
												pick({
													floor: floorIndex,
													type: e.target.value as Work,
												})
											}
										>
											<option>Estrich</option>
											<option>ThermoWhite</option>
										</select>
										<ChevronDown />
									</span>
								</label>
							</div>
						)}
						<div>
							<button
								type="button"
								className="wr-zone"
								onClick={() => go("map")}
							>
								<span className="wr-thumb">
									<Drawing
										floor={floor}
										done={result.zones}
										view={zoneFrame(
											floor,
											result.zones.length ? result.zones : planned,
											1.3,
											1.23,
										)}
									/>
								</span>
								<span>
									<small>Paveiktā zona</small>
									<strong>{result.area ? amount : "Iezīmēt zonu"}</strong>
									<em>
										{whole ? "Visa zona" : task ? "Daļa zonas" : "Stāva plāns"}
									</em>
								</span>
								<ChevronRight />
							</button>
							{!!mismatch && (
								<p className="wr-warn">
									Plānā {lv(task.quantity)} m² · visā zonā {lv(total)} m².
									Pārbaudiet robežas.
								</p>
							)}
						</div>
						<div className="wr-row">
							<label>
								Biezums
								<span className="wr-unit">
									<input
										aria-label="Biezums"
										inputMode="decimal"
										maxLength={6}
										placeholder="0"
										value={fields.thickness}
										onChange={(e) => change("thickness", e.target.value)}
									/>
									<span>mm</span>
								</span>
							</label>
							<label>
								{materialFor(type)}
								<span className="wr-unit">
									<input
										aria-label={materialFor(type)}
										inputMode="decimal"
										maxLength={7}
										placeholder="0"
										value={fields.bags}
										onChange={(e) => change("bags", e.target.value)}
									/>
									<span>maisi</span>
								</span>
							</label>
						</div>
						<label>
							Piezīmes <small> · nav obligāti</small>
							<input
								type="text"
								maxLength={300}
								value={fields.notes}
								placeholder="Pievienot piezīmi"
								onChange={(e) => change("notes", e.target.value)}
							/>
						</label>
						<div className="wr-photos">
							<button
								className="wr-upload"
								type="button"
								disabled={photos.length >= 3}
								onClick={() => file.current?.click()}
							>
								<Camera />
								Pievienot foto
							</button>
							<input
								type="file"
								ref={file}
								hidden
								accept="image/*"
								multiple
								onChange={(e) => {
									const files = Array.from(e.target.files ?? []);
									dirty();
									setPhotos(
										[
											...photos,
											...files.filter((f) => f.type.startsWith("image/")),
										]
											.filter(
												(item, index, all) =>
													all.findIndex(
														(other) => photoKey(other) === photoKey(item),
													) === index,
											)
											.slice(0, 3),
									);
									e.target.value = "";
								}}
							/>
							{photos.map((p, i) => (
								<Photo
									key={photoKey(p)}
									file={p}
									remove={() => {
										dirty();
										setPhotos(photos.filter((_, k) => k !== i));
									}}
								/>
							))}
						</div>
					</div>
					<div className="wr-foot">
						{!valid && result.area && (
							<p>Norādiet datumu, biezumu un maisu skaitu.</p>
						)}
						<button
							type="button"
							className="wr-primary"
							disabled={!!result.area && !valid}
							onClick={() => go(result.area ? "review" : "map")}
						>
							{result.area ? "Skatīt ziņu" : "Iezīmēt zonu"}
							<ArrowRight />
						</button>
					</div>
				</section>

				<section
					className="wr-pane wr-map"
					ref={map}
					tabIndex={-1}
					aria-label="Paveiktā zona"
				>
					<div className="wr-head">
						{back}
						<div>
							<h2>Paveiktā zona</h2>
							<p>
								{data.site} · {floor.label}
							</p>
						</div>
						<PenTool />
					</div>
					<div className="wr-body">
						{task ? (
							<div className="wr-toggle">
								<button
									type="button"
									aria-pressed={whole}
									onClick={chooseWhole}
								>
									<Check />
									Visa zona
								</button>
								<button
									type="button"
									aria-pressed={!whole}
									onClick={() => {
										if (whole) edit([], points);
									}}
								>
									<PenTool />
									Iezīmēt daļu
								</button>
							</div>
						) : (
							summary()
						)}
						<div className="wr-hint">
							<Move />
							<span>
								{whole
									? "Velciet stūrus vai iezīmējiet tikai paveikto daļu."
									: "Pieskarieties stūriem. Velciet punktus, lai labotu."}{" "}
								Tuviniet ar diviem pirkstiem.
							</span>
						</div>
						<Editor
							key={mapKey}
							floor={floor}
							planned={planned}
							done={result.zones}
							points={points}
							invalid={points.length > 2 && !!result.error}
							onEdit={edit}
							canUndo={undo.length > 0}
							onUndo={() => {
								const last = undo.at(-1);
								if (last) {
									dirty();
									setPoints(last);
									setMode(last === task?.polygons[0] ? "whole" : "part");
									setUndo(undo.slice(0, -1));
								}
							}}
						/>
						<div className="wr-result" aria-live="polite">
							<div>
								<span>Paveikts</span>
								<strong>{amount}</strong>
							</div>
							{task && (
								<div>
									<span>Plānots</span>
									<strong>{lv(task.quantity)} m²</strong>
								</div>
							)}
						</div>
						{result.error && (
							<p className={points.length >= 3 ? "wr-warn" : "wr-sub"}>
								{result.error}
							</p>
						)}
						{result.clipped && (
							<p className="wr-warn">
								Ieskaitīta tikai daļa plānotās zonas robežās.
							</p>
						)}
					</div>
					<div className="wr-foot">
						<button
							type="button"
							className="wr-primary"
							disabled={!result.area}
							onClick={() => go("form")}
						>
							<Check />
							Apstiprināt zonu
						</button>
					</div>
				</section>

				<section
					className="wr-pane wr-review"
					ref={review}
					tabIndex={-1}
					aria-label="WhatsApp priekšskatījums"
				>
					<div className="wr-head">
						{back}
						<div>
							<h2>Ziņas priekšskatījums</h2>
							<p>WhatsApp grupa</p>
						</div>
						<MessageCircle />
					</div>
					<div className="wr-chat">
						<div className="wr-chatbar">
							<span>
								<UsersRound />
							</span>
							<strong>{TEST_GROUP}</strong>
						</div>
						<div className="wr-thread">
							<div className="wr-day">Šodien</div>
							{valid ? (
								<>
									<article>
										<div className="wr-sender">Līmeni</div>
										<div className="wr-picture">
											<Drawing
												floor={floor}
												done={result.zones}
												view={zoneFrame(floor, result.zones, imageAspect, 1.26)}
											/>
										</div>
										<div className="wr-message">
											{stepText(text)}
											<time>
												{new Date().toLocaleTimeString("lv-LV", {
													hour: "2-digit",
													minute: "2-digit",
												})}
											</time>
										</div>
									</article>
									{photos.length > 0 && (
										<div className="wr-chat-photos">
											{photos.map((p) => (
												<Photo key={photoKey(p)} file={p} />
											))}
										</div>
									)}
								</>
							) : (
								<div className="wr-day">
									{result.area
										? "Aizpildiet atskaiti, lai redzētu ziņu."
										: "Vispirms iezīmējiet paveikto zonu."}
								</div>
							)}
						</div>
					</div>
					<div className="wr-foot">
						<div className="wr-tools">
							<button type="button" disabled={!valid} onClick={download}>
								<Download />
								Attēls
							</button>
							<button
								type="button"
								disabled={!valid}
								onClick={async () => {
									try {
										await navigator.clipboard.writeText(text);
										setNotice("Ziņa nokopēta.");
									} catch {
										setError("Iezīmējiet un nokopējiet ziņu priekšskatījumā.");
									}
								}}
							>
								<Copy />
								Kopēt ziņu
							</button>
						</div>
						<output>
							{notice ||
								(delivery
									? delivery.ready
										? photos.length
											? "Foto tiks pievienoti zem plāna."
											: "Tikai grupai Limeni API test."
										: delivery.problem
									: "Tikai tests. WhatsApp ziņa netiks nosūtīta.")}
						</output>
						{delivery && !delivery.ready && !saved && (
							<button type="button" onClick={delivery.refresh}>
								Pārbaudīt savienojumu
							</button>
						)}
						{error && (
							<p className="wr-warn" role="alert">
								{error}
							</p>
						)}
						<button
							type="button"
							className="wr-primary wr-green"
							disabled={
								!valid || busy || saved || Boolean(delivery && !delivery.ready)
							}
							onClick={save}
						>
							<Check />
							{delivery
								? saved
									? "Pieņemts nosūtīšanai"
									: busy
										? "Nosūta…"
										: "Nosūtīt uz Limeni API test"
								: saved
									? "Saglabāts ierīcē"
									: busy
										? "Saglabā…"
										: "Saglabāt testa atskaiti"}
						</button>
						{saved && delivery && (
							<button type="button" onClick={reset}>
								Jauna atskaite
							</button>
						)}
					</div>
				</section>
			</div>
		</main>
	);
}
