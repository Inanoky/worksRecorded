"use client";
import { useCallback, useEffect, useState } from "react";
import type { Pilot } from "./report";
import { WorkerReport } from "./WorkerReport";

const key = "limeni-report-pilot";
function reportToken() {
	const value = location.hash.slice(1);
	if (value) history.replaceState(null, "", location.pathname);
	try {
		if (value) sessionStorage.setItem(key, value);
		return value || sessionStorage.getItem(key) || "";
	} catch {
		return value;
	}
}

async function request(
	token: string,
	action: string,
	body?: FormData,
	signal?: AbortSignal,
) {
	let response: Response;
	try {
		response = await fetch(`/api/public/limeni-pilot?action=${action}`, {
			method: body ? "POST" : "GET",
			headers: { authorization: `Bearer ${token}` },
			body,
			signal,
			credentials: "omit",
			cache: "no-store",
			redirect: "error",
			mode: "same-origin",
		});
	} catch {
		throw Error(
			body
				? "Neizdevās saņemt apstiprinājumu. Pārbaudiet testa grupu."
				: "Pārbaudiet interneta savienojumu.",
		);
	}
	if (!response.ok) {
		const result = await response.json().catch(() => null);
		throw Error(result?.error || "Neizdevās ielādēt atskaiti.");
	}
	return response;
}
async function smallPhoto(file: File) {
	const url = URL.createObjectURL(file);
	try {
		const image = new Image();
		image.src = url;
		await image.decode();
		const canvas = document.createElement("canvas");
		const scale = Math.min(1, 1400 / Math.max(image.width, image.height));
		canvas.width = Math.max(1, Math.round(image.width * scale));
		canvas.height = Math.max(1, Math.round(image.height * scale));
		const context = canvas.getContext("2d");
		if (!context) throw Error();
		context.drawImage(image, 0, 0, canvas.width, canvas.height);
		for (const quality of [0.83, 0.65, 0.45]) {
			const jpeg = await new Promise<Blob | null>((resolve) =>
				canvas.toBlob(resolve, "image/jpeg", quality),
			);
			if (jpeg && jpeg.size <= 1100000) return jpeg;
		}
		throw Error();
	} catch {
		throw Error("Neizdevās apstrādāt foto. Izvēlieties citu attēlu.");
	} finally {
		URL.revokeObjectURL(url);
	}
}

type Report = { data: Pilot; revision: string };
export function LivePilot() {
	const [token, setToken] = useState("");
	const [report, setReport] = useState<Report>();
	const [failure, setFailure] = useState("");
	const [problem, setProblem] = useState<string | null>(null);
	const check = useCallback(
		async (signal?: AbortSignal) => {
			setProblem(null);
			try {
				const response = await request(token, "status", undefined, signal);
				const status = await response.json();
				if (!signal?.aborted)
					setProblem(status.ready ? "" : "Pārbaudiet WaSenderAPI savienojumu.");
			} catch (error) {
				if (!signal?.aborted)
					setProblem(
						error instanceof Error ? error.message : "Pārbaudiet savienojumu.",
					);
			}
		},
		[token],
	);

	useEffect(() => {
		const secret = reportToken();
		if (!/^[\w-]{43}$/.test(secret))
			setFailure("Atveriet privāto testa saiti.");
		else setToken(secret);
	}, []);
	useEffect(() => {
		if (!token) return;
		const controller = new AbortController();
		const { signal } = controller;
		const images: string[] = [];
		async function load() {
			const response = await request(token, "load", undefined, signal);
			const { data, revision }: Report = await response.json();
			const floors = await Promise.all(
				data.floors.map(async (floor, i) => {
					const res = await request(
						token,
						`floor&index=${i}&revision=${revision}`,
						undefined,
						signal,
					);
					const blob = await res.blob();
					signal.throwIfAborted();
					const image = URL.createObjectURL(blob);
					images.push(image);
					return { ...floor, image };
				}),
			);
			if (!signal.aborted) setReport({ data: { ...data, floors }, revision });
		}
		void check(signal);
		load().catch((error) => {
			if (!signal.aborted)
				setFailure(error.message || "Neizdevās ielādēt rasējumus.");
		});
		return () => {
			controller.abort();
			for (const url of images) URL.revokeObjectURL(url);
		};
	}, [token, check]);

	if (!report)
		return (
			<main className="wr-pilot">
				<header className="wr-top">
					<div className="wr-brand">LĪMENĪ</div>
					<span className="wr-top-title">Dienas atskaite</span>
				</header>
				<div className="wr-pane" style={{ maxWidth: 440, margin: "30px auto" }}>
					<div className="wr-body">
						<output>{failure || "Ielādē uzdevumus un stāvu plānus…"}</output>
						{failure && token && (
							<button
								type="button"
								className="wr-primary"
								onClick={() => location.reload()}
							>
								Mēģināt vēlreiz
							</button>
						)}
					</div>
				</div>
			</main>
		);
	return (
		<WorkerReport
			data={report.data}
			delivery={{
				ready: problem === "",
				problem: problem ?? "Pārbauda WhatsApp savienojumu…",
				refresh: () => void check(),
				send: async (payload, photos) => {
					const form = new FormData();
					form.append(
						"payload",
						JSON.stringify({ ...payload, revision: report.revision }),
					);
					for (const photo of photos)
						form.append("photos", await smallPhoto(photo), "photo.jpg");
					try {
						const response = await request(token, "send", form);
						if (!(await response.json()).accepted)
							throw Error("Pārbaudiet testa grupu.");
					} catch (error) {
						void check();
						throw error;
					}
				},
			}}
		/>
	);
}
