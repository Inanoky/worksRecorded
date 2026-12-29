"use client";

import { Download, Loader2 } from "lucide-react";
import { type FormEvent, useEffect, useId, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import {
	Table,
	TableBody,
	TableCell,
	TableHead,
	TableHeader,
	TableRow,
} from "@/components/ui/table";
import {
	type ClientProgressPreview,
	clientProgressHref,
	clientProgressRange,
	clientProgressSelection,
} from "./client-progress-report";
import { inspectionToday } from "./inspection-fields";

const dayFormat = new Intl.DateTimeFormat("lv-LV", {
	day: "2-digit",
	month: "2-digit",
	year: "numeric",
	timeZone: "UTC",
});
const amountFormat = new Intl.NumberFormat("lv-LV", {
	maximumFractionDigits: 6,
});
const hoursFormat = new Intl.NumberFormat("lv-LV", {
	maximumFractionDigits: 2,
});

function dayLabel(date: string) {
	return dayFormat.format(new Date(`${date}T00:00:00.000Z`));
}

function quantityLabel(amount: number | null, unit: string) {
	return amount === null
		? "—"
		: [amountFormat.format(amount), unit].filter(Boolean).join(" ");
}

function ClientProgressPreviewTable({
	days,
}: {
	days: ClientProgressPreview["days"];
}) {
	return (
		<div className="overflow-hidden rounded-md border">
			<Table aria-label="Izpildes priekšskatījums" className="min-w-[36rem]">
				<TableHeader className="bg-muted/50">
					<TableRow>
						<TableHead scope="col">Datums</TableHead>
						<TableHead scope="col">Darbs</TableHead>
						<TableHead scope="col" className="text-right">
							Plāns
						</TableHead>
						<TableHead scope="col" className="text-right">
							Izpilde
						</TableHead>
						<TableHead scope="col" className="text-right">
							Stundas
						</TableHead>
						<TableHead scope="col" className="text-right">
							Darbinieki
						</TableHead>
					</TableRow>
				</TableHeader>
				<TableBody>
					{days.flatMap(({ date, employed, rows }) =>
						rows.map((row, index) => (
							<TableRow key={`${date}:${row.id}`}>
								{index === 0 && (
									<TableCell
										rowSpan={rows.length}
										className="align-top font-medium"
									>
										<time dateTime={date}>{dayLabel(date)}</time>
									</TableCell>
								)}
								<TableCell className="min-w-40 whitespace-normal wrap-anywhere">
									{row.work || "—"}
								</TableCell>
								<TableCell className="text-right tabular-nums">
									{quantityLabel(row.plannedQuantity, row.unit)}
								</TableCell>
								<TableCell className="text-right tabular-nums">
									{quantityLabel(row.actualQuantity, row.unit)}
								</TableCell>
								<TableCell className="text-right tabular-nums">
									{row.hours === null ? "—" : hoursFormat.format(row.hours)}
								</TableCell>
								{index === 0 && (
									<TableCell
										rowSpan={rows.length}
										className="text-right align-top tabular-nums"
									>
										{employed ?? "—"}
									</TableCell>
								)}
							</TableRow>
						)),
					)}
				</TableBody>
			</Table>
		</div>
	);
}

export function SbStommeClientProgressReport({ siteId }: { siteId: string }) {
	const dateId = useId();
	const request = useRef<AbortController | null>(null);
	const [date, setDate] = useState(inspectionToday);
	const [preview, setPreview] = useState<ClientProgressPreview | null>(null);
	const [loading, setLoading] = useState(false);
	const [failed, setFailed] = useState(false);
	const selection = clientProgressSelection.safeParse({ mode: "week", date });
	const week =
		preview?.range ??
		(selection.success ? clientProgressRange(selection.data) : null);
	const days = preview?.days ?? [];
	const weekHasData = days.length > 0;
	const dayHasData = days.some((day) => day.date === date);

	useEffect(() => () => request.current?.abort(), []);

	function changeDate(value: string) {
		request.current?.abort();
		request.current = null;
		setDate(value);
		setLoading(false);
		setFailed(false);
		setPreview(null);
	}

	async function loadPreview(event: FormEvent<HTMLFormElement>) {
		event.preventDefault();
		if (!selection.success || request.current) return;
		const controller = new AbortController();
		request.current = controller;
		setLoading(true);
		setFailed(false);
		try {
			const response = await fetch(
				clientProgressHref(siteId, selection.data, "preview"),
				{ cache: "no-store", signal: controller.signal },
			);
			if (!response.ok) throw new Error("Neizdevās ielādēt izpildes datus.");
			const data: ClientProgressPreview = await response.json();
			if (!controller.signal.aborted) setPreview(data);
		} catch {
			if (!controller.signal.aborted) {
				setFailed(true);
				setPreview(null);
			}
		} finally {
			if (request.current === controller) {
				request.current = null;
				if (!controller.signal.aborted) setLoading(false);
			}
		}
	}

	return (
		<section className="space-y-5 px-4 py-6 sm:px-6">
			<header className="border-b pb-5">
				<h1 className="text-2xl font-semibold tracking-tight">
					Klienta izpildes atskaite
				</h1>
			</header>
			<form className="flex flex-wrap items-end gap-3" onSubmit={loadPreview}>
				<div className="grid gap-1.5">
					<label className="text-sm font-medium" htmlFor={dateId}>
						Atskaites datums
					</label>
					<Input
						id={dateId}
						type="date"
						value={date}
						onChange={(event) => changeDate(event.target.value)}
					/>
				</div>
				<Button
					type="submit"
					disabled={!selection.success}
					aria-disabled={loading || undefined}
				>
					{loading && <Loader2 aria-hidden="true" className="animate-spin" />}
					Ielādēt datus
				</Button>
				{(
					[
						["day", "Dienas Excel", dayHasData],
						["week", "Nedēļas Excel", weekHasData],
					] as const
				).map(([mode, label, hasData]) =>
					selection.success && hasData && !loading ? (
						<Button key={mode} asChild variant="outline">
							<a href={clientProgressHref(siteId, { mode, date })} download>
								<Download aria-hidden="true" /> {label}
							</a>
						</Button>
					) : (
						<Button key={mode} type="button" variant="outline" disabled>
							<Download aria-hidden="true" /> {label}
						</Button>
					),
				)}
			</form>
			{week && (
				<p className="text-sm text-muted-foreground">
					{week.week}. nedēļa ({dayLabel(week.from)}–{dayLabel(week.through)})
				</p>
			)}
			{loading && <output className="sr-only">Ielādē izpildes datus…</output>}
			{loading && !preview && (
				<div aria-hidden="true" className="space-y-2 rounded-md border p-3">
					<Skeleton className="h-8 w-full" />
					<Skeleton className="h-8 w-full" />
				</div>
			)}
			{failed && (
				<p role="alert" className="text-sm text-destructive">
					Neizdevās ielādēt izpildes datus.
				</p>
			)}
			{preview && (
				<div aria-busy={loading} className="space-y-2">
					{!dayHasData && (
						<output className="block text-sm text-muted-foreground">
							{weekHasData
								? "Izvēlētajā dienā nav atskaites datu."
								: "Šajā nedēļā nav atskaites datu."}
						</output>
					)}
					{weekHasData && <ClientProgressPreviewTable days={days} />}
				</div>
			)}
		</section>
	);
}
