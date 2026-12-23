"use client";
import { useEffect, useState } from "react";
import type { Catalog } from "./report";
import { AccessError, ReportClient, readToken, stored } from "./report-client";
import { WorkerReport } from "./WorkerReport";
import "./worker-report.css";

export function LivePilot() {
	const [client, setClient] = useState<ReportClient>();
	const [data, setData] = useState<Catalog>();
	const [error, setError] = useState("");
	const [ready, setReady] = useState(false);
	const [revision, setRevision] = useState(0);
	useEffect(() => {
		const abort = new AbortController();
		const signal = abort.signal;
		let timer: number | undefined;
		let valid: ReportClient | undefined;
		async function load() {
			const next = await ReportClient.open(readToken());
			if (signal.aborted) return;
			valid = next;
			if (next.scope) {
				setClient(next);
				const cached = stored<Catalog>(next.scope);
				if (cached && cached.until > Date.now()) setData(cached);
			}
			const fresh = await next.catalog(signal);
			if (signal.aborted) return;
			setClient(next);
			setData(fresh);
			setReady(true);
			const expire = () => {
				next.clear();
				setData(undefined);
				setReady(false);
				setError("Testa saites termiņš ir beidzies.");
			};
			timer = window.setTimeout(expire, Math.max(0, fresh.until - Date.now()));
		}
		setReady(false);
		setError("");
		void load().catch((err) => {
			if (signal.aborted) return;
			if (err instanceof AccessError || !valid) {
				setData(undefined);
				setError("Noskenējiet jauno atskaites QR kodu.");
			} else
				setError(
					"Neizdevās ielādēt sarakstu. Pārbaudiet interneta savienojumu.",
				);
		});
		return () => {
			abort.abort();
			window.clearTimeout(timer);
		};
	}, [revision]);
	return (
		<WorkerReport
			client={client}
			data={data}
			ready={ready}
			error={error}
			retry={() => setRevision(revision + 1)}
		/>
	);
}
