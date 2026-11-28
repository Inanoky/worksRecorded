"use client";

import { Pencil } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogHeader,
	DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { dateSchema } from "@/flows/default-construction/planner/model";
import { getVisualPlanProgress } from "./actions";
import {
	type VisualPlanProgressChange,
	type VisualPlanProgressEntry,
	visualPlanDisplayPercent,
} from "./planning-model";

export function VisualPlanningProgress({
	work,
	today,
	progressPercent,
	entry,
	onClose,
	onCloseAutoFocus,
	onSave,
}: {
	work: string;
	today: string;
	progressPercent: number | null;
	entry?: VisualPlanProgressEntry;
	onClose: () => void;
	onCloseAutoFocus: (event: Event) => void;
	onSave: (change: VisualPlanProgressChange) => void;
}) {
	const id = useId();
	const percentInput = useRef<HTMLInputElement>(null);
	const [date, setDate] = useState(entry?.date ?? today);
	const [percent, setPercent] = useState(
		String(entry?.percent ?? visualPlanDisplayPercent(progressPercent) ?? ""),
	);
	const numericPercent = Number(percent);
	const canSave =
		percent !== "" &&
		Number.isInteger(numericPercent) &&
		numericPercent >= 0 &&
		numericPercent <= 100 &&
		dateSchema.safeParse(date).success &&
		date <= today;

	return (
		<Dialog
			open
			onOpenChange={(open) => {
				if (!open) onClose();
			}}
		>
			<DialogContent
				className="sm:max-w-sm"
				onCloseAutoFocus={onCloseAutoFocus}
				onOpenAutoFocus={(event) => {
					event.preventDefault();
					percentInput.current?.focus();
				}}
			>
				<DialogHeader className="pr-6">
					<DialogTitle>Izpildes progress</DialogTitle>
					<DialogDescription>{work}</DialogDescription>
				</DialogHeader>
				<form
					className="space-y-4"
					onSubmit={(event) => {
						event.preventDefault();
						if (!canSave) return;
						onSave({
							date,
							percent: numericPercent,
							...(entry
								? { entry: { id: entry.id, version: entry.version } }
								: {}),
						});
					}}
				>
					<div className="grid grid-cols-[minmax(0,1fr)_5rem] gap-2">
						<div className="min-w-0 space-y-1">
							<Label htmlFor={`${id}-date`}>Izpildes datums</Label>
							<Input
								id={`${id}-date`}
								type="date"
								value={date}
								max={today}
								onChange={(event) => setDate(event.target.value)}
							/>
						</div>
						<div className="space-y-1">
							<Label htmlFor={`${id}-percent`}>Izpilde %</Label>
							<Input
								id={`${id}-percent`}
								ref={percentInput}
								type="number"
								min={0}
								max={100}
								step={1}
								value={percent}
								onChange={(event) => setPercent(event.target.value)}
							/>
						</div>
					</div>
					<div className="flex justify-end">
						<Button type="submit" size="sm" disabled={!canSave}>
							Saglabāt
						</Button>
					</div>
				</form>
			</DialogContent>
		</Dialog>
	);
}

export function VisualPlanningProgressHistory({
	siteId,
	planId,
	readOnly,
	pending,
	onEdit,
}: {
	siteId: string;
	planId: string;
	readOnly: boolean;
	pending: boolean;
	onEdit: (
		entry: VisualPlanProgressEntry,
		entries: VisualPlanProgressEntry[],
		trigger: HTMLButtonElement,
	) => void;
}) {
	const id = useId();
	const [open, setOpen] = useState(false);
	const [history, setHistory] = useState<VisualPlanProgressEntry[] | null>(
		null,
	);
	const [error, setError] = useState<string | null>(null);
	useEffect(() => {
		if (!open || pending) return;
		let active = true;
		getVisualPlanProgress({ siteId, planId })
			.then((result) => {
				if (!active) return;
				if (result.ok) {
					setHistory(result.entries);
					setError(null);
				} else setError(result.error);
			})
			.catch(() => {
				if (active) setError("Neizdevās ielādēt izpildes vēsturi.");
			});
		return () => {
			active = false;
		};
	}, [open, pending, planId, siteId]);

	return (
		<section className="space-y-2">
			<button
				type="button"
				aria-expanded={open}
				aria-controls={id}
				className="rounded-sm text-sm text-muted-foreground underline-offset-4 hover:underline focus-visible:outline-ring"
				onClick={() => {
					if (!open) {
						setHistory(null);
						setError(null);
					}
					setOpen(!open);
				}}
			>
				Izpildes vēsture
			</button>
			<div id={id} hidden={!open} aria-busy={pending}>
				{open &&
					(error ? (
						<p role="alert" className="text-sm text-destructive">
							{error}
						</p>
					) : history?.length ? (
						<ul className="divide-y text-sm">
							{history.map((entry) => (
								<li
									key={entry.id}
									className="flex min-h-8 items-center gap-3 tabular-nums"
								>
									<time dateTime={entry.date}>
										{entry.date.split("-").reverse().join(".")}
									</time>
									<span className="ml-auto">{entry.percent}%</span>
									{!readOnly && (
										<Button
											type="button"
											size="icon"
											className="size-8"
											variant="ghost"
											disabled={pending}
											aria-label={`Labot izpildi ${entry.date}`}
											onClick={(event) =>
												onEdit(entry, history, event.currentTarget)
											}
										>
											<Pencil aria-hidden="true" />
										</Button>
									)}
								</li>
							))}
						</ul>
					) : history ? (
						<p className="text-sm text-muted-foreground">
							Izpildes ierakstu vēl nav.
						</p>
					) : (
						<output className="text-sm text-muted-foreground">
							Ielādē vēsturi…
						</output>
					))}
			</div>
		</section>
	);
}
