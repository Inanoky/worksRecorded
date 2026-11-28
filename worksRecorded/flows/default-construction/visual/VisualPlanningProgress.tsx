"use client";

import { Check, Pencil } from "lucide-react";
import { type KeyboardEvent, useId, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { dateSchema } from "@/flows/default-construction/planner/model";
import { getVisualPlanProgress, saveVisualPlanProgress } from "./actions";
import type {
	VisualPlanProgress,
	VisualPlanProgressEntry,
} from "./planning-model";

export function VisualPlanningProgress({
	siteId,
	planId,
	today,
	progress,
	readOnly,
	disabled,
	onSaved,
}: {
	siteId: string;
	planId: string;
	today: string;
	progress: VisualPlanProgress;
	readOnly: boolean;
	disabled: boolean;
	onSaved: (entry: VisualPlanProgressEntry, today: string) => void;
}) {
	const id = useId();
	const [date, setDate] = useState(today);
	const [percent, setPercent] = useState<string | null>(null);
	const [editing, setEditing] = useState<VisualPlanProgressEntry | null>(null);
	const [history, setHistory] = useState<VisualPlanProgressEntry[] | null>(
		null,
	);
	const [showHistory, setShowHistory] = useState(false);
	const [loading, setLoading] = useState(false);
	const [saving, setSaving] = useState(false);
	const [feedback, setFeedback] = useState<{
		error: boolean;
		text: string;
	} | null>(null);
	const latest = progress.manualUpdate;
	const currentPercent =
		progress.progressPercent === null
			? ""
			: String(
					Math.min(100, Math.max(0, Math.round(progress.progressPercent))),
				);
	const inputPercent = percent ?? currentPercent;
	const numericPercent = Number(inputPercent);
	const validPercent =
		!!inputPercent &&
		Number.isInteger(numericPercent) &&
		numericPercent >= 0 &&
		numericPercent <= 100;
	const canSave =
		!saving &&
		!loading &&
		!disabled &&
		dateSchema.safeParse(date).success &&
		date <= today;

	async function toggleHistory() {
		setShowHistory(!showHistory);
		if (showHistory) return;
		setLoading(true);
		setFeedback(null);
		try {
			const result = await getVisualPlanProgress({ siteId, planId });
			if (result.ok) setHistory(result.entries);
			else setFeedback({ error: true, text: result.error });
		} catch {
			setFeedback({ error: true, text: "Neizdevās ielādēt izpildes vēsturi." });
		} finally {
			setLoading(false);
		}
	}

	function resetEditor(date: string) {
		setEditing(null);
		setDate(date);
		setPercent(null);
	}

	async function save(value: number) {
		if (!canSave || readOnly) return;
		const entry =
			editing ??
			history?.find((item) => item.date === date) ??
			(latest?.date === date ? latest : null);
		setSaving(true);
		setFeedback(null);
		try {
			const result = await saveVisualPlanProgress({
				siteId,
				planId,
				date,
				percent: value,
				...(entry ? { entry: { id: entry.id, version: entry.version } } : {}),
			});
			if (!result.ok) {
				setFeedback({ error: true, text: result.error });
				return;
			}
			setHistory(result.entries);
			onSaved(result.entries[0], result.today);
			resetEditor(result.today);
			setFeedback({ error: false, text: "Izpilde saglabāta." });
		} catch {
			setFeedback({ error: true, text: "Neizdevās saglabāt izpildi." });
		} finally {
			setSaving(false);
		}
	}

	function saveOnEnter(event: KeyboardEvent<HTMLInputElement>) {
		if (event.key !== "Enter" || event.nativeEvent.isComposing) return;
		event.preventDefault();
		if (validPercent) void save(numericPercent);
	}

	return (
		<section
			aria-labelledby={`${id}-heading`}
			className="space-y-3 rounded-md border p-3"
		>
			<div className="flex items-center justify-between gap-2">
				<h3 id={`${id}-heading`} className="text-sm font-semibold">
					Izpildes progress
				</h3>
				{currentPercent && (
					<span className="text-sm tabular-nums text-muted-foreground">
						{currentPercent}%
					</span>
				)}
			</div>
			{!readOnly && (
				<>
					<div className="grid grid-cols-[minmax(0,1fr)_5rem] gap-2">
						<div className="min-w-0 space-y-1">
							<Label htmlFor={`${id}-date`}>Izpildes datums</Label>
							<Input
								id={`${id}-date`}
								type="date"
								value={date}
								max={today}
								disabled={disabled || saving}
								onKeyDown={saveOnEnter}
								onChange={(event) => setDate(event.target.value)}
							/>
						</div>
						<div className="space-y-1">
							<Label htmlFor={`${id}-percent`}>Izpilde %</Label>
							<Input
								id={`${id}-percent`}
								type="number"
								min={0}
								max={100}
								step={1}
								value={inputPercent}
								disabled={disabled || saving}
								onKeyDown={saveOnEnter}
								onChange={(event) => setPercent(event.target.value)}
							/>
						</div>
					</div>
					<div className="flex flex-wrap gap-2">
						<Button
							type="button"
							size="sm"
							disabled={!canSave || !validPercent}
							onClick={() => void save(numericPercent)}
						>
							{editing ? "Saglabāt labojumu" : "Saglabāt izpildi"}
						</Button>
						<Button
							type="button"
							size="sm"
							variant="outline"
							disabled={!canSave}
							onClick={() => void save(100)}
						>
							<Check aria-hidden="true" /> Atzīmēt kā pabeigtu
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
				</>
			)}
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
											disabled={disabled || saving}
											aria-label={`Labot izpildi ${entry.date}`}
											onClick={() => {
												setEditing(entry);
												setDate(entry.date);
												setPercent(String(entry.percent));
												setFeedback(null);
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
			{feedback && (
				<p
					role={feedback.error ? "alert" : "status"}
					className={
						feedback.error
							? "text-sm text-destructive"
							: "text-sm text-muted-foreground"
					}
				>
					{feedback.text}
				</p>
			)}
		</section>
	);
}
