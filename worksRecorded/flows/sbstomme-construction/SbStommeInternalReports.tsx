"use client";

import { Download, Loader2 } from "lucide-react";
import { type FormEvent, type ReactNode, useId, useState } from "react";
import { Button } from "@/components/ui/button";
import { DialogFooter } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import {
	type InternalReportPeriod,
	type InternalReportSheet,
	internalReportRequestSchema,
	internalReportSheets,
	type ReportPerson,
	reportDateRange,
} from "./internal-report-query";

type Props = {
	siteId: string;
	initialMonth: string;
	people?: ReportPerson[];
	peopleFailed?: boolean;
	onRetryPeople?: () => void;
	filteredExport?: ReactNode;
};

const periodChoices = [
	{ type: "month", label: "Mēnesis" },
	{ type: "range", label: "Datumu periods" },
] as const;

export function SbStommeInternalReports({
	siteId,
	initialMonth,
	people,
	peopleFailed = false,
	onRetryPeople,
	filteredExport,
}: Props) {
	const fieldId = useId();
	const initialRange = reportDateRange({ type: "month", month: initialMonth });
	const [periodType, setPeriodType] =
		useState<InternalReportPeriod["type"]>("month");
	const [month, setMonth] = useState(initialMonth);
	const [from, setFrom] = useState(initialRange.from);
	const [through, setThrough] = useState(initialRange.through);
	const [sheets, setSheets] = useState<InternalReportSheet[]>(() =>
		internalReportSheets.map((sheet) => sheet.id),
	);
	const [peopleSelection, setPeopleSelection] = useState<string[] | null>(null);
	const [working, setWorking] = useState(false);
	const [error, setError] = useState("");
	const [downloaded, setDownloaded] = useState(false);

	const period: InternalReportPeriod =
		periodType === "month"
			? { type: "month", month }
			: { type: "range", from, through };
	const personKeys = people?.map((person) => person.key) ?? [];
	const selectedPeople =
		peopleSelection === null
			? personKeys
			: personKeys.filter((key) => peopleSelection.includes(key));
	const allPeople = selectedPeople.length === personKeys.length;
	const missingPeople =
		personKeys.length > 0 &&
		selectedPeople.length === 0 &&
		sheets.some((sheet) => sheet !== "project");
	const selection = internalReportRequestSchema.safeParse({
		period,
		sheets,
		...(!allPeople && selectedPeople.length ? { people: selectedPeople } : {}),
	});

	async function exportWorkbook(event: FormEvent<HTMLFormElement>) {
		event.preventDefault();
		if (!people || !selection.success || missingPeople || working) return;
		setWorking(true);
		setError("");
		setDownloaded(false);
		try {
			const response = await fetch(
				`/api/sites/${encodeURIComponent(siteId)}/sbstomme/reports/export`,
				{
					method: "POST",
					headers: { "Content-Type": "application/json" },
					body: JSON.stringify(selection.data),
				},
			);
			if (!response.ok) {
				const result = await response.json().catch(() => null);
				throw new Error(
					typeof result?.error === "string"
						? result.error
						: "Neizdevās sagatavot Excel atskaiti.",
				);
			}
			const url = URL.createObjectURL(await response.blob());
			const link = document.createElement("a");
			link.href = url;
			link.download =
				response.headers
					.get("content-disposition")
					?.match(/filename="([^"]+)"/)?.[1] ?? "atskaites.xlsx";
			document.body.append(link);
			link.click();
			link.remove();
			setTimeout(() => URL.revokeObjectURL(url), 1000);
			setDownloaded(true);
		} catch (failure) {
			setError(
				failure instanceof Error
					? failure.message
					: "Neizdevās sagatavot Excel atskaiti.",
			);
		} finally {
			setWorking(false);
		}
	}

	return (
		<div className="flex min-h-0 flex-col">
			<form
				className="flex min-h-0 flex-col"
				onSubmit={exportWorkbook}
				aria-busy={working || (!people && !peopleFailed)}
			>
				<div className="grid min-h-0 items-start gap-4 overflow-y-auto overscroll-contain px-4 py-4 sm:px-6 md:grid-cols-[minmax(0,1fr)_minmax(0,1.25fr)]">
					<div className="space-y-5">
						<fieldset className="space-y-4 rounded-lg border bg-card p-4 sm:p-5">
							<legend className="px-1 text-sm font-semibold">Periods</legend>
							<div className="flex flex-wrap gap-x-4 gap-y-2">
								{periodChoices.map((choice) => (
									<label
										key={choice.type}
										className="flex cursor-pointer items-center gap-2 text-sm"
									>
										<input
											type="radio"
											name={`${fieldId}-period`}
											className="size-4 accent-primary"
											checked={periodType === choice.type}
											onChange={() => setPeriodType(choice.type)}
										/>
										{choice.label}
									</label>
								))}
							</div>
							{periodType === "month" && (
								<label
									htmlFor={`${fieldId}-month`}
									className="grid max-w-xs gap-1.5 text-sm"
								>
									Pārskata mēnesis
									<Input
										id={`${fieldId}-month`}
										type="month"
										value={month}
										onChange={(event) => setMonth(event.target.value)}
									/>
								</label>
							)}
							{periodType === "range" && (
								<div className="grid gap-3 sm:grid-cols-2">
									<label
										htmlFor={`${fieldId}-from`}
										className="grid gap-1.5 text-sm"
									>
										No
										<Input
											id={`${fieldId}-from`}
											type="date"
											value={from}
											onChange={(event) => setFrom(event.target.value)}
										/>
									</label>
									<label
										htmlFor={`${fieldId}-through`}
										className="grid gap-1.5 text-sm"
									>
										Līdz
										<Input
											id={`${fieldId}-through`}
											type="date"
											value={through}
											onChange={(event) => setThrough(event.target.value)}
										/>
									</label>
								</div>
							)}
							{periodType === "range" && from && through && from > through && (
								<p className="text-sm text-destructive">
									Perioda sākumam jābūt pirms beigu datuma.
								</p>
							)}
							{periodType !== "month" && sheets.includes("timesheet") && (
								<p className="text-xs text-muted-foreground">
									Tabelei veidos atsevišķu Excel lapu katram mēnesim ar darba
									ierakstiem.
								</p>
							)}
						</fieldset>

						<fieldset className="space-y-3 rounded-lg border bg-card p-4 sm:p-5">
							<legend className="px-1 text-sm font-semibold">Darbinieki</legend>
							{!people ? (
								peopleFailed ? (
									<div className="space-y-2">
										<p role="alert" className="text-sm text-destructive">
											Neizdevās ielādēt darbiniekus.
										</p>
										<Button
											type="button"
											size="sm"
											variant="outline"
											onClick={onRetryPeople}
										>
											Mēģināt vēlreiz
										</Button>
									</div>
								) : (
									<>
										<output
											className="sr-only"
											aria-label="Ielādē darbiniekus…"
										>
											Ielādē darbiniekus…
										</output>
										<div
											aria-hidden="true"
											className="space-y-2 motion-safe:animate-pulse"
										>
											<div className="flex items-center gap-2 pb-2">
												<span className="size-4 rounded bg-muted" />
												<span className="h-4 w-32 rounded bg-muted" />
											</div>
											<div className="space-y-1 border-t pt-2">
												{["first", "second", "third"].map((row) => (
													<div
														key={row}
														className="flex items-center gap-2 p-2"
													>
														<span className="size-4 rounded bg-muted" />
														<span className="h-4 w-2/3 rounded bg-muted" />
													</div>
												))}
											</div>
										</div>
									</>
								)
							) : people.length > 0 ? (
								<>
									<label className="flex cursor-pointer items-center gap-2 text-sm font-medium">
										<input
											type="checkbox"
											className="size-4 accent-primary"
											checked={allPeople}
											onChange={(event) =>
												setPeopleSelection(event.target.checked ? null : [])
											}
										/>{" "}
										Visi darbinieki
										<span className="ml-auto text-xs font-normal tabular-nums text-muted-foreground">
											{selectedPeople.length} / {people.length}
										</span>
									</label>
									<div className="max-h-60 space-y-1 overflow-y-auto border-t pt-2">
										{people.map((person) => (
											<label
												key={person.key}
												className="flex cursor-pointer items-center gap-2 rounded-md p-2 text-sm hover:bg-muted/50"
											>
												<input
													type="checkbox"
													className="size-4 shrink-0 accent-primary"
													checked={selectedPeople.includes(person.key)}
													onChange={(event) => {
														const next = event.target.checked
															? [...selectedPeople, person.key]
															: selectedPeople.filter(
																	(key) => key !== person.key,
																);
														setPeopleSelection(
															next.length === personKeys.length ? null : next,
														);
													}}
												/>
												<span className="min-w-0 flex-1 truncate">
													{person.name}
												</span>
												{person.kind === "manager" && (
													<span className="text-xs text-muted-foreground">
														Vadītājs
													</span>
												)}
											</label>
										))}
									</div>
									{missingPeople && (
										<p className="text-sm text-destructive">
											Izvēlieties vismaz vienu darbinieku.
										</p>
									)}
								</>
							) : (
								<p className="text-sm text-muted-foreground">
									Projektā vēl nav darbinieku.
								</p>
							)}
						</fieldset>
					</div>

					<fieldset className="space-y-3 rounded-lg border bg-card p-4 sm:p-5">
						<legend className="px-1 text-sm font-semibold">Excel lapas</legend>
						{internalReportSheets.map((sheet) => (
							<label
								key={sheet.id}
								className="flex cursor-pointer items-start gap-3 rounded-md border p-3 hover:bg-muted/50"
							>
								<input
									type="checkbox"
									className="mt-0.5 size-4 shrink-0 accent-primary"
									checked={sheets.includes(sheet.id)}
									aria-label={sheet.name}
									aria-describedby={`${fieldId}-${sheet.id}`}
									onChange={(event) =>
										setSheets((current) =>
											event.target.checked
												? [...current, sheet.id]
												: current.filter((id) => id !== sheet.id),
										)
									}
								/>
								<span className="space-y-1">
									<span className="block text-sm font-medium">
										{sheet.name}
									</span>

								</span>
							</label>
						))}
						{!sheets.length && (
							<p className="text-sm text-destructive">
								Izvēlieties vismaz vienu atskaiti.
							</p>
						)}
					</fieldset>
				</div>
				{error && (
					<p
						role="alert"
						className="mx-4 mb-3 rounded-md border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive sm:mx-6"
					>
						{error}
					</p>
				)}
				{downloaded && (
					<output className="mx-4 mb-3 text-sm font-medium sm:mx-6">
						Excel atskaite sagatavota.
					</output>
				)}
				<DialogFooter className="shrink-0 flex-col gap-2 border-t px-4 py-3 sm:justify-between sm:px-6">
					{filteredExport}
					<Button
						type="submit"
						disabled={!people || working || !selection.success || missingPeople}
					>
						{working ? (
							<Loader2
								aria-hidden="true"
								className="motion-safe:animate-spin"
							/>
						) : (
							<Download aria-hidden="true" />
						)}
						{working ? "Gatavo Excel…" : "Eksportēt Excel"}
					</Button>
				</DialogFooter>
			</form>
		</div>
	);
}
