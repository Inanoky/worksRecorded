import {
	ChevronLeft,
	ChevronRight,
	Download,
	ImageOff,
	Search,
} from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { dateLabel } from "./project";
import type { LocalData } from "./store";

const day = new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Riga" });
export function OzoluGallery({
	data,
	active,
}: {
	data: LocalData;
	active: boolean;
}) {
	const [selected, setSelected] = useState<string | null>(null);
	const [query, setQuery] = useState("");
	const [location, setLocation] = useState("");
	const [date, setDate] = useState("");
	const records = new Map<string, string>(
		data.snapshot.diary.rows.map((row: { id: string; Works: string }) => [
			row.id,
			row.Works,
		]),
	);
	const photos = data.photos
		.flatMap((photo) => {
			const url = photo.fileUrl || photo.URL;
			if (!url) return [];
			const taken = new Date(photo.Date ?? photo.createdAt);
			return [
				{
					id: String(photo.id),
					url: String(url),
					work: records.get(photo.diaryRecordId) ?? "",
					location: String(photo.Location ?? ""),
					description: String(photo.Comment ?? "").replace(
						/^Ilustratīvs foto · /,
						"",
					),
					day: Number.isFinite(+taken) ? day.format(taken) : "",
					time: +taken,
				},
			];
		})
		.sort((a, b) => b.time - a.time);
	const locations = [
		...new Set(photos.map((p) => p.location).filter(Boolean)),
	].sort();
	const match = query.trim().toLocaleLowerCase("lv");
	const filtered = photos.filter(
		(p) =>
			(!location || p.location === location) &&
			(!date || p.day === date) &&
			[p.work, p.location, p.description]
				.join(" ")
				.toLocaleLowerCase("lv")
				.includes(match),
	);
	const days = new Map<string, typeof photos>();
	for (const p of filtered) {
		const list = days.get(p.day) ?? [];
		list.push(p);
		days.set(p.day, list);
	}
	const index = filtered.findIndex((p) => p.id === selected);
	const photo = filtered[index];
	function advance(delta: number) {
		setSelected(
			filtered[(index + delta + filtered.length) % filtered.length].id,
		);
	}
	return (
		<div className="mx-auto max-w-7xl space-y-5">
			<div className="flex flex-wrap items-baseline gap-3">
				<h1 className="text-2xl font-semibold tracking-tight">Galerija</h1>
				<span aria-live="polite" className="text-sm text-muted-foreground">
					{filtered.length} no {photos.length} fotoattēliem
				</span>
			</div>
			<div className="flex flex-wrap items-center gap-2">
				<div className="relative min-w-0 flex-1 basis-56">
					<Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
					<Input
						type="search"
						className="pl-9"
						aria-label="Meklēt fotoattēlus"
						placeholder="Darbs, vieta vai apraksts…"
						value={query}
						onChange={(e) => setQuery(e.target.value)}
					/>
				</div>
				<select
					aria-label="Atrašanās vieta"
					className="h-9 max-w-full rounded-md border bg-background px-2 text-sm"
					value={location}
					onChange={(e) => setLocation(e.target.value)}
				>
					<option value="">Visas lokācijas</option>
					{locations.map((loc) => (
						<option key={loc} value={loc}>
							{loc}
						</option>
					))}
				</select>
				<Input
					type="date"
					aria-label="Fotoattēla datums"
					className="w-auto max-w-full"
					value={date}
					onChange={(e) => setDate(e.target.value)}
				/>
				<Button
					variant="ghost"
					disabled={!query && !location && !date}
					onClick={() => {
						setDate("");
						setLocation("");
						setQuery("");
					}}
				>
					Notīrīt filtrus
				</Button>
			</div>
			{!filtered.length && (
				<div className="grid justify-items-center gap-3 rounded-lg border p-10 text-sm text-muted-foreground">
					<ImageOff />
					Fotoattēli nav atrasti.
				</div>
			)}
			{Array.from(days, ([key, items]) => (
				<section key={key} className="space-y-3">
					<h2 className="text-sm font-semibold">
						{key ? dateLabel(key) : "Bez datuma"}{" "}
						<span className="ml-1 font-normal text-muted-foreground">
							({items.length})
						</span>
					</h2>
					<div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-4">
						{items.map((p) => (
							<button
								type="button"
								className="group min-w-0 overflow-hidden rounded-lg border bg-background text-left transition-shadow hover:shadow-md"
								key={p.id}
								onClick={() => setSelected(p.id)}
							>
								<div className="aspect-[4/3] overflow-hidden bg-muted">
									<img
										alt={p.description || p.work || "Objekta fotoattēls"}
										loading="lazy"
										decoding="async"
										className="size-full object-cover transition-transform group-hover:scale-105"
										src={p.url}
									/>
								</div>
								<div className="p-3">
									<p className="truncate text-sm font-medium">
										{p.work || p.description || "Būvdarbi"}
									</p>
									<p className="mt-1 truncate text-xs text-muted-foreground">
										{p.location || "—"}
									</p>
								</div>
							</button>
						))}
					</div>
				</section>
			))}
			{active && photo && (
				<Dialog
					open
					onOpenChange={(v) => {
						if (!v) setSelected(null);
					}}
				>
					<DialogContent
						className="max-h-[95dvh] gap-3 overflow-y-auto p-4 sm:max-w-5xl"
						onKeyDown={(e) => {
							if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
								e.preventDefault();
								advance(e.key === "ArrowLeft" ? -1 : 1);
							}
						}}
					>
						<DialogTitle className="pr-10">
							{photo.work || "Objekta fotoattēls"}
						</DialogTitle>
						<div className="relative flex h-[55dvh] items-center justify-center overflow-hidden rounded-md bg-black sm:h-[65dvh]">
							<img
								src={photo.url}
								alt={photo.description || photo.work}
								className="size-full object-contain"
							/>
							{filtered.length > 1 && (
								<>
									<Button
										variant="secondary"
										size="icon"
										className="absolute left-2"
										aria-label="Iepriekšējais fotoattēls"
										onClick={() => advance(-1)}
									>
										<ChevronLeft />
									</Button>
									<Button
										variant="secondary"
										size="icon"
										className="absolute right-2"
										aria-label="Nākamais fotoattēls"
										onClick={() => advance(1)}
									>
										<ChevronRight />
									</Button>
								</>
							)}
						</div>
						<div className="flex flex-wrap items-start justify-between gap-2">
							<DialogDescription className="min-w-0 flex-1 basis-64 break-words">
								<span className="mb-1 block font-medium text-foreground">
									{[
										photo.day && dateLabel(photo.day),
										photo.location,
										`${index + 1} / ${filtered.length}`,
									]
										.filter(Boolean)
										.join(" · ")}
								</span>
								{photo.description}
							</DialogDescription>
							<Button asChild size="sm" variant="outline">
								<a download href={photo.url}>
									<Download />
									Lejupielādēt
								</a>
							</Button>
						</div>
					</DialogContent>
				</Dialog>
			)}
		</div>
	);
}
