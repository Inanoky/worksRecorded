import { PencilRuler, ScanLine, X } from "lucide-react";
import {
	useEffect,
	useId,
	useLayoutEffect,
	useMemo,
	useRef,
	useState,
} from "react";
import { Drawing, Editor } from "./Drawing";
import { ReportShare } from "./ReportShare";
import {
	type AmountRule,
	amountError,
	amountRules,
	caption,
	descriptionError,
	descriptionLimit,
	type Floor,
	lv,
	type Plan,
	type Point,
	today,
	validateFields,
	validateZone,
	type Work,
	zoneFrame,
} from "./report";
import type { Assets, ReportClient } from "./report-client";

function AmountInput({
	rule,
	value,
	onChange,
}: {
	rule: AmountRule;
	value: string;
	onChange: (value: string) => void;
}) {
	const id = useId();
	const [touched, setTouched] = useState(false);
	const error = touched ? amountError(value, rule) : "";
	return (
		<div className="wr-field">
			<label htmlFor={id} className={rule.required ? "wr-required" : undefined}>
				{rule.label}
			</label>
			<input
				id={id}
				required={rule.required}
				placeholder={rule.required ? "Obligāts" : "Nav obligāts"}
				inputMode="decimal"
				maxLength={8}
				value={value}
				aria-invalid={!!error}
				aria-describedby={error ? `${id}-error` : undefined}
				onChange={(event) => onChange(event.target.value)}
				onBlur={() => setTouched(true)}
			/>
			{error && (
				<span id={`${id}-error`} role="alert">
					{error}
				</span>
			)}
		</div>
	);
}

function WorkDescription({
	value,
	onChange,
}: {
	value: string;
	onChange: (value: string) => void;
}) {
	const id = useId();
	const [touched, setTouched] = useState(false);
	const error = touched ? descriptionError(value) : "";
	return (
		<div className="wr-field">
			<label htmlFor={id} className="wr-required">
				Darba apraksts
			</label>
			<textarea
				id={id}
				required
				rows={3}
				maxLength={descriptionLimit}
				placeholder="Aprakstiet paveikto darbu"
				value={value}
				aria-invalid={!!error}
				aria-describedby={error ? `${id}-error` : undefined}
				onChange={(event) => onChange(event.target.value)}
				onBlur={() => setTouched(true)}
			/>
			{error && (
				<span id={`${id}-error`} role="alert">
					{error}
				</span>
			)}
		</div>
	);
}

function ZoneEditor({
	floor,
	assets,
	points,
	close,
	save,
}: {
	floor: Floor;
	assets: Assets;
	points: Point[];
	close: () => void;
	save: (points: Point[]) => void;
}) {
	const ref = useRef<HTMLDialogElement>(null);
	const [draft, setDraft] = useState(points);
	const [history, setHistory] = useState<Point[][]>([]);
	const result = validateZone(floor, draft);
	useLayoutEffect(() => {
		const dialog = ref.current;
		if (!dialog) return;
		const { scrollX, scrollY } = window;
		dialog.showModal();
		const isTouchDevice =
			navigator.maxTouchPoints > 0 ||
			window.matchMedia?.("(pointer: coarse)").matches;
		if (!isTouchDevice) return () => dialog.close();

		const { body, documentElement } = document;
		const { top, left } = body.style;
		documentElement.classList.add("wr-zone-open");
		body.style.top = `${-scrollY}px`;
		body.style.left = `${-scrollX}px`;
		const preventScroll = (event: TouchEvent) => {
			if (event.cancelable) event.preventDefault();
		};
		dialog.addEventListener("touchmove", preventScroll, { passive: false });
		return () => {
			dialog.removeEventListener("touchmove", preventScroll);
			dialog.close();
			documentElement.classList.remove("wr-zone-open");
			body.style.top = top;
			body.style.left = left;
			window.scrollTo({ left: scrollX, top: scrollY, behavior: "instant" });
		};
	}, []);
	return (
		<dialog
			ref={ref}
			className="wr-full"
			aria-label="Iezīmēt zonu"
			onCancel={close}
		>
			<div className="wr-line">
				<h2>{floor.label}</h2>
				<button type="button" aria-label="Atcelt" onClick={close}>
					<X />
				</button>
			</div>
			<p>Pieskarieties stūriem. Tuviniet ar diviem pirkstiem.</p>
			<Editor
				floor={floor}
				assets={assets}
				planned={[]}
				points={draft}
				done={result.zones}
				invalid={draft.length >= 3 && !result.area}
				onEdit={(next, before) => {
					if (before) setHistory((old) => [...old.slice(-99), before]);
					setDraft(next);
				}}
				onUndo={() => {
					if (history.length) {
						setDraft(history[history.length - 1]);
						setHistory(history.slice(0, -1));
					}
				}}
				canUndo={!!history.length}
			/>
			<div className="wr-summary" aria-live="polite">
				{result.area ? <strong>{lv(result.area)} m²</strong> : result.error}
			</div>
			<button
				type="button"
				className="wr-primary"
				disabled={!result.area}
				onClick={() => save(draft)}
			>
				Apstiprināt zonu
			</button>
		</dialog>
	);
}

type BodyProps = {
	client?: ReportClient;
	plan?: Plan;
	site: string;
	name: string;
	worker: string;
	work: Work | "";
};
export function ReportBody({
	client,
	plan,
	site,
	name,
	worker,
	work,
}: BodyProps) {
	const [image, setImage] = useState("");
	const [failed, setFailed] = useState(false);
	const [attempt, setAttempt] = useState(0);
	const [points, setPoints] = useState<Point[]>([]);
	const [editing, setEditing] = useState(false);
	const assets = useMemo(
		() => plan && client?.assets(site, plan),
		[client, plan, site],
	);
	useEffect(() => {
		if (!assets) return;
		let active = true,
			url = "";
		setFailed(false);
		void assets
			.load()
			.then((blob) => {
				if (!active) return;
				url = URL.createObjectURL(blob);
				setImage(url);
			})
			.catch(() => {
				if (active) setFailed(true);
			});
		return () => {
			active = false;
			if (url) URL.revokeObjectURL(url);
		};
	}, [assets, attempt]);
	const floor = useMemo(
		() => (image && plan ? { ...plan, image } : undefined),
		[image, plan],
	);
	const result = useMemo(
		() => (floor && points.length ? validateZone(floor, points) : undefined),
		[floor, points],
	);
	const [date, setDate] = useState(today);
	const [amounts, setAmounts] = useState({
		work,
		thickness: "",
		bags: "",
	});
	const [description, setDescription] = useState("");
	const [notes, setNotes] = useState("");
	const [photos, setPhotos] = useState<File[]>([]);
	const values =
		amounts.work === work ? amounts : { work, thickness: "", bags: "" };
	const rules = work ? amountRules(work) : null;
	const fields = { ...values, date, description, notes };
	const text =
		worker && floor && result?.area && work && validateFields(fields, work)
			? caption({ worker, site: name }, floor, work, fields, result.area)
			: "";
	return (
		<>
			<section className="wr-card">
				{work === "Papilddarbi" && (
					<WorkDescription value={description} onChange={setDescription} />
				)}
				<button
					className="wr-zone"
					type="button"
					disabled={!floor || !assets}
					onClick={() => setEditing(true)}
				>
					{floor ? (
						<span aria-hidden="true" className="wr-thumb">
							<Drawing
								floor={floor}
								view={zoneFrame(floor, result?.zones ?? [], 1.35, 1.48)}
								done={result?.zones ?? []}
							/>
						</span>
					) : (
						<ScanLine />
					)}
					<span>
						{result?.area ? (
							<>
								<strong>{lv(result.area)} m²</strong>Labot zonu
							</>
						) : plan && !floor && !failed ? (
							"Ielādē plānu…"
						) : (
							"Iezīmēt zonu"
						)}
					</span>
					<PencilRuler />
				</button>
				{failed && (
					<div role="alert" className="wr-warning">
						Plāns nav pieejams.
						<button type="button" onClick={() => setAttempt((n) => n + 1)}>
							Mēģināt vēlreiz
						</button>
					</div>
				)}
				{editing && floor && assets && (
					<ZoneEditor
						floor={floor}
						assets={assets}
						points={points}
						close={() => setEditing(false)}
						save={(next) => {
							setPoints(next);
							setEditing(false);
						}}
					/>
				)}
				<label className="wr-field">
					Datums
					<input
						type="date"
						value={date}
						max={today()}
						onChange={(event) => setDate(event.target.value)}
					/>
				</label>
				{rules && (
					<div key={work} className="wr-pair">
						<AmountInput
							rule={rules.thickness}
							value={values.thickness}
							onChange={(thickness) => setAmounts({ ...values, thickness })}
						/>
						<AmountInput
							rule={rules.bags}
							value={values.bags}
							onChange={(bags) => setAmounts({ ...values, bags })}
						/>
					</div>
				)}
				{work && date && date > today() && (
					<p role="alert">Izvēlieties šodienu vai agrāku datumu.</p>
				)}
				<details>
					<summary>Piezīmes un foto</summary>
					<textarea
						aria-label="Piezīmes"
						rows={2}
						placeholder="Piezīmes"
						maxLength={300}
						value={notes}
						onChange={(event) => setNotes(event.target.value)}
					/>
					<label className="wr-field">
						Līdz 3 foto
						<input
							type="file"
							accept="image/*"
							multiple
							onChange={(event) =>
								setPhotos(Array.from(event.target.files ?? []).slice(0, 3))
							}
						/>
					</label>
					{photos.length > 0 && (
						<button
							type="button"
							onClick={(e) => {
								setPhotos([]);
								const input =
									e.currentTarget.parentElement?.querySelector("input");
								if (input) input.value = "";
							}}
						>
							Noņemt foto
						</button>
					)}
				</details>
			</section>
			<ReportShare
				floor={floor}
				assets={assets}
				zones={result?.zones}
				date={date}
				text={text}
				photos={photos}
			/>
		</>
	);
}
