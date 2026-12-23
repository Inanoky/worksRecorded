"use client";

import { Loader2, Pencil, Plus } from "lucide-react";
import { useId, useRef, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
	Dialog,
	DialogClose,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
	DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
	saveSbStommeForma2AdditionalWork,
	updateDefaultConstructionForma2ContractPosition,
} from "@/flows/default-construction/backend/forma2-analytics-actions";
import type { Forma2ResultRow } from "@/flows/default-construction/lib/forma2-analytics";
import { getForma2AnalyticsCopy } from "@/flows/default-construction/lib/forma2-analytics-copy";
import { getSbStommeAdditionalWorkUnits } from "@/flows/sbstomme-construction/additional-work-units";
import type { ManagerRole } from "@/flows/sbstomme-construction/permissions";
import { useForma2Refresh } from "./forma2-client-refresh";

type ContractFields = {
	name: string;
	unit: string;
	plannedQuantity: string;
	plannedWorkCost: string;
	plannedMaterialCost: string;
	plannedMechanismCost: string;
	plannedTotalCost: string;
};

function numberValue(value: number | null) {
	return value == null ? "" : String(value);
}

function fieldsFromRow(row?: Forma2ResultRow): ContractFields {
	const costs = row?.directPlannedCosts ?? row;
	return {
		name: row?.name ?? "",
		unit: row?.unit ?? "",
		plannedQuantity: numberValue(row?.plannedQuantity ?? null),
		plannedWorkCost: numberValue(costs?.plannedWorkCost ?? 0),
		plannedMaterialCost: numberValue(costs?.plannedMaterialCost ?? 0),
		plannedMechanismCost: numberValue(costs?.plannedMechanismCost ?? 0),
		plannedTotalCost: numberValue(costs?.plannedTotalCost ?? 0),
	};
}

function parseNumber(value: string) {
	const parsed = Number(value);
	return Number.isFinite(parsed) ? parsed : null;
}

function roundedTotal(values: ContractFields) {
	const work = parseNumber(values.plannedWorkCost) ?? 0;
	const materials = parseNumber(values.plannedMaterialCost) ?? 0;
	const mechanisms = parseNumber(values.plannedMechanismCost) ?? 0;
	return Number((work + materials + mechanisms).toFixed(2));
}

export function DefaultConstructionForma2ContractEditor({
	siteId,
	row,
	organizationLanguage,
	diaryRole,
	projectUnits = [],
}: {
	siteId: string;
	row?: Forma2ResultRow;
	organizationLanguage?: string | null;
	diaryRole?: ManagerRole;
	projectUnits?: readonly string[];
}) {
	const t = getForma2AnalyticsCopy(organizationLanguage);
	const additional = !row || row.additionalWork === true;
	const refreshForma2 = useForma2Refresh(siteId, {
		refreshRoute: !diaryRole,
		workCatalogChanged: additional,
	});
	const canSetPlan = diaryRole !== "foreman";
	const unitLocked = additional && (row?.assignedRecords ?? 0) > 0;
	const unitOptions = additional
		? getSbStommeAdditionalWorkUnits(projectUnits, row?.unit)
		: [];
	const id = useId();
	const requestId = useRef<string | null>(null);
	const buttonLabel = row
		? additional
			? t.editAdditionalWork
			: t.editContract
		: diaryRole
			? t.additionalWorkTitle
			: t.addAdditionalWork;
	const [open, setOpen] = useState(false);
	const [saving, setSaving] = useState(false);
	const [fields, setFields] = useState<ContractFields>(() =>
		fieldsFromRow(row),
	);
	const selectedUnit = unitLocked && row ? row.unit : fields.unit;

	const updateComponent = (
		field: "plannedWorkCost" | "plannedMaterialCost" | "plannedMechanismCost",
		value: string,
	) => {
		setFields((current) => {
			const next = { ...current, [field]: value };
			return { ...next, plannedTotalCost: String(roundedTotal(next)) };
		});
	};

	const save = async (event: React.FormEvent<HTMLFormElement>) => {
		event.preventDefault();
		if (saving) return;
		const quantity = fields.plannedQuantity.trim()
			? parseNumber(fields.plannedQuantity)
			: null;
		const work = parseNumber(fields.plannedWorkCost);
		const materials = parseNumber(fields.plannedMaterialCost);
		const mechanisms = parseNumber(fields.plannedMechanismCost);
		const total = parseNumber(fields.plannedTotalCost);
		if (
			(fields.plannedQuantity.trim() && (quantity == null || quantity < 0)) ||
			work == null ||
			materials == null ||
			mechanisms == null ||
			total == null
		) {
			toast.error(t.invalidContractValue);
			return;
		}
		setSaving(true);
		try {
			const contract = {
				siteId,
				plannedQuantity: quantity,
				plannedWorkCost: work,
				plannedMaterialCost: materials,
				plannedMechanismCost: mechanisms,
				plannedTotalCost: total,
			};
			if (additional) {
				if (!row) requestId.current ??= crypto.randomUUID();
				const result = await saveSbStommeForma2AdditionalWork({
					...contract,
					...(row
						? { positionId: row.id }
						: {
								requestId: requestId.current ?? undefined,
							}),
					name: fields.name,
					unit: selectedUnit,
				});
				if ("notice" in result) {
					const message =
						result.notice === "unit-in-use"
							? t.additionalWorkUnitLocked
							: result.notice === "invalid-unit"
								? t.additionalWorkInvalidUnit
								: t.invalidContractValue;
					toast.error(message);
					return;
				}
			} else if (row) {
				await updateDefaultConstructionForma2ContractPosition({
					...contract,
					positionId: row.id,
				});
			}
			setOpen(false);
			refreshForma2();
			toast.success(additional ? t.additionalWorkSaved : t.contractUpdated);
		} catch (error) {
			toast.error(error instanceof Error ? error.message : t.saveError);
		} finally {
			setSaving(false);
		}
	};

	const inputFields = [
		{
			key: "plannedQuantity" as const,
			label: t.contractQuantity,
		},
		{ key: "plannedWorkCost" as const, label: t.plannedWork },
		{ key: "plannedMaterialCost" as const, label: t.plannedMaterials },
		{ key: "plannedMechanismCost" as const, label: t.plannedMechanisms },
	];

	return (
		<Dialog
			open={open}
			onOpenChange={(nextOpen) => {
				if (saving) return;
				if (nextOpen) {
					setFields(fieldsFromRow(row));
					if (!row) requestId.current = crypto.randomUUID();
				}
				setOpen(nextOpen);
			}}
		>
			<DialogTrigger asChild>
				<Button
					type="button"
					variant={row ? "ghost" : "outline"}
					size={row ? "icon" : "sm"}
					className={row ? "size-7 shrink-0" : undefined}
					title={buttonLabel}
					aria-label={buttonLabel}
				>
					{row ? (
						<Pencil className="size-3.5" />
					) : (
						<>
							<Plus className="size-4" /> {buttonLabel}
						</>
					)}
				</Button>
			</DialogTrigger>
			<DialogContent
				className={
					additional
						? "max-h-[90dvh] overflow-y-auto sm:max-w-xl"
						: "sm:max-w-xl"
				}
			>
				<form onSubmit={save} className="contents">
					<DialogHeader>
						<DialogTitle>
							{additional
								? row
									? t.editAdditionalWork
									: t.additionalWorkTitle
								: t.editContractTitle}
						</DialogTitle>
						<DialogDescription>
							{additional
								? canSetPlan
									? t.additionalWorkDescription
									: t.additionalWorkBasicDescription
								: `${row?.code ? `${row.code} ` : ""}${row?.name}. ${t.editContractDescription}`}
						</DialogDescription>
					</DialogHeader>
					<div className="grid gap-4 sm:grid-cols-2">
						{additional && (
							<>
								<div className="space-y-2 sm:col-span-2">
									<Label htmlFor={`${id}-name`}>{t.additionalWorkName}</Label>
									<Input
										id={`${id}-name`}
										required
										maxLength={180}
										value={fields.name}
										disabled={saving}
										onChange={(event) =>
											setFields((current) => ({
												...current,
												name: event.target.value,
											}))
										}
									/>
								</div>
								<div className="space-y-2 sm:col-span-2">
									<Label htmlFor={`${id}-unit`}>{t.additionalWorkUnit}</Label>
									<select
										id={`${id}-unit`}
										required
										className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm shadow-xs outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:opacity-50"
										value={selectedUnit}
										disabled={saving || unitLocked}
										aria-describedby={
											unitLocked ? `${id}-unit-locked` : undefined
										}
										onChange={(event) =>
											setFields((current) => ({
												...current,
												unit: event.target.value,
											}))
										}
									>
										<option value="">{t.additionalWorkSelectUnit}</option>
										{unitOptions.map((unit) => (
											<option key={unit} value={unit}>
												{unit}
											</option>
										))}
									</select>
									{unitLocked && (
										<p
											id={`${id}-unit-locked`}
											className="text-xs text-muted-foreground"
										>
											{t.additionalWorkUnitLocked}
										</p>
									)}
								</div>
							</>
						)}
						{canSetPlan && (
							<>
								{inputFields.map((field) => {
									const inputId = `${id}-${field.key}`;
									return (
										<div key={field.key} className="space-y-2">
											<Label htmlFor={inputId}>{field.label}</Label>
											<Input
												id={inputId}
												type="number"
												min={field.key === "plannedQuantity" ? "0" : undefined}
												step="any"
												value={fields[field.key]}
												onChange={(event) => {
													const value = event.target.value;
													if (field.key === "plannedQuantity") {
														setFields((current) => ({
															...current,
															plannedQuantity: value,
														}));
													} else {
														updateComponent(field.key, value);
													}
												}}
												disabled={saving}
											/>
										</div>
									);
								})}
								<div className="space-y-2 sm:col-span-2">
									<Label htmlFor={`${id}-plannedTotalCost`}>
										{t.plannedTotal}
									</Label>
									<Input
										id={`${id}-plannedTotalCost`}
										type="number"
										step="any"
										value={fields.plannedTotalCost}
										onChange={(event) =>
											setFields((current) => ({
												...current,
												plannedTotalCost: event.target.value,
											}))
										}
										disabled={saving}
									/>
								</div>
							</>
						)}
					</div>
					<DialogFooter>
						<DialogClose asChild>
							<Button type="button" variant="outline" disabled={saving}>
								{t.cancel}
							</Button>
						</DialogClose>
						<Button type="submit" disabled={saving}>
							{saving ? <Loader2 className="size-4 animate-spin" /> : null}
							{saving ? t.saving : t.save}
						</Button>
					</DialogFooter>
				</form>
			</DialogContent>
		</Dialog>
	);
}
