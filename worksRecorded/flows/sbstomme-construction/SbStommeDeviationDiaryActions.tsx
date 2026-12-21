"use client";

import { Loader2 } from "lucide-react";
import { useState } from "react";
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
	DialogTrigger,
} from "@/components/ui/dialog";
import { resolveSbStommeDeviation } from "@/server/actions/sbstomme-deviations";
import { deviationNumber, deviationTimeZone } from "./deviation-copy";
import type { SbStommeDiaryDeviation } from "./deviation-diary-read";
import { SbStommeReportPhotos } from "./SbStommeReportPhotos";

const dateFormat = new Intl.DateTimeFormat("lv-LV", {
	dateStyle: "medium",
	timeZone: deviationTimeZone,
});

export function SbStommeDeviationDiaryActions({
	siteId,
	report,
	onResolved,
}: {
	siteId: string;
	report: SbStommeDiaryDeviation;
	onResolved: (resolvedAt: Date) => void;
}) {
	const [open, setOpen] = useState(false);
	const [saving, setSaving] = useState(false);
	const resolved = Boolean(report.resolvedAt);
	const number = deviationNumber(report.number);

	async function resolve() {
		if (saving || resolved) return;
		setSaving(true);
		try {
			const { resolvedAt } = await resolveSbStommeDeviation(siteId, report.id);
			onResolved(resolvedAt);
			setOpen(false);
		} catch {
			toast.error("Neizdevās atzīmēt neatbilstību kā atrisinātu.");
		} finally {
			setSaving(false);
		}
	}

	return (
		<div className="flex flex-wrap items-center justify-start gap-1.5 sm:justify-center">
			<Badge
				variant="outline"
				className={
					resolved
						? "border-emerald-500/30 bg-emerald-500/10 text-emerald-800 dark:text-emerald-300"
						: "border-amber-500/30 bg-amber-500/10 text-amber-900 dark:text-amber-300"
				}
			>
				{resolved ? "Atrisināta" : "Atvērta"}
			</Badge>
			<Dialog open={open} onOpenChange={setOpen}>
				<DialogTrigger asChild>
					<Button
						type="button"
						size="sm"
						variant="outline"
						aria-label="Skatīt neatbilstību"
					>
						Skatīt
					</Button>
				</DialogTrigger>
				<DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-2xl">
					<DialogHeader>
						<DialogTitle>Neatbilstība {number}</DialogTitle>
						<DialogDescription>
							{dateFormat.format(new Date(report.createdAt))} ·{" "}
							{resolved ? "Atrisināta" : "Atvērta"}
						</DialogDescription>
					</DialogHeader>
					<dl className="grid gap-3 text-sm sm:grid-cols-2">
						<div>
							<dt className="text-muted-foreground">Sastādītājs</dt>
							<dd className="font-medium">{report.reportedBy}</dd>
						</div>
						<div>
							<dt className="text-muted-foreground">Projekta adrese</dt>
							<dd className="font-medium">
								{report.projectAddress ?? "Nav norādīta"}
							</dd>
						</div>
						<div>
							<dt className="text-muted-foreground">Aptuvenās izmaksas</dt>
							<dd className="font-medium">
								{report.estimatedCost === null
									? "Tiks precizētas"
									: new Intl.NumberFormat("lv-LV", {
											style: "currency",
											currency: report.currency,
										}).format(report.estimatedCost)}
							</dd>
						</div>
						{report.resolvedAt && (
							<div>
								<dt className="text-muted-foreground">Atrisināšanas datums</dt>
								<dd className="font-medium">
									{dateFormat.format(new Date(report.resolvedAt))}
								</dd>
							</div>
						)}
					</dl>
					{report.forma2NonconformityDescription && (
						<section className="space-y-1 text-sm">
							<h2 className="font-semibold">Forma 2 neatbilstība</h2>
							<p className="whitespace-pre-wrap break-words">
								{report.forma2NonconformityDescription}
							</p>
						</section>
					)}
					<section className="space-y-1 text-sm">
						<h2 className="font-semibold">Problēmas apraksts</h2>
						<p className="whitespace-pre-wrap break-words">
							{report.description}
						</p>
					</section>
					<section className="space-y-1 text-sm">
						<h2 className="font-semibold">Iespējamais risinājums</h2>
						<p className="whitespace-pre-wrap break-words">
							{report.proposedFix}
						</p>
					</section>
					<SbStommeReportPhotos
						photos={report.photos}
						title="Neatbilstības foto"
						author={report.reportedBy}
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
								Atzīmēt kā atrisinātu
							</Button>
						</DialogFooter>
					)}
				</DialogContent>
			</Dialog>
			<SbStommeReportPhotos
				photos={report.photos}
				title="Neatbilstības foto"
				author={report.reportedBy}
				compact
			/>
		</div>
	);
}
