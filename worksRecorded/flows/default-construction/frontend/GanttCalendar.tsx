"use client";

import { CalendarDays, Check, Loader2, RefreshCw, Unplug } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogHeader,
	DialogTitle,
	DialogTrigger,
} from "@/components/ui/dialog";

const endpoint = "/api/limeni/grafiks/calendar";
type Status = {
	configured: boolean;
	connected: boolean;
	syncing: boolean;
	syncedAt: string | null;
	eventCount: number;
	error: "retry" | "reconnect" | null;
	revokeFailed?: boolean;
};
type Action = "connect" | "disconnect" | "sync";

export function GanttCalendar({
	active,
	count,
	disabled,
}: {
	active: boolean;
	count: number;
	disabled: boolean;
}) {
	const [open, setOpen] = useState(false);
	const [status, setStatus] = useState<Status>();
	const [pending, setPending] = useState<Action | "load">();
	const [notice, setNotice] = useState("");
	const [canonical, setCanonical] = useState("");
	const [confirm, setConfirm] = useState(false);
	const [failed, setFailed] = useState(false);
	const inFlight = useRef(false);
	const request = useCallback(async (action?: Action, quiet = false) => {
		if (inFlight.current) return;
		inFlight.current = true;
		if (!quiet) setPending(action ?? "load");
		setCanonical("");
		if (action) setNotice("");
		setFailed(false);
		try {
			const response = await fetch(
				endpoint,
				action
					? {
							method: "POST",
							headers: { "Content-Type": "application/json" },
							body: JSON.stringify({ action }),
						}
					: { cache: "no-store" },
			);
			const data = await response.json();
			if (action === "connect" && response.status === 409 && data.canonical) {
				setCanonical(data.canonical);
				return;
			}
			if (!response.ok) throw Error();
			if (action === "connect") {
				window.location.assign(data.url);
				return;
			}
			setStatus(data);
			if (action === "disconnect") {
				setConfirm(false);
				setNotice(
					"Sinhronizācija apturēta. Kalendārs un esošie ieraksti paliek Google Calendar.",
				);
			}
		} catch {
			setFailed(true);
		} finally {
			inFlight.current = false;
			setPending(undefined);
		}
	}, []);

	useEffect(() => {
		if (!active) {
			setOpen(false);
			return;
		}
		const result = window.location.hash.match(
			/^#calendar=(linked|failed|cancelled)$/,
		)?.[1];
		if (!result) return;
		window.history.replaceState(
			window.history.state,
			"",
			window.location.pathname + window.location.search,
		);
		setNotice(
			result === "linked"
				? "Google konts savienots."
				: result === "cancelled"
					? "Savienošana atcelta."
					: "Neizdevās savienot Google kontu. Mēģiniet vēlreiz.",
		);
		setOpen(true);
	}, [active]);
	useEffect(() => {
		setConfirm(false);
		if (open) void request();
	}, [open, request]);
	const updating =
		status?.connected &&
		(status.syncing || (!status.syncedAt && !status.error));
	useEffect(() => {
		if (!open || !updating || failed) return;
		const timer = window.setInterval(() => void request(undefined, true), 4000);
		return () => window.clearInterval(timer);
	}, [open, updating, failed, request]);

	return (
		<Dialog
			open={open && active}
			onOpenChange={(value) => {
				setNotice("");
				setOpen(value);
			}}
		>
			<DialogTrigger asChild>
				<button type="button" className="gg-control" disabled={disabled}>
					<CalendarDays />
					Google Calendar
				</button>
			</DialogTrigger>
			<DialogContent className="sm:max-w-md">
				<DialogHeader>
					<DialogTitle>Google Calendar</DialogTitle>
					<DialogDescription>
						Visu projektu plānotie darbi tiks sinhronizēti ar atsevišķu
						kalendāru “LĪMENI – Darbu grafiks”. Grafika filtri to neietekmē.
					</DialogDescription>
				</DialogHeader>
				<div className="space-y-2 text-sm">
					<div className="flex items-center justify-between gap-2">
						<strong>Plānotie darbi</strong>
						<span>{count}</span>
					</div>
					<p className="text-muted-foreground">
						Datumus mainiet WorksRecorded. Izmaiņas Google kalendārā grafiku
						neietekmē un var tikt pārrakstītas.
					</p>
					{notice && <output className="block">{notice}</output>}
					{failed && <p role="alert">Neizdevās sazināties ar serveri.</p>}
					{canonical && (
						<a className="underline" href={canonical}>
							Atvērt Grafiku savienošanai ar Google
						</a>
					)}
					{status?.configured === false && (
						<output className="block">
							Google Calendar savienojums vēl nav konfigurēts. Sazinieties ar
							WorksRecorded administratoru.
						</output>
					)}
					{status?.revokeFailed && (
						<p role="alert">Pārbaudiet piekļuves atļaujas Google kontā.</p>
					)}
					{status?.error === "reconnect" && (
						<p role="alert">
							Google piekļuve beigusies. Savienojiet kontu vēlreiz.
						</p>
					)}
					{status?.connected && (
						<>
							{status.syncedAt && (
								<p className="flex items-center gap-2">
									<Check className="size-4 text-green-600" />
									Pēdējā sinhronizācija{" "}
									{new Date(status.syncedAt).toLocaleString("lv-LV", {
										timeZone: "Europe/Riga",
										dateStyle: "short",
										timeStyle: "short",
									})}{" "}
									· {status.eventCount} darbi
								</p>
							)}
							{updating && (
								<output className="flex items-center gap-2">
									<Loader2 className="size-4 animate-spin" />
									Sinhronizē darbus…
								</output>
							)}
							{status.error === "retry" && (
								<p role="alert">
									Sinhronizācija neizdevās. Mēģināsim vēlreiz automātiski.
								</p>
							)}
							{confirm && (
								<p>
									Apturēt sinhronizāciju? Esošie ieraksti paliks Google
									kalendārā.
								</p>
							)}
						</>
					)}
				</div>
				<div className="flex flex-wrap justify-end gap-2">
					{pending === "load" ? (
						<output>Pārbauda savienojumu…</output>
					) : failed ? (
						<Button onClick={() => void request()}>Mēģināt vēlreiz</Button>
					) : (
						status?.configured &&
						!canonical &&
						(status.connected ? (
							confirm ? (
								<>
									<Button
										variant="outline"
										disabled={!!pending}
										onClick={() => setConfirm(false)}
									>
										Atcelt
									</Button>
									<Button
										disabled={!!pending}
										onClick={() => void request("disconnect")}
									>
										Apturēt sinhronizāciju
									</Button>
								</>
							) : (
								<>
									<Button
										variant="outline"
										disabled={!!pending}
										onClick={() => setConfirm(true)}
									>
										<Unplug />
										Atvienot
									</Button>
									<Button
										disabled={!!pending || status.syncing}
										onClick={() => void request("sync")}
									>
										<RefreshCw
											className={pending === "sync" ? "animate-spin" : ""}
										/>
										Sinhronizēt tagad
									</Button>
								</>
							)
						) : (
							<Button
								disabled={!!pending}
								onClick={() => void request("connect")}
							>
								Savienot ar Google Calendar
							</Button>
						))
					)}
				</div>
			</DialogContent>
		</Dialog>
	);
}
