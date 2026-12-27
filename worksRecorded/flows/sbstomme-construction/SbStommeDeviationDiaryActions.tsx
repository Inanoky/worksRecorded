"use client";

import { Camera, Download, Ellipsis, Eye, Loader2 } from "lucide-react";
import { useRef, useState } from "react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "@/components/ui/dialog";
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { normalizeDiaryPhotoUrls } from "@/flows/default-construction/lib/diary-photos";
import { resolveSbStommeDeviation } from "@/server/actions/sbstomme-deviations";
import type { ClientReportLanguage } from "./client-weekly-report";
import { deviationNumber, deviationTimeZone } from "./deviation-copy";
import type { SbStommeDiaryDeviation } from "./deviation-diary-read";
import { SbStommeDeviationExportDialog } from "./SbStommeDeviationExportDialog";
import { SbStommeReportPhotos } from "./SbStommeReportPhotos";

const labels = {
	lv: {
		actions: "Neatbilstības darbības",
		view: "Skatīt",
		viewDeviation: "Skatīt neatbilstību",
		export: "Eksportēt",
		open: "Atvērta",
		resolved: "Atrisināta",
		title: "Neatbilstība",
		author: "Sastādītājs",
		address: "Projekta adrese",
		noAddress: "Nav norādīta",
		cost: "Aptuvenās izmaksas",
		pendingCost: "Tiks precizētas",
		resolvedDate: "Atrisināšanas datums",
		category: "Forma 2 neatbilstība",
		textLanguage: "Darbinieka teksta valoda",
		original: "Oriģināls",
		translating: "Tulko…",
		translated: "MI tulkojums",
		translationError:
			"Neizdevās pārtulkot. Izvēlieties valodu un mēģiniet vēlreiz.",
		description: "Problēmas apraksts",
		proposedFix: "Iespējamais risinājums",
		photos: "Neatbilstības foto",
		resolve: "Atzīmēt kā atrisinātu",
		resolveError: "Neizdevās atzīmēt neatbilstību kā atrisinātu.",
		locale: "lv-LV",
	},
	en: {
		actions: "Deviation actions",
		view: "View",
		viewDeviation: "View deviation",
		export: "Export",
		open: "Open",
		resolved: "Resolved",
		title: "Deviation",
		author: "Report made by",
		address: "Project address",
		noAddress: "Unspecified",
		cost: "Estimated costs",
		pendingCost: "To be confirmed",
		resolvedDate: "Date closed",
		category: "Forma 2 nonconformity",
		textLanguage: "Worker text language",
		original: "Original",
		translating: "Translating…",
		translated: "AI translation",
		translationError:
			"Could not translate the report. Choose a language to try again.",
		description: "Description",
		proposedFix: "Solution proposal",
		photos: "Deviation photos",
		resolve: "Mark as resolved",
		resolveError: "Could not mark the deviation as resolved.",
		locale: "en-GB",
	},
};

type RowDialog = "details" | "photos" | "export";
type TextLanguage = "original" | ClientReportLanguage;
type ReportText = Pick<SbStommeDiaryDeviation, "description" | "proposedFix">;

export function SbStommeDeviationDiaryActions({
	siteId,
	report,
	language,
	onResolved,
}: {
	siteId: string;
	report: SbStommeDiaryDeviation;
	language: "lv" | "en";
	onResolved: (resolvedAt: Date) => void;
}) {
	const [dialog, setDialog] = useState<RowDialog | null>(null);
	const [saving, setSaving] = useState(false);
	const [translating, setTranslating] = useState<ClientReportLanguage | null>(
		null,
	);
	const [translationError, setTranslationError] = useState(false);
	const [reportTranslations, setReportTranslations] = useState<{
		source: string;
		language: TextLanguage;
		texts: Partial<Record<ClientReportLanguage, ReportText>>;
	}>();
	const requested = useRef<RowDialog | null>(null);
	const menuTrigger = useRef<HTMLButtonElement>(null);
	const t = labels[language];
	const resolved = Boolean(report.resolvedAt);
	const status = resolved ? t.resolved : t.open;
	const number = deviationNumber(report.number);
	const photos = normalizeDiaryPhotoUrls(report.photos);
	const exportUrl = `/api/sites/${encodeURIComponent(siteId)}/sbstomme/deviations/${encodeURIComponent(report.id)}/export`;
	const source = JSON.stringify([
		exportUrl,
		report.description,
		report.proposedFix,
	]);
	const current =
		reportTranslations?.source === source ? reportTranslations : undefined;
	const textLanguage = current?.language ?? "original";
	const translated =
		textLanguage === "original" ? undefined : current?.texts[textLanguage];
	const text = translated ?? report;
	const dateFormat = new Intl.DateTimeFormat(t.locale, {
		dateStyle: "medium",
		timeZone: deviationTimeZone,
	});

	async function resolve() {
		if (saving || resolved) return;
		setSaving(true);
		try {
			const { resolvedAt } = await resolveSbStommeDeviation(siteId, report.id);
			onResolved(resolvedAt);
			setDialog(null);
		} catch {
			toast.error(t.resolveError);
		} finally {
			setSaving(false);
		}
	}

	async function showText(next: TextLanguage) {
		if (translating || next === textLanguage) return;
		setTranslationError(false);
		if (next === "original" || current?.texts[next]) {
			setReportTranslations({
				source,
				language: next,
				texts: current?.texts ?? {},
			});
			return;
		}
		setTranslating(next);
		try {
			const response = await fetch(exportUrl, {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({ action: "translate-original", language: next }),
			});
			if (!response.ok) {
				setTranslationError(true);
				return;
			}
			const { description, proposedFix } = await response.json();
			if (typeof description !== "string" || typeof proposedFix !== "string") {
				setTranslationError(true);
				return;
			}
			setReportTranslations({
				source,
				language: next,
				texts: { ...current?.texts, [next]: { description, proposedFix } },
			});
		} catch {
			setTranslationError(true);
		} finally {
			setTranslating(null);
		}
	}

	return (
		<div className="flex flex-col items-center gap-1">
			<Badge
				variant="outline"
				className={
					resolved
						? "border-emerald-500/30 bg-emerald-500/10 text-emerald-800 dark:text-emerald-300"
						: "border-amber-500/30 bg-amber-500/10 text-amber-900 dark:text-amber-300"
				}
			>
				{status}
			</Badge>
			<DropdownMenu>
				<DropdownMenuTrigger asChild>
					<Button
						ref={menuTrigger}
						type="button"
						size="icon"
						variant="ghost"
						className="size-8"
						aria-label={t.actions}
					>
						<Ellipsis className="size-4" aria-hidden="true" />
					</Button>
				</DropdownMenuTrigger>
				<DropdownMenuContent
					align="end"
					onCloseAutoFocus={(event) => {
						if (!requested.current) return;
						event.preventDefault();
						setDialog(requested.current);
						requested.current = null;
					}}
				>
					<DropdownMenuItem
						aria-label={t.viewDeviation}
						onSelect={() => {
							requested.current = "details";
						}}
					>
						<Eye aria-hidden="true" />
						{t.view}
					</DropdownMenuItem>
					{photos.length > 0 && (
						<DropdownMenuItem
							onSelect={() => {
								requested.current = "photos";
							}}
						>
							<Camera aria-hidden="true" />
							{t.photos}
						</DropdownMenuItem>
					)}
					<DropdownMenuItem
						onSelect={() => {
							requested.current = "export";
						}}
					>
						<Download aria-hidden="true" />
						{t.export}
					</DropdownMenuItem>
				</DropdownMenuContent>
			</DropdownMenu>
			<Dialog
				open={dialog === "details"}
				onOpenChange={(open) => {
					if (!open) setDialog(null);
				}}
			>
				<DialogContent
					className="max-h-[90dvh] overflow-y-auto sm:max-w-2xl"
					onCloseAutoFocus={(event) => {
						event.preventDefault();
						menuTrigger.current?.focus();
					}}
				>
					<DialogHeader>
						<DialogTitle>
							{t.title} {number}
						</DialogTitle>
						<DialogDescription>
							{dateFormat.format(new Date(report.createdAt))} · {status}
						</DialogDescription>
					</DialogHeader>
					<dl className="grid gap-3 text-sm sm:grid-cols-2">
						<div>
							<dt className="text-muted-foreground">{t.author}</dt>
							<dd className="font-medium">{report.reportedBy}</dd>
						</div>
						<div>
							<dt className="text-muted-foreground">{t.address}</dt>
							<dd className="font-medium">
								{report.projectAddress ?? t.noAddress}
							</dd>
						</div>
						<div>
							<dt className="text-muted-foreground">{t.cost}</dt>
							<dd className="font-medium">
								{report.estimatedCost === null
									? t.pendingCost
									: new Intl.NumberFormat(t.locale, {
											style: "currency",
											currency: report.currency,
										}).format(report.estimatedCost)}
							</dd>
						</div>
						{report.resolvedAt && (
							<div>
								<dt className="text-muted-foreground">{t.resolvedDate}</dt>
								<dd className="font-medium">
									{dateFormat.format(new Date(report.resolvedAt))}
								</dd>
							</div>
						)}
					</dl>
					{report.forma2NonconformityDescription && (
						<section className="space-y-1 text-sm">
							<h2 className="font-semibold">{t.category}</h2>
							<p className="whitespace-pre-wrap break-words">
								{report.forma2NonconformityDescription}
							</p>
						</section>
					)}
					<div className="space-y-2 border-t pt-3">
						<div className="flex flex-wrap items-center gap-2">
							<fieldset
								className="flex flex-wrap gap-1"
								disabled={Boolean(translating)}
							>
								<legend className="sr-only">{t.textLanguage}</legend>
								{(
									[
										["original", t.original],
										["en", "English"],
										["sv", "Svenska"],
									] as const
								).map(([choice, label]) => (
									<Button
										key={choice}
										type="button"
										size="sm"
										variant={choice === textLanguage ? "secondary" : "outline"}
										aria-pressed={choice === textLanguage}
										onClick={() => void showText(choice)}
									>
										{label}
									</Button>
								))}
							</fieldset>
							<output className="flex items-center gap-1.5 text-xs text-muted-foreground">
								{translating && (
									<Loader2
										className="size-3 motion-safe:animate-spin"
										aria-hidden="true"
									/>
								)}
								{translating ? t.translating : translated ? t.translated : null}
							</output>
						</div>
						{translationError && (
							<p role="alert" className="text-sm text-destructive">
								{t.translationError}
							</p>
						)}
					</div>
					<section className="space-y-1 text-sm">
						<h2 className="font-semibold">{t.description}</h2>
						<p
							lang={textLanguage === "original" ? undefined : textLanguage}
							className="whitespace-pre-wrap break-words"
						>
							{text.description}
						</p>
					</section>
					<section className="space-y-1 text-sm">
						<h2 className="font-semibold">{t.proposedFix}</h2>
						<p
							lang={textLanguage === "original" ? undefined : textLanguage}
							className="whitespace-pre-wrap break-words"
						>
							{text.proposedFix}
						</p>
					</section>
					<SbStommeReportPhotos
						photos={photos}
						title={t.photos}
						author={report.reportedBy}
						language={language}
					/>
					{!resolved && report.canResolve && (
						<DialogFooter>
							<Button
								type="button"
								size="sm"
								disabled={saving}
								onClick={resolve}
							>
								{saving && (
									<Loader2 className="size-4 animate-spin" aria-hidden="true" />
								)}
								{t.resolve}
							</Button>
						</DialogFooter>
					)}
				</DialogContent>
			</Dialog>
			{dialog === "photos" && (
				<SbStommeReportPhotos
					photos={photos}
					title={t.photos}
					author={report.reportedBy}
					language={language}
					openGallery={{
						onClose: () => setDialog(null),
						restoreFocus: () => menuTrigger.current?.focus(),
					}}
				/>
			)}
			{dialog === "export" && (
				<SbStommeDeviationExportDialog
					url={exportUrl}
					report={report}
					language={language}
					translation={
						translated && textLanguage !== "original"
							? { ...translated, language: textLanguage }
							: undefined
					}
					onClose={() => setDialog(null)}
					restoreFocus={() => menuTrigger.current?.focus()}
				/>
			)}
		</div>
	);
}
