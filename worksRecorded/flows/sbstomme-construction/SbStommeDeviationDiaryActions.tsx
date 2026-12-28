"use client";

import { Camera, Download, Ellipsis, Eye, Loader2 } from "lucide-react";
import { useRef, useState } from "react";
import { toast } from "sonner";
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
import {
	deviationDiaryStatusLabels,
	deviationNumber,
	deviationTimeZone,
} from "./deviation-copy";
import type { SbStommeDiaryDeviation } from "./deviation-diary-read";
import { SbStommeDeviationExportDialog } from "./SbStommeDeviationExportDialog";
import {
	SbStommeDiaryActions,
	SbStommeDiaryStatusBadge,
} from "./SbStommeDiaryStatusBadge";
import { SbStommeReportPhotos } from "./SbStommeReportPhotos";

const labels = {
	lv: {
		actions: "Neatbilstības darbības",
		view: "Skatīt",
		viewDeviation: "Skatīt neatbilstību",
		export: "Eksportēt",
		title: "Neatbilstība",
		author: "Sastādītājs",
		address: "Projekta adrese",
		noAddress: "Nav norādīta",
		cost: "Aptuvenās izmaksas",
		pendingCost: "Tiks precizētas",
		resolvedDate: "Atrisināšanas datums",
		category: "Forma 2 neatbilstība",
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
		title: "Deviation",
		author: "Report made by",
		address: "Project address",
		noAddress: "Unspecified",
		cost: "Estimated costs",
		pendingCost: "To be confirmed",
		resolvedDate: "Date closed",
		category: "Forma 2 nonconformity",
		description: "Description",
		proposedFix: "Solution proposal",
		photos: "Deviation photos",
		resolve: "Mark as resolved",
		resolveError: "Could not mark the deviation as resolved.",
		locale: "en-GB",
	},
};

type RowDialog = "details" | "photos" | "export";

export function SbStommeDeviationDiaryActions({
	asCells,
	siteId,
	report,
	language,
	onResolved,
}: {
	asCells?: boolean;
	siteId: string;
	report: SbStommeDiaryDeviation;
	language: "lv" | "en";
	onResolved: (resolvedAt: Date) => void;
}) {
	const [dialog, setDialog] = useState<RowDialog | null>(null);
	const [saving, setSaving] = useState(false);
	const requested = useRef<RowDialog | null>(null);
	const menuTrigger = useRef<HTMLButtonElement>(null);
	const t = labels[language];
	const resolved = Boolean(report.resolvedAt);
	const status = resolved ? "resolved" : "open";
	const statusLabel = deviationDiaryStatusLabels[language][status];
	const number = deviationNumber(report.number);
	const photos = normalizeDiaryPhotoUrls(report.photos);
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

	return (
		<SbStommeDiaryActions
			asCells={asCells}
			badge={
				<SbStommeDiaryStatusBadge status={status}>
					{statusLabel}
				</SbStommeDiaryStatusBadge>
			}
		>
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
							{dateFormat.format(new Date(report.createdAt))} · {statusLabel}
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
					<section className="space-y-1 border-t pt-3 text-sm">
						<h2 className="font-semibold">{t.description}</h2>
						<p className="whitespace-pre-wrap break-words">
							{report.description}
						</p>
					</section>
					<section className="space-y-1 text-sm">
						<h2 className="font-semibold">{t.proposedFix}</h2>
						<p className="whitespace-pre-wrap break-words">
							{report.proposedFix}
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
					siteId={siteId}
					report={report}
					language={language}
					onClose={() => setDialog(null)}
					restoreFocus={() => menuTrigger.current?.focus()}
				/>
			)}
		</SbStommeDiaryActions>
	);
}
