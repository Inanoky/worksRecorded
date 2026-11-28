"use client";

import { Pencil } from "lucide-react";
import { useId, useRef, useState } from "react";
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
import { getVisualPlanProgress, saveVisualPlanProgress } from "./actions";
import {
	type VisualPlanProgress,
	type VisualPlanProgressEntry,
	visualPlanDisplayPercent,
} from "./planning-model";

export function VisualPlanningProgress({
	siteId,
	planId,
	work,
	today,
	progress,
	readOnly,
	onClose,
	onCloseAutoFocus,
	onPlanDetails,
	onSaved,
}: {
	siteId: string;
	planId: string;
	work: string;
	today: string;
	progress: VisualPlanProgress;
	readOnly: boolean;
	onClose: () => void;
	onCloseAutoFocus: (event: Event) => void;
	onPlanDetails: () => void;
	onSaved: (entries: VisualPlanProgressEntry[], today: string) => void;
}) {
	const id = useId();
	const percentInput = useRef<HTMLInputElement>(null);
	const [date, setDate] = useState(today);
	const [percent, setPercent] = useState<string | null>(null);
	const [editing, setEditing] = useState<VisualPlanProgressEntry | null>(null);
	const [history, setHistory] = useState<VisualPlanProgressEntry[] | null>(
		null,
	);
	const [showHistory, setShowHistory] = useState(false);
	const [loading, setLoading] = useState(false);
	const [saving, setSaving] = useState(false);
	const [error, setError] = useState<string | null>(null);
	const latest = progress.manualUpdate;
	const inputPercent =
		percent ?? String(visualPlanDisplayPercent(progress.progressPercent) ?? "");
	const numericPercent = Number(inputPercent);
	const validPercent =
		!!inputPercent &&
		Number.isInteger(numericPercent) &&
		numericPercent >= 0 &&
		numericPercent <= 100;
	const canSave =
		!saving && !loading && dateSchema.safeParse(date).success && date <= today;

	async function toggleHistory() {
		setShowHistory(!showHistory);
		if (showHistory) return;
		setLoading(true);
		setError(null);
		try {
			const result = await getVisualPlanProgress({ siteId, planId });
			if (result.ok) setHistory(result.entries);
			else setError(result.error);
		} catch {
			setError("Neizdevās ielādēt izpildes vēsturi.");
		} finally {
			setLoading(false);
		}
	}

	function resetEditor(date: string) {
		setEditing(null);
		setDate(date);
		setPercent(null);
	}

	async function save() {
		if (!canSave || !validPercent || readOnly) return;
		const entry =
			editing ??
			history?.find((item) => item.date === date) ??
			(latest?.date === date ? latest : null);
		setSaving(true);
		setError(null);
		try {
			const result = await saveVisualPlanProgress({
				siteId,
				planId,
				date,
				percent: numericPercent,
				...(entry ? { entry: { id: entry.id, version: entry.version } } : {}),
			});
			if (!result.ok) {
				setError(result.error);
				return;
			}
			onSaved(result.entries, result.today);
		} catch {
			setError("Neizdevās saglabāt izpildi.");
		} finally {
			setSaving(false);
		}
	}

	return (
		<Dialog
			open
			onOpenChange={(open) => {
				if (!open && !saving) onClose();
			}}
		>
			<DialogContent
				className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-sm"
				onCloseAutoFocus={onCloseAutoFocus}
				onOpenAutoFocus={(event) => {
					if (!percentInput.current) return;
					event.preventDefault();
					percentInput.current.focus();
				}}
				showCloseButton={!saving}
			>
				<DialogHeader className="pr-6">
					<DialogTitle>Izpildes progress</DialogTitle>
					<DialogDescription>{work}</DialogDescription>
				</DialogHeader>
				{!readOnly && (
					<form
						className="space-y-4"
						onSubmit={(event) => {
							event.preventDefault();
							void save();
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
									disabled={saving}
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
									value={inputPercent}
									disabled={saving}
									onChange={(event) => setPercent(event.target.value)}
								/>
							</div>
						</div>
						<div className="flex flex-wrap justify-end gap-2">
							<Button
								type="submit"
								size="sm"
								disabled={!canSave || !validPercent}
							>
								Saglabāt
							</Button>
							{editing && (
								<Button
									type="button"
									size="sm"
									variant="ghost"
									disabled={saving}
									onClick={() => resetEditor(today)}
								>
									Atcelt labojumu
								</Button>
							)}
						</div>
					</form>
				)}
				<div className="flex flex-wrap justify-between gap-3 border-t pt-3">
					<button
						type="button"
						aria-expanded={showHistory}
						aria-controls={`${id}-history`}
						className="rounded-sm text-sm text-muted-foreground underline-offset-4 hover:underline focus-visible:outline-ring"
						disabled={loading || saving}
						onClick={() => void toggleHistory()}
					>
						Izpildes vēsture
					</button>
					<button
						type="button"
						className="rounded-sm text-sm text-muted-foreground underline-offset-4 hover:underline focus-visible:outline-ring"
						disabled={saving}
						onClick={onPlanDetails}
					>
						Plāna detaļas
					</button>
				</div>
				<div id={`${id}-history`} hidden={!showHistory}>
					{showHistory &&
						(loading ? (
							<output className="text-sm text-muted-foreground">
								Ielādē vēsturi…
							</output>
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
												disabled={saving}
												aria-label={`Labot izpildi ${entry.date}`}
												onClick={() => {
													setEditing(entry);
													setDate(entry.date);
													setPercent(String(entry.percent));
													setError(null);
												}}
											>
												<Pencil aria-hidden="true" />
											</Button>
										)}
									</li>
								))}
							</ul>
						) : (
							history && (
								<p className="text-sm text-muted-foreground">
									Izpildes ierakstu vēl nav.
								</p>
							)
						))}
				</div>
				{error && (
					<p role="alert" className="text-sm text-destructive">
						{error}
					</p>
				)}
			</DialogContent>
		</Dialog>
	);
}
