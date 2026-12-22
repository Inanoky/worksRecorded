"use client";
import { Check, ChevronDown, Search, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { ReportBody } from "./ReportBody";
import { type Catalog, type Plan, type Work, workTypes } from "./report";
import {
	keep,
	orderProjects,
	type ReportClient,
	searchKey,
	stored,
} from "./report-client";

type Choice = { id: string; name: string; hasPlans?: boolean };
function SearchPicker({
	label,
	placeholder,
	items,
	selected,
	onPick,
}: {
	label: string;
	placeholder: string;
	items: Choice[];
	selected: string;
	onPick: (id: string) => void;
}) {
	const ref = useRef<HTMLDialogElement>(null);
	const [search, setSearch] = useState("");
	const current = items.find((item) => item.id === selected);
	const filtered = items.filter((item) =>
		searchKey(item.name).includes(searchKey(search)),
	);
	return (
		<div className="wr-field">
			<span>{label}</span>
			<button
				type="button"
				className="wr-picker"
				aria-haspopup="dialog"
				aria-label={`${label} · ${current?.name ?? placeholder}`}
				disabled={!items.length}
				onClick={() => {
					setSearch("");
					ref.current?.showModal();
					ref.current?.querySelector("input")?.focus();
				}}
			>
				<span className={current ? "" : "wr-muted"}>
					{current?.name ?? placeholder}
				</span>
				<ChevronDown />
			</button>
			<dialog ref={ref} className="wr-sheet" aria-label={label}>
				<div className="wr-line">
					<h2>{label}</h2>
					<button
						type="button"
						aria-label="Aizvērt"
						onClick={() => ref.current?.close()}
					>
						<X />
					</button>
				</div>
				<div className="wr-search">
					<Search />
					<input
						aria-label={`Meklēt · ${label}`}
						value={search}
						type="search"
						placeholder="Meklēt…"
						onChange={(event) => setSearch(event.target.value)}
					/>
				</div>
				<div className="wr-choices">
					{filtered.map((item) => (
						<button
							type="button"
							disabled={item.hasPlans === false}
							key={item.id}
							onClick={() => {
								onPick(item.id);
								ref.current?.close();
							}}
						>
							{item.name}
							{item.id === selected ? (
								<Check />
							) : item.hasPlans === false ? (
								<small>Nav plānu</small>
							) : null}
						</button>
					))}
					{!filtered.length && <p>Nav rezultātu.</p>}
				</div>
			</dialog>
		</div>
	);
}

type Preferences = { recent: string[]; worker: string };
type Props = {
	client?: ReportClient;
	data?: Catalog;
	ready: boolean;
	error: string;
	retry: () => void;
};
export function WorkerReport({ client, data, ready, error, retry }: Props) {
	const preferenceKey = `${client?.scope}:preferences`;
	const [choice, choose] = useState<Preferences>();
	const prefs = useMemo(
		() =>
			choice ??
			stored<Preferences>(preferenceKey) ?? { recent: [], worker: "" },
		[preferenceKey, choice],
	);
	const worker = data?.workers.includes(prefs.worker) ? prefs.worker : "";
	const projects = orderProjects(data?.projects ?? [], prefs.recent);
	const project =
		projects.find((p) => p.id === prefs.recent[0] && p.hasPlans) ??
		projects.find((p) => p.id === data?.initialSite && p.hasPlans);
	const site = project?.id ?? "";
	const [list, setList] = useState<{ site: string; plans: Plan[] }>();
	const [planKey, selectPlan] = useState("");
	const [work, setWork] = useState<Work | "">("");
	const [refresh, reload] = useState(0);
	const [failed, setFailed] = useState(false);
	const plans = list?.site === site ? list.plans : undefined;
	const plan = plans?.find((p) => p.key === planKey && !p.reason);
	function select(next: Preferences) {
		choose(next);
		if (data) keep(preferenceKey, next, data.until);
	}
	useEffect(() => {
		if (!site || !client) return;
		const controller = new AbortController();
		const signal = controller.signal;
		const cached = stored<Plan[]>(client.scope + site);
		setFailed(false);
		if (cached) setList({ site, plans: cached });
		if (ready)
			void client
				.plans(site, signal)
				.then((fresh) => {
					if (signal.aborted) return;
					setList({ site, plans: fresh });
					selectPlan((key) =>
						fresh.some((p) => p.key === key && !p.reason) ? key : "",
					);
				})
				.catch(() => {
					if (!signal.aborted) setFailed(true);
				});
		return () => controller.abort();
	}, [site, client, ready, refresh]);
	return (
		<main className="wr" lang="lv">
			<div className="wr-wrap">
				<header className="wr-line">
					<strong className="wr-brand">LĪMENI</strong>
					<span className="wr-badge">Tests</span>
				</header>
				<h1>Darba atskaite</h1>
				{error && (
					<div className="wr-warning" role="alert">
						{error}
						<button type="button" onClick={retry}>
							Mēģināt vēlreiz
						</button>
					</div>
				)}
				<section className="wr-card">
					<SearchPicker
						label="Darbinieks"
						placeholder="Izvēlēties vārdu"
						selected={worker}
						items={(data?.workers ?? []).map((name) => ({ id: name, name }))}
						onPick={(value) => select({ ...prefs, worker: value })}
					/>
					<SearchPicker
						label="Projekts"
						placeholder="Izvēlēties projektu"
						selected={site}
						items={projects}
						onPick={(value) => {
							if (site !== value) {
								selectPlan("");
								setWork("");
							}
							select({
								worker,
								recent: [
									value,
									...prefs.recent.filter((id) => id !== value),
								].slice(0, 5),
							});
						}}
					/>
					<label className="wr-field">
						Plāns
						<select
							value={plan?.key ?? ""}
							disabled={!plans?.length}
							onChange={(e) => selectPlan(e.target.value)}
						>
							<option value="" disabled>
								{site && !plans && !failed
									? "Ielādē plānus…"
									: plans && !plans.length
										? "Nav pieejamu plānu"
										: "Izvēlēties plānu"}
							</option>
							{plans?.map((p) => (
								<option key={p.key} value={p.key} disabled={!!p.reason}>
									{p.label}
									{p.reason ? ` · ${p.reason}` : ""}
								</option>
							))}
						</select>
					</label>
					{failed && (
						<div className="wr-warning" role="alert">
							Neizdevās atjaunot plānu sarakstu.
							<button type="button" onClick={() => reload((v) => v + 1)}>
								Mēģināt vēlreiz
							</button>
						</div>
					)}
					<label className="wr-field">
						Darba veids
						<select
							value={work}
							onChange={(e) => setWork(e.target.value as Work)}
						>
							<option disabled value="">
								Izvēlēties darbu
							</option>
							{workTypes.map((type) => (
								<option key={type}>{type}</option>
							))}
						</select>
					</label>
				</section>
				<ReportBody
					key={site + plan?.key}
					client={ready ? client : undefined}
					plan={plan}
					site={site}
					name={project?.name ?? ""}
					worker={worker}
					work={work}
				/>
			</div>
		</main>
	);
}
