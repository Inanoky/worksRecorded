import { Copy, Download, Share2 } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { type Floor, TEST_GROUP, type Zone } from "./report";
import type { Assets } from "./report-client";
import { makeDrawing, reportFile, shareReport } from "./report-image";

type ShareProps = {
	floor?: Floor;
	assets?: Assets;
	zones?: Zone;
	date: string;
	text: string;
	photos: File[];
};
export function ReportShare({
	floor,
	assets,
	zones,
	date,
	text,
	photos,
}: ShareProps) {
	const render = useMemo(
		() =>
			floor && zones && assets ? () => makeDrawing(floor, zones, assets) : null,
		[floor, zones, assets],
	);
	const [drawing, setDrawing] = useState<{
		render: typeof render;
		canvas: HTMLCanvasElement;
	} | null>(null);
	const [failed, setFailed] = useState("");
	const [attempt, setAttempt] = useState(0);
	useEffect(() => {
		let active = true;
		setDrawing(null);
		setFailed("");
		if (render)
			void render()
				.then((canvas) => {
					if (active) setDrawing({ render, canvas });
				})
				.catch(() => {
					if (active) setFailed("Neizdevās izveidot plāna attēlu.");
				});
		return () => {
			active = false;
		};
	}, [render, attempt]);
	const job = useMemo(
		() =>
			drawing?.render === render
				? () => reportFile(drawing.canvas, date, photos)
				: null,
		[drawing, render, date, photos],
	);
	const [output, setOutput] = useState<{
		job: typeof job;
		file: File;
		url: string;
	}>();
	const [message, setMessage] = useState("");
	const [busy, setBusy] = useState(false);
	const [fallback, setFallback] = useState(false);
	useEffect(() => {
		let active = true,
			url = "";
		setOutput(undefined);
		setFallback(false);
		setMessage("");
		if (!job) return;
		setFailed("");
		const timer = setTimeout(() => {
			void job()
				.then((file) => {
					if (!active) return;
					url = URL.createObjectURL(file);
					setOutput({ job, file, url });
				})
				.catch(() => {
					if (active)
						setFailed(
							"Neizdevās sagatavot attēlu. Pārbaudiet pievienotos foto.",
						);
				});
		}, 140);
		return () => {
			active = false;
			clearTimeout(timer);
			if (url) URL.revokeObjectURL(url);
		};
	}, [job]);
	const ready = text && output?.job === job ? output : undefined;
	async function share(imageOnly = false) {
		if (!ready || busy) return;
		setMessage("");
		try {
			const pending = shareReport(ready.file, imageOnly ? "" : text);
			if (!pending) {
				setFallback(true);
				return;
			}
			setBusy(true);
			await pending;
		} catch (error) {
			if ((error as Error)?.name !== "AbortError") setFallback(true);
		} finally {
			setBusy(false);
		}
	}
	return (
		<div className="wr-share">
			{failed && (
				<div role="alert" className="wr-warning">
					{failed}
					<button type="button" onClick={() => setAttempt((n) => n + 1)}>
						Mēģināt vēlreiz
					</button>
				</div>
			)}
			{ready && (
				<details>
					<summary>Apskatīt atskaiti</summary>
					<img src={ready.url} alt="Plāns ar iezīmēto zonu" width="1600" />
					<p className="wr-caption">{text}</p>
				</details>
			)}
			<button
				type="button"
				className="wr-primary"
				onClick={() => share()}
				disabled={!ready || busy}
			>
				<Share2 />
				{text && !ready && !failed ? "Sagatavo attēlu…" : "Kopīgot WhatsApp"}
			</button>
			<p>
				Izvēlieties WhatsApp un tikai grupu <strong>{TEST_GROUP}</strong>.
			</p>
			{ready && fallback && (
				<div className="wr-card">
					<p>Nokopējiet ziņu un pievienojiet to attēlam WhatsApp grupā.</p>
					<a href={ready.url} download={ready.file.name}>
						<Download />
						Lejupielādēt attēlu
					</a>
					<textarea
						aria-label="Ziņa"
						readOnly
						rows={7}
						value={text}
						onFocus={(e) => e.target.select()}
					/>
					<button
						type="button"
						onClick={async () => {
							try {
								await navigator.clipboard.writeText(text);
								setMessage("Ziņa nokopēta.");
							} catch {
								setMessage("Atlasiet tekstu un kopējiet to manuāli.");
							}
						}}
					>
						<Copy />
						Kopēt ziņu
					</button>
					<output>{message}</output>
					{navigator.canShare?.({ files: [ready.file] }) && (
						<button type="button" disabled={busy} onClick={() => share(true)}>
							<Share2 />
							Kopīgot attēlu
						</button>
					)}
				</div>
			)}
		</div>
	);
}
