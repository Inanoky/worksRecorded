"use client";

import { Download, Loader2 } from "lucide-react";
import { type FormEvent, useId, useState } from "react";
import { Button } from "@/components/ui/button";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import type { ClientReportLanguage } from "./client-weekly-report";
import { deviationNumber } from "./deviation-copy";
import type { SbStommeDiaryDeviation } from "./deviation-diary-read";

const labels = {
	lv: {
		title: "Eksportēt neatbilstību",
		instruction: "Pārbaudiet tekstu izvēlētajā PDF valodā.",
		language: "PDF valoda",
		description: "Problēmas apraksts",
		proposedFix: "Iespējamais risinājums",
		translate: "Tulkot",
		download: "Lejupielādēt PDF",
		failed: "Neizdevās sagatavot neatbilstības ziņojumu.",
	},
	en: {
		title: "Export deviation",
		instruction: "Review the text in the selected PDF language.",
		language: "PDF language",
		description: "Description",
		proposedFix: "Solution proposal",
		translate: "Translate",
		download: "Download PDF",
		failed: "Could not prepare the deviation report.",
	},
};

export function SbStommeDeviationExportDialog({
	url: exportUrl,
	report,
	language,
	translation,
	onClose,
	restoreFocus,
}: {
	url: string;
	report: SbStommeDiaryDeviation;
	language: "lv" | "en";
	translation?: {
		language: ClientReportLanguage;
		description: string;
		proposedFix: string;
	};
	onClose: () => void;
	restoreFocus: () => void;
}) {
	const t = labels[language];
	const number = deviationNumber(report.number);
	const fieldId = useId();
	const [target, setTarget] = useState<ClientReportLanguage>(
		translation?.language ?? "en",
	);
	const [description, setDescription] = useState(
		translation?.description ?? report.description,
	);
	const [proposedFix, setProposedFix] = useState(
		translation?.proposedFix ?? report.proposedFix,
	);
	const [action, setAction] = useState<"translate" | "download" | null>(null);
	const [error, setError] = useState("");
	const disabled = Boolean(
		action || !description.trim() || !proposedFix.trim(),
	);

	async function exportReport(intent: "translate" | "download") {
		if (disabled) return;
		setAction(intent);
		setError("");
		try {
			const response = await fetch(exportUrl, {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({
					action: intent,
					language: target,
					description,
					proposedFix,
				}),
			});
			if (!response.ok) {
				const result = await response.json().catch(() => null);
				setError(typeof result?.error === "string" ? result.error : t.failed);
				return;
			}
			if (intent === "translate") {
				const translated = await response.json();
				setDescription(translated.description);
				setProposedFix(translated.proposedFix);
				return;
			}
			if (
				!response.headers.get("Content-Type")?.startsWith("application/pdf")
			) {
				setError(t.failed);
				return;
			}
			const url = URL.createObjectURL(await response.blob());
			const link = document.createElement("a");
			link.href = url;
			link.download =
				response.headers
					.get("Content-Disposition")
					?.match(/filename="([^"]+)"/)?.[1] ??
				`deviation-report-${number}.pdf`;
			document.body.append(link);
			link.click();
			link.remove();
			window.setTimeout(() => URL.revokeObjectURL(url), 1000);
			onClose();
		} catch {
			setError(t.failed);
		} finally {
			setAction(null);
		}
	}

	function download(event: FormEvent<HTMLFormElement>) {
		event.preventDefault();
		void exportReport("download");
	}

	return (
		<Dialog
			open
			onOpenChange={(open) => {
				if (!open && !action) onClose();
			}}
		>
			<DialogContent
				className="max-h-[90dvh] overflow-y-auto sm:max-w-xl"
				onCloseAutoFocus={(event) => {
					event.preventDefault();
					restoreFocus();
				}}
			>
				<DialogHeader>
					<DialogTitle>
						{t.title} {number}
					</DialogTitle>
					<DialogDescription>{t.instruction}</DialogDescription>
				</DialogHeader>
				<form
					className="space-y-4"
					onSubmit={download}
					aria-busy={Boolean(action)}
				>
					<label className="grid gap-1.5 text-sm font-medium">
						{t.language}
						<select
							className="h-9 w-fit min-w-32 rounded-md border border-input bg-background px-2.5 text-sm"
							value={target}
							disabled={Boolean(action)}
							onChange={(event) =>
								setTarget(event.target.value === "sv" ? "sv" : "en")
							}
						>
							<option value="en">English</option>
							<option value="sv">Svenska</option>
						</select>
					</label>
					<label
						htmlFor={`${fieldId}-description`}
						className="grid gap-1.5 text-sm font-medium"
					>
						{t.description}
						<Textarea
							id={`${fieldId}-description`}
							value={description}
							onChange={(event) => setDescription(event.target.value)}
							rows={4}
							maxLength={4000}
							required
							disabled={Boolean(action)}
						/>
					</label>
					<label
						htmlFor={`${fieldId}-solution`}
						className="grid gap-1.5 text-sm font-medium"
					>
						{t.proposedFix}
						<Textarea
							id={`${fieldId}-solution`}
							value={proposedFix}
							onChange={(event) => setProposedFix(event.target.value)}
							rows={3}
							maxLength={4000}
							required
							disabled={Boolean(action)}
						/>
					</label>
					{error && (
						<p role="alert" className="text-sm text-destructive">
							{error}
						</p>
					)}
					<DialogFooter>
						<Button
							type="button"
							variant="outline"
							disabled={disabled}
							onClick={() => void exportReport("translate")}
						>
							{action === "translate" && (
								<Loader2 className="animate-spin" aria-hidden="true" />
							)}
							{t.translate}
						</Button>
						<Button type="submit" disabled={disabled}>
							{action === "download" ? (
								<Loader2 className="animate-spin" aria-hidden="true" />
							) : (
								<Download aria-hidden="true" />
							)}
							{t.download}
						</Button>
					</DialogFooter>
				</form>
			</DialogContent>
		</Dialog>
	);
}
