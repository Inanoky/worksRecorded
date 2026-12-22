import { PencilRuler, ScanLine, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { Drawing, Editor } from "./Drawing";
import { ReportShare } from "./ReportShare";
import {
	caption,
	type Floor,
	lv,
	materialFor,
	type Plan,
	type Point,
	today,
	validateFields,
	validateZone,
	type Work,
	zoneFrame,
} from "./report";
import type { Assets, ReportClient } from "./report-client";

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
	useEffect(() => {
		const dialog = ref.current;
		dialog?.showModal();
		return () => dialog?.close();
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
		material: "",
	});
	const [notes, setNotes] = useState("");
	const [photos, setPhotos] = useState<File[]>([]);
	const values =
		amounts.work === work
			? amounts
			: { work, thickness: "", bags: "", material: "" };
	const material = work ? materialFor(work) : null;
	const fields = { ...values, date, notes };
	const text =
		worker && floor && result?.area && work && validateFields(fields, work)
			? caption({ worker, site: name }, floor, work, fields, result.area)
			: "";
	return (
		<>
			<section className="wr-card">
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
				{work && (
					<div className="wr-pair">
						<label className="wr-field">
							Biezums (mm)
							<input
								placeholder={material ? "0" : "Nav obligāts"}
								inputMode="decimal"
								maxLength={8}
								required={!!material}
								value={values.thickness}
								onChange={(e) =>
									setAmounts({ ...values, thickness: e.target.value })
								}
							/>
						</label>
						{material ? (
							<label className="wr-field">
								{material} (maisi)
								<input
									placeholder="0"
									inputMode="decimal"
									maxLength={8}
									value={values.bags}
									required
									onChange={(e) =>
										setAmounts({ ...values, bags: e.target.value })
									}
								/>
							</label>
						) : (
							<label className="wr-field">
								Materiāls
								<input
									placeholder="Daudzums"
									maxLength={100}
									value={values.material}
									onChange={(e) =>
										setAmounts({ ...values, material: e.target.value })
									}
								/>
							</label>
						)}
					</div>
				)}
				{work && date && date > today() && (
					<p role="alert">Izvēlieties šodienu vai agrāku datumu.</p>
				)}
				{work &&
					date &&
					date <= today() &&
					(values.thickness || !material) &&
					(values.bags || !material) &&
					!validateFields(fields, work) && (
						<p role="alert">
							Pārbaudiet skaitļus. Norādiet biezumu milimetros.
						</p>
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
