"use client";

import { Loader2 } from "lucide-react";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogHeader,
	DialogTitle,
} from "@/components/ui/dialog";
import { formatDiaryRecordId } from "@/lib/site-diary/record-id";
import { getSbStommeDiaryHistory } from "@/server/actions/sbstomme-diary";
import { diaryChangeLabel, diaryChangeValue } from "./diary-change-display";

type History = Awaited<ReturnType<typeof getSbStommeDiaryHistory>>;

const labels = {
	lv: {
		title: "Labojumu vēsture",
		description: "Ieraksta saglabātie labojumi.",
		loading: "Ielādē labojumu vēsturi…",
		failed: "Labojumu vēsturi nevar ielādēt.",
		retry: "Mēģināt vēlreiz",
		empty: "Šim ierakstam nav reģistrētu labojumu.",
		previous: "Pirms",
		next: "Pēc",
		legacy: "Iepriekšējās un jaunās vērtības šim labojumam nav saglabātas.",
		user: "Vadītājs",
		worker: "Darbinieks",
	},
	en: {
		title: "Edit history",
		description: "Saved changes to this record.",
		loading: "Loading edit history…",
		failed: "Could not load edit history.",
		retry: "Try again",
		empty: "No edits have been recorded for this entry.",
		previous: "Before",
		next: "After",
		legacy: "The previous and new values were not recorded for this edit.",
		user: "Manager",
		worker: "Worker",
	},
};

const dateFormats = {
	lv: new Intl.DateTimeFormat("lv-LV", {
		dateStyle: "short",
		timeStyle: "short",
		timeZone: "Europe/Riga",
	}),
	en: new Intl.DateTimeFormat("en-GB", {
		dateStyle: "short",
		timeStyle: "short",
		timeZone: "Europe/Riga",
	}),
};

export function SbStommeDiaryHistory({
	siteId,
	entryId,
	language,
	onClose,
}: {
	siteId: string;
	entryId: string;
	language: "lv" | "en";
	onClose: () => void;
}) {
	const [retry, setRetry] = useState(0);
	const [result, setResult] = useState<{
		siteId: string;
		entryId: string;
		retry: number;
		history: History | null;
	} | null>(null);
	const current =
		result?.siteId === siteId &&
		result.entryId === entryId &&
		result.retry === retry
			? result
			: null;
	const history = current?.history;
	const failed = current?.history === null;
	const t = labels[language];

	useEffect(() => {
		let active = true;
		void getSbStommeDiaryHistory(siteId, entryId).then(
			(data) => {
				if (active) setResult({ siteId, entryId, retry, history: data });
			},
			() => {
				if (active) setResult({ siteId, entryId, retry, history: null });
			},
		);
		return () => {
			active = false;
		};
	}, [siteId, entryId, retry]);

	return (
		<Dialog
			open
			onOpenChange={(open) => {
				if (!open) onClose();
			}}
		>
			<DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-2xl">
				<DialogHeader>
					<DialogTitle>{t.title}</DialogTitle>
					<DialogDescription>
						{history
							? [formatDiaryRecordId(history.diaryNumber), history.work]
									.filter(Boolean)
									.join(" · ")
							: t.description}
					</DialogDescription>
				</DialogHeader>
				{failed ? (
					<div className="space-y-3">
						<p role="alert" className="text-sm text-destructive">
							{t.failed}
						</p>
						<Button
							type="button"
							variant="outline"
							onClick={() => setRetry((current) => current + 1)}
						>
							{t.retry}
						</Button>
					</div>
				) : !history ? (
					<output className="flex items-center gap-2 py-5 text-sm text-muted-foreground">
						<Loader2
							className="size-4 motion-safe:animate-spin"
							aria-hidden="true"
						/>
						{t.loading}
					</output>
				) : history.events.length ? (
					<ol className="space-y-4">
						{history.events.map((event, index) => (
							<li
								key={`${event.at}-${index}`}
								className="overflow-hidden rounded-lg border"
							>
								<div className="flex flex-wrap items-baseline justify-between gap-2 bg-muted/40 px-4 py-3">
									<p className="font-semibold">
										{event.actor.name ?? t[event.actor.kind]}
									</p>
									<time
										dateTime={event.at}
										className="text-xs tabular-nums text-muted-foreground"
									>
										{dateFormats[language].format(new Date(event.at))}
									</time>
								</div>
								{event.hasDetails ? (
									<ul className="divide-y">
										{event.changes.map(({ field, before, after }) => (
											<li key={field} className="space-y-2 px-4 py-3 text-sm">
												<p className="font-medium">
													{diaryChangeLabel(language, field)}
												</p>
												<div className="grid grid-cols-2 gap-3">
													<div className="min-w-0">
														<p className="text-xs text-muted-foreground">
															{t.previous}
														</p>
														<p className="mt-1 whitespace-pre-wrap [overflow-wrap:anywhere] text-muted-foreground">
															{diaryChangeValue(language, field, before)}
														</p>
													</div>
													<div className="min-w-0">
														<p className="text-xs text-muted-foreground">
															{t.next}
														</p>
														<p className="mt-1 whitespace-pre-wrap [overflow-wrap:anywhere]">
															{diaryChangeValue(language, field, after)}
														</p>
													</div>
												</div>
											</li>
										))}
									</ul>
								) : (
									<p className="px-4 py-3 text-sm text-muted-foreground">
										{t.legacy}
									</p>
								)}
							</li>
						))}
					</ol>
				) : (
					<p className="rounded-md border bg-muted/20 p-5 text-sm text-muted-foreground">
						{t.empty}
					</p>
				)}
			</DialogContent>
		</Dialog>
	);
}
