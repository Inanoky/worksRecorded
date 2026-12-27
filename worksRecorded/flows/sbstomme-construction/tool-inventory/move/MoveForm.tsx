"use client";

import {
	ArrowLeft,
	ArrowRight,
	Building2,
	Camera,
	Check,
	ChevronDown,
	CircleCheck,
	Drill,
	Hammer,
	ImagePlus,
	LoaderCircle,
	MapPin,
	PackageOpen,
	Ruler,
	Search,
	Warehouse,
	Wrench,
	X,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { locationFilterKey, locationLabel } from "../model";
import { photoBatchLimit } from "../photo-model";
import { MoveConflict, scanPhoto, submitMove } from "./move-client";
import {
	type Destination,
	destinations,
	type MoveInventory,
	type MoveTool,
	matches,
	moveRequest,
	resolveScans,
	toolSearchText,
} from "./move-model";

function Thumbnail({ tool, endpoint }: { tool: MoveTool; endpoint: string }) {
	const [broken, setBroken] = useState(false);
	const Icon = /urb|perforator/i.test(tool.name)
		? Drill
		: /līmeņ|lāzer|mēr/i.test(tool.name)
			? Ruler
			: /āmur/i.test(tool.name)
				? Hammer
				: Wrench;
	return (
		<span className="sm-thumb" aria-hidden="true">
			{tool.photoUpdatedAt && !broken ? (
				<img
					width={48}
					height={48}
					loading="lazy"
					alt=""
					onError={() => setBroken(true)}
					src={
						endpoint +
						"?toolId=" +
						encodeURIComponent(tool.id) +
						"&photo=thumbnail&v=" +
						encodeURIComponent(tool.photoUpdatedAt)
					}
				/>
			) : (
				<Icon size={24} strokeWidth={1.7} />
			)}
		</span>
	);
}

function ToolRow({
	tool,
	inventory,
	endpoint,
	same,
}: {
	tool: MoveTool;
	inventory: MoveInventory;
	endpoint: string;
	same?: boolean;
}) {
	const details = [
		tool.manufacturer,
		tool.model,
		tool.serialNumber && `Nr. ${tool.serialNumber}`,
	]
		.filter(Boolean)
		.join(" · ");
	return (
		<>
			<Thumbnail tool={tool} endpoint={endpoint} />
			<span className="sm-info">
				<strong>{tool.name}</strong>
				{details && <span>{details}</span>}
				<span className="sm-place">
					<MapPin size={13} />
					{same ? "Jau galamērķī" : locationLabel(tool, inventory.projects)}
				</span>
			</span>
		</>
	);
}

function PlaceIcon({ target }: { target: Destination | null }) {
	const Icon = !target
		? MapPin
		: target.locationKind === "warehouse"
			? Warehouse
			: target.locationKind === "repair"
				? Wrench
				: Building2;
	return <Icon size={20} strokeWidth={1.8} />;
}

function Picker({
	inventory,
	endpoint,
	selection,
	toggle,
	destination,
	pick,
	close,
	mode,
}: {
	inventory: MoveInventory;
	endpoint: string;
	selection: string[];
	toggle: (id: string) => void;
	destination: Destination | null;
	pick: (d: Destination) => void;
	close: () => void;
	mode: "tools" | "destination";
}) {
	const modal = useRef<HTMLDialogElement>(null);
	const input = useRef<HTMLInputElement>(null);
	const [query, setQuery] = useState("");
	const tools = mode === "tools";
	const options = useMemo(
		() =>
			inventory.tools.map((tool) => ({
				tool,
				text: toolSearchText(tool, inventory.projects),
			})),
		[inventory],
	);
	const filtered = options.filter((item) => matches(query, item.text));
	const places = destinations(inventory.projects).filter((place) =>
		matches(query, place.title),
	);
	useEffect(() => {
		const dialog = modal.current;
		dialog?.showModal();
		if (tools) input.current?.focus();
		return () => dialog?.close();
	}, [tools]);
	return (
		<dialog
			ref={modal}
			className="sm-picker"
			aria-labelledby="sm-picker-title"
			onCancel={close}
			onPointerUp={(event) => {
				if (event.target === event.currentTarget) close();
			}}
		>
			<div className="sm-sheet">
				<div className="sm-line">
					<h2 id="sm-picker-title">
						{tools ? "Izvēlēties instrumentus" : "Pārvietot uz"}
					</h2>
					<button
						type="button"
						className="sm-icon"
						aria-label="Aizvērt"
						onClick={close}
					>
						<X size={21} />
					</button>
				</div>
				<div className="sm-field sm-input">
					<Search size={20} />
					<input
						type="search"
						ref={input}
						value={query}
						onChange={(event) => setQuery(event.target.value)}
						aria-label={tools ? "Meklēt instrumentu" : "Meklēt vietu"}
						placeholder={
							tools ? "Nosaukums, modelis vai numurs" : "Meklēt vietu"
						}
					/>
				</div>
				{tools && (
					<p className="sm-results" aria-live="polite">
						Atrasti {filtered.length} no {inventory.tools.length}
					</p>
				)}
				<div className="sm-list" key={query}>
					{tools
						? filtered.map(({ tool }) => {
								const chosen = selection.includes(tool.id);
								return (
									<button
										type="button"
										key={tool.id}
										className="sm-row"
										aria-pressed={chosen}
										onClick={() => toggle(tool.id)}
									>
										<ToolRow
											tool={tool}
											endpoint={endpoint}
											inventory={inventory}
										/>
										<span className="sm-box">
											{chosen && <Check size={16} strokeWidth={3} />}
										</span>
									</button>
								);
							})
						: places.map((place) => (
								<button
									type="button"
									className="sm-row sm-option"
									key={place.key}
									aria-pressed={destination?.key === place.key}
									onClick={() => {
										pick(place);
										close();
									}}
								>
									<PlaceIcon target={place} />
									<span>{place.title}</span>
									{destination?.key === place.key && <Check size={20} />}
								</button>
							))}
					{!(tools ? filtered.length : places.length) && (
						<p className="sm-nothing">
							Nekas nav atrasts. Mainiet meklējamo tekstu.
						</p>
					)}
				</div>
				{tools && (
					<button className="sb-move-primary" type="button" onClick={close}>
						Gatavs ({selection.length})<Check size={19} />
					</button>
				)}
			</div>
		</dialog>
	);
}

export function MoveForm({ inventory }: { inventory: MoveInventory }) {
	const endpoint = `/api/sites/${encodeURIComponent(inventory.site.id)}/sbstomme/tools`;
	const camera = useRef<HTMLInputElement>(null);
	const gallery = useRef<HTMLInputElement>(null);
	const busy = useRef(false);
	const [selection, setSelection] = useState<string[]>([]);
	const [destination, setDestination] = useState<Destination | null>(null);
	const [picker, setPicker] = useState<"tools" | "destination" | null>(null);
	const [scanning, setScanning] = useState("");
	const [notice, setNotice] = useState("");
	const [error, setError] = useState("");
	const [reload, setReload] = useState(false);
	const [saving, setSaving] = useState(false);
	const [done, setDone] = useState<number | null>(null);
	const byId = useMemo(
		() => new Map(inventory.tools.map((t) => [t.id, t])),
		[inventory.tools],
	);
	const selected = selection.flatMap((id) => byId.get(id) ?? []);
	const request = destination && moveRequest(selected, destination);
	const count = request?.tools.length ?? selected.length;

	function toggle(id: string) {
		setError("");
		setNotice("");
		setSelection((ids) =>
			ids.includes(id) ? ids.filter((i) => i !== id) : [...ids, id],
		);
	}

	async function read(input: HTMLInputElement) {
		const files = Array.from(input.files ?? []);
		input.value = "";
		if (!files.length || busy.current) return;
		setNotice("");
		if (files.length > photoBatchLimit) {
			setNotice(`Vienlaikus izvēlieties ne vairāk kā ${photoBatchLimit} foto.`);
			return;
		}
		busy.current = true;
		const notes: string[] = [];
		const seen = new Set(selection);
		try {
			for (const [index, file] of files.entries()) {
				setScanning(`Nolasa foto ${index + 1} / ${files.length}`);
				try {
					const serials = await scanPhoto(endpoint, file);
					const { matched, unresolved } = resolveScans(
						serials,
						inventory.tools,
					);
					if (!matched.length && !unresolved.length)
						notes.push(
							"Numurs nav salasāms. Meklējiet manuāli vai fotografējiet vēlreiz.",
						);
					if (unresolved.length)
						notes.push(`Pārbaudiet manuāli: ${unresolved.join(", ")}.`);
					const fresh = matched.filter((id) => !seen.has(id));
					if (fresh.length !== matched.length)
						notes.push("Instruments jau atlasīts.");
					for (const id of fresh) seen.add(id);
					if (fresh.length)
						setSelection((ids) => [...new Set([...ids, ...fresh])]);
				} catch (reason) {
					notes.push(
						reason instanceof Error
							? reason.message
							: "Neizdevās nolasīt foto.",
					);
					if (reason instanceof MoveConflict) {
						setReload(true);
						break;
					}
				}
			}
			setNotice([...new Set(notes)].join(" "));
		} finally {
			setScanning("");
			busy.current = false;
		}
	}

	async function save() {
		if (!request || !count || busy.current || reload || done !== null) return;
		busy.current = true;
		setSaving(true);
		setError("");
		try {
			setDone(await submitMove(endpoint, request));
		} catch (reason) {
			setError(
				reason instanceof Error
					? reason.message
					: "Neizdevās pārvietot instrumentus.",
			);
			if (reason instanceof MoveConflict) setReload(true);
		} finally {
			busy.current = false;
			setSaving(false);
		}
	}

	return (
		<main className="sb-move" lang="lv">
			<header className="sm-top">
				<img width="44" height="38" alt="" src="/sb-stomme-logo.png" />
				<strong>SB STOMME</strong>
				<span className="sm-context">
					<Building2 size={15} />
					{inventory.site.name}
				</span>
			</header>
			{done !== null ? (
				<section className="sm-complete" aria-live="polite">
					<CircleCheck size={50} strokeWidth={1.7} />
					<h1>
						{done ? "Pārvietošana pabeigta" : "Instrumenti jau ir galamērķī"}
					</h1>
					<p>
						{destination?.title} · {done} pārvietoti
					</p>
					<button
						type="button"
						className="sb-move-primary"
						onClick={() => window.location.reload()}
					>
						Pārvietot vēl
					</button>
					<a
						className="sm-whatsapp"
						href="https://wa.me/37127445304"
						referrerPolicy="no-referrer"
					>
						<ArrowLeft size={19} aria-hidden="true" />
						Atpakaļ uz WhatsApp
					</a>
				</section>
			) : (
				<>
					<section className="sm-main">
						<h1>Pārvietot instrumentus</h1>
						<div className="sm-capture">
							<button
								type="button"
								className="sm-camera"
								disabled={!!scanning || saving}
								onClick={() => camera.current?.click()}
							>
								{scanning ? (
									<LoaderCircle className="sm-spin" size={21} />
								) : (
									<Camera size={21} />
								)}
								{scanning || "Fotografēt etiķeti"}
							</button>
							<button
								type="button"
								className="sm-gallery"
								disabled={!!scanning || saving}
								onClick={() => gallery.current?.click()}
								aria-label="Izvēlēties foto no galerijas"
								title="Izvēlēties foto no galerijas"
							>
								<ImagePlus size={22} />
							</button>
						</div>
						<input
							type="file"
							hidden
							ref={camera}
							aria-label="Fotografēt instrumenta etiķeti"
							accept="image/*"
							capture="environment"
							onChange={(e) => read(e.currentTarget)}
						/>
						<input
							type="file"
							hidden
							ref={gallery}
							aria-label="Instrumentu foto"
							accept="image/*"
							multiple
							onChange={(e) => read(e.currentTarget)}
						/>
						<button
							type="button"
							className="sm-field sm-search"
							disabled={saving}
							onClick={() => setPicker("tools")}
							aria-haspopup="dialog"
						>
							<Search size={20} />
							<span>Meklēt instrumentu</span>
							<ChevronDown size={18} />
						</button>
						{notice && <output className="sm-note">{notice}</output>}
						<div className="sm-line sm-heading">
							<h2>Atlasītie instrumenti</h2>
							<span className="sm-count" aria-live="polite">
								{selection.length}
							</span>
							{selection.length > 0 && (
								<button
									type="button"
									className="sm-clear"
									disabled={saving}
									onClick={() => {
										setSelection([]);
										setNotice("");
										setError("");
									}}
								>
									Notīrīt
								</button>
							)}
						</div>
						{selected.length === 0 ? (
							<div className="sm-empty">
								<PackageOpen size={31} strokeWidth={1.6} />
								<span>
									Fotografējiet etiķeti vai meklējiet pēc nosaukuma, modeļa vai
									sērijas numura.
								</span>
							</div>
						) : (
							selected.map((t) => (
								<div className="sm-row" key={t.id}>
									<ToolRow
										tool={t}
										inventory={inventory}
										endpoint={endpoint}
										same={locationFilterKey(t) === destination?.key}
									/>
									<button
										type="button"
										className="sm-icon"
										disabled={saving}
										aria-label={`Noņemt ${t.name} ${t.serialNumber ?? ""}`}
										onClick={() => toggle(t.id)}
									>
										<X size={18} />
									</button>
								</div>
							))
						)}
					</section>
					<footer className="sm-bottom">
						<h2>Pārvietot uz</h2>
						<button
							type="button"
							className="sm-field"
							aria-haspopup="dialog"
							disabled={saving}
							onClick={() => {
								setPicker("destination");
								setError("");
							}}
						>
							<PlaceIcon target={destination} />
							<span>{destination?.title ?? "Izvēlēties vietu"}</span>
							<ChevronDown size={18} />
						</button>
						{error && (
							<p className="sm-error" role="alert">
								{error}
							</p>
						)}
						{reload ? (
							<button
								className="sb-move-primary"
								type="button"
								onClick={() => window.location.reload()}
							>
								Atjaunot sarakstu
							</button>
						) : (
							<button
								type="button"
								className="sb-move-primary"
								disabled={!destination || !count || saving || !!scanning}
								onClick={save}
							>
								{saving
									? "Pārvieto…"
									: !count && selection.length
										? "Jau galamērķī"
										: `Pārvietot${count ? ` (${count})` : ""}`}
								{saving ? (
									<LoaderCircle className="sm-spin" size={20} />
								) : (
									<ArrowRight size={20} />
								)}
							</button>
						)}
					</footer>
					{picker && (
						<Picker
							mode={picker}
							inventory={inventory}
							endpoint={endpoint}
							selection={selection}
							toggle={toggle}
							destination={destination}
							pick={setDestination}
							close={() => setPicker(null)}
						/>
					)}
				</>
			)}
		</main>
	);
}
