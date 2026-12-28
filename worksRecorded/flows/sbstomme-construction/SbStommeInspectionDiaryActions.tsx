"use client";

import { Ellipsis, Eye, Loader2 } from "lucide-react";
import { type FormEvent, useId, useRef, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogHeader,
	DialogTitle,
} from "@/components/ui/dialog";
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { reviewSbStommeInspection } from "@/server/actions/sbstomme-inspections";
import type {
	SbStommeDiaryInspection,
	SbStommeInspectionDiaryRow,
} from "./inspection-diary-read";
import {
	inspectionNumber,
	inspectionProblemNames,
	inspectionReviewProblemOptions,
	inspectionToday,
} from "./inspection-fields";
import {
	SbStommeDiaryActions,
	SbStommeDiaryStatusBadge,
} from "./SbStommeDiaryStatusBadge";
import { SbStommeReportPhotos } from "./SbStommeReportPhotos";

const notices = {
	invalid:
		"Pārbaudi piegādātāju, datumu un rezultātu. Bez defektiem izvēlies tikai vienu atbilstošo atbildi.",
	"photo-required": "Lai saglabātu defektu, vispirms pievieno foto.",
	"photo-limit": "Kontrolei var pievienot līdz sešiem foto.",
	"photo-invalid": "Pievieno JPG, PNG vai WebP attēlu līdz 3 MB.",
	conflict: "Ieraksts ir mainīts. Pārbaudi jaunākos datus un mēģini vēlreiz.",
} as const;
const dateLabel = new Intl.DateTimeFormat("lv-LV", {
	dateStyle: "medium",
	timeZone: "UTC",
});
const dateString = (value: Date) => new Date(value).toISOString().slice(0, 10);

function hydrateInspectionRow(
	row: SbStommeInspectionDiaryRow,
): SbStommeInspectionDiaryRow {
	const report = row.sbStommeInspection;
	return {
		...row,
		Date: new Date(row.Date),
		createdAt: new Date(row.createdAt),
		sbStommeInspection: {
			...report,
			inspectionDate: new Date(report.inspectionDate),
			createdAt: new Date(report.createdAt),
			updatedAt: new Date(report.updatedAt),
			approvedAt: report.approvedAt ? new Date(report.approvedAt) : null,
		},
	};
}

export function SbStommeInspectionDiaryActions({
	asCells,
	siteId,
	report: currentReport,
	onUpdated,
	onReload,
}: {
	asCells?: boolean;
	siteId: string;
	report: SbStommeDiaryInspection;
	onUpdated: (row: SbStommeInspectionDiaryRow) => void;
	onReload: () => void;
}) {
	const [dialogReport, setDialogReport] =
		useState<SbStommeDiaryInspection | null>(null);
	const open = dialogReport !== null;
	const report = dialogReport ?? currentReport;
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState("");
	const fieldId = useId();
	const menuTrigger = useRef<HTMLButtonElement>(null);
	const viewRequested = useRef(false);
	const number = inspectionNumber(report.number);
	const status = report.approvedAt ? "approved" : "pending";
	const statusLabel =
		status === "approved" ? "Apstiprināta" : "Gaida apstiprinājumu";

	function showError(notice: keyof typeof notices) {
		setError(notices[notice]);
		if (notice === "conflict") {
			toast.error(notices.conflict);
			setDialogReport(null);
			onReload();
		}
	}

	async function save(event: FormEvent<HTMLFormElement>) {
		event.preventDefault();
		if (busy || !report.canReview) return;
		const input = new FormData(event.currentTarget);
		const submitter = (event.nativeEvent as SubmitEvent).submitter;
		input.set(
			"intent",
			submitter instanceof HTMLButtonElement ? submitter.value : "save",
		);
		setBusy(true);
		setError("");
		try {
			const result = await reviewSbStommeInspection(
				siteId,
				report.id,
				new Date(report.updatedAt).toISOString(),
				input,
			);
			if (!result.ok) {
				showError(result.notice);
				return;
			}
			toast.success(
				result.row.sbStommeInspection.approvedAt
					? "Kontrole apstiprināta."
					: "Izmaiņas saglabātas.",
			);
			setDialogReport(null);
			onUpdated(result.row);
		} catch {
			setError("Kontroli neizdevās saglabāt. Mēģini vēlreiz.");
		} finally {
			setBusy(false);
		}
	}

	async function upload(event: FormEvent<HTMLFormElement>) {
		event.preventDefault();
		if (busy || !report.canReview) return;
		const form = event.currentTarget;
		const input = new FormData(form);
		setBusy(true);
		setError("");
		try {
			const response = await fetch(
				`/api/sites/${siteId}/inspections/${report.id}/photos`,
				{
					method: "POST",
					headers: { Accept: "application/json" },
					body: input,
				},
			);
			const result = (await response.json()) as
				| { ok: true; row: SbStommeInspectionDiaryRow }
				| { ok: false; notice: keyof typeof notices };
			if (!result.ok) {
				showError(result.notice);
				return;
			}
			if (!response.ok) throw new Error("Photo upload failed");
			form.reset();
			toast.success("Foto pievienots. Kontrole gaida apstiprinājumu.");
			const updated = hydrateInspectionRow(result.row);
			setDialogReport((current) =>
				current ? updated.sbStommeInspection : null,
			);
			onUpdated(updated);
		} catch {
			setError("Foto neizdevās pievienot. Mēģini vēlreiz.");
		} finally {
			setBusy(false);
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
						aria-label="Pieņemšanas kontroles darbības"
					>
						<Ellipsis className="size-4" aria-hidden="true" />
					</Button>
				</DropdownMenuTrigger>
				<DropdownMenuContent
					align="end"
					onCloseAutoFocus={() => {
						if (!viewRequested.current) return;
						viewRequested.current = false;
						setDialogReport(currentReport);
						setError("");
					}}
				>
					<DropdownMenuItem
						aria-label="Skatīt pieņemšanas kontroli"
						onSelect={() => {
							viewRequested.current = true;
						}}
					>
						<Eye aria-hidden="true" />
						Skatīt
					</DropdownMenuItem>
				</DropdownMenuContent>
			</DropdownMenu>
			<Dialog
				open={open}
				onOpenChange={(value) => {
					setDialogReport(value ? currentReport : null);
					if (value) setError("");
				}}
			>
				<DialogContent
					className="max-h-[90dvh] overflow-y-auto sm:max-w-2xl"
					onCloseAutoFocus={(event) => {
						if (menuTrigger.current?.isConnected) {
							event.preventDefault();
							menuTrigger.current.focus();
						}
					}}
				>
					<DialogHeader>
						<DialogTitle>Pieņemšanas kontrole {number}</DialogTitle>
						<DialogDescription>
							{dateLabel.format(new Date(report.inspectionDate))} ·{" "}
							{statusLabel}
						</DialogDescription>
					</DialogHeader>
					<dl className="grid gap-3 text-sm sm:grid-cols-2">
						<div>
							<dt className="text-muted-foreground">Sastādītājs</dt>
							<dd className="font-medium">{report.submittedBy}</dd>
						</div>
						{!report.canReview && (
							<>
								<div>
									<dt className="text-muted-foreground">Piegādātājs</dt>
									<dd className="font-medium">{report.supplier}</dd>
								</div>
								<div>
									<dt className="text-muted-foreground">Rezultāts</dt>
									<dd className="font-medium">
										{inspectionProblemNames(report.problems)}
									</dd>
								</div>
								<div className="sm:col-span-2">
									<dt className="text-muted-foreground">Apraksts</dt>
									<dd className="whitespace-pre-wrap break-words">
										{report.description || "—"}
									</dd>
								</div>
							</>
						)}
					</dl>
					<SbStommeReportPhotos
						photos={report.photos}
						title="Pārbaudes foto"
						author={report.submittedBy}
					/>
					{error && (
						<p role="alert" className="text-sm text-destructive">
							{error}
						</p>
					)}
					{report.canReview && (
						<>
							{report.photos.length < 6 && (
								<form
									onSubmit={upload}
									className="flex flex-wrap items-end gap-2"
								>
									<label
										htmlFor={`${fieldId}-photo`}
										className="grid gap-1 text-sm"
									>
										Pievienot foto (līdz 3 MB)
										<Input
											id={`${fieldId}-photo`}
											type="file"
											name="photo"
											accept="image/jpeg,image/png,image/webp"
											required
											disabled={busy}
											className="max-w-xs"
										/>
									</label>
									<Button
										type="submit"
										size="sm"
										variant="outline"
										disabled={busy}
									>
										Augšupielādēt
									</Button>
								</form>
							)}
							<form
								key={JSON.stringify([
									report.supplier,
									report.inspectionDate,
									report.problems,
									report.description,
								])}
								onSubmit={save}
								className="grid gap-3"
							>
								<div className="grid gap-3 sm:grid-cols-2">
									<label
										htmlFor={`${fieldId}-supplier`}
										className="grid gap-1 text-sm"
									>
										Piegādātājs
										<Input
											id={`${fieldId}-supplier`}
											name="supplier"
											defaultValue={report.supplier}
											maxLength={100}
											required
											disabled={busy}
										/>
									</label>
									<label
										htmlFor={`${fieldId}-date`}
										className="grid gap-1 text-sm"
									>
										Pārbaudes datums
										<Input
											id={`${fieldId}-date`}
											name="inspection_date"
											type="date"
											max={inspectionToday()}
											defaultValue={dateString(report.inspectionDate)}
											required
											disabled={busy}
										/>
									</label>
								</div>
								<fieldset
									disabled={busy}
									className="grid gap-2 rounded-lg border p-3 sm:grid-cols-2"
								>
									<legend className="px-1 text-sm font-medium">
										Pārbaudes rezultāts
									</legend>
									{inspectionReviewProblemOptions(report.problems).map(({ id, title }) => (
										<label key={id} className="flex items-center gap-2 text-sm">
											<input
												type="checkbox"
												name="problems"
												value={id}
												defaultChecked={
													id === "none"
														? report.problems.length === 0
														: report.problems.includes(id)
												}
											/>
											{title}
										</label>
									))}
								</fieldset>
								<label
									htmlFor={`${fieldId}-description`}
									className="grid gap-1 text-sm"
								>
									Apraksts
									<Textarea
										id={`${fieldId}-description`}
										name="description"
										defaultValue={report.description}
										maxLength={1000}
										disabled={busy}
									/>
								</label>
								<div className="flex flex-wrap justify-end gap-2">
									<Button
										type="submit"
										name="intent"
										value="save"
										variant="outline"
										size="sm"
										disabled={busy}
									>
										Saglabāt pārskatīšanai
									</Button>
									<Button
										type="submit"
										name="intent"
										value="approve"
										size="sm"
										disabled={busy}
									>
										{busy && (
											<Loader2
												className="size-4 animate-spin"
												aria-hidden="true"
											/>
										)}
										Saglabāt un apstiprināt
									</Button>
								</div>
							</form>
						</>
					)}
				</DialogContent>
			</Dialog>
		</SbStommeDiaryActions>
	);
}
