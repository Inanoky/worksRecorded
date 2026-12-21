"use client";

import { Download, Loader2 } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
	calculateForma2MoneyTotals,
	type Forma2ResultRow,
} from "@/flows/default-construction/lib/forma2-analytics";
import {
	getForma2AnalyticsCopy,
	getForma2AnalyticsLocale,
} from "@/flows/default-construction/lib/forma2-analytics-copy";
import {
	type SbStommeForma2Nonconformity,
	sbStommeNonconformityCost,
	sbStommeNonconformityTotal,
	sbStommeNonconformityUnitLabel,
} from "@/flows/sbstomme-construction/forma2-nonconformities";

type DocumentMetadata = {
	fileName: string;
	sheetName: string;
} | null;

function safeFileNamePart(value: string) {
	return (
		value
			.trim()
			.replace(/[<>:"/\\|?*]+/g, "-")
			.replace(/\s+/g, "-")
			.replace(/-+/g, "-")
			.replace(/^-|-$/g, "") || "Site"
	);
}

function nonconformitiesWorksheet(
	XLSX: typeof import("xlsx"),
	records: SbStommeForma2Nonconformity[],
	t: ReturnType<typeof getForma2AnalyticsCopy>,
	latvian: boolean,
) {
	const pricingLabels = {
		fixed: t.nonconformityFixed,
		unit: t.nonconformityPerUnit,
		hourly: t.nonconformityHourly,
	};
	const sheet = XLSX.utils.aoa_to_sheet([
		[
			t.nonconformityDescription,
			t.nonconformityQuantity,
			t.additionalWorkUnit,
			t.nonconformityPricing,
			t.nonconformityHours,
			t.nonconformityRate,
			t.nonconformityCost,
		],
		...records.map((record) => [
			record.description,
			record.quantity,
			sbStommeNonconformityUnitLabel(record.unit, latvian),
			pricingLabels[record.pricing.kind],
			record.pricing.kind === "hourly" ? record.pricing.hours : null,
			record.pricing.kind === "fixed" ? null : record.pricing.rate,
			sbStommeNonconformityCost(record),
		]),
		[
			t.nonconformityTotal,
			null,
			null,
			null,
			null,
			null,
			sbStommeNonconformityTotal(records),
		],
	]);
	sheet["!cols"] = [
		{ wch: 56 },
		{ wch: 14 },
		{ wch: 14 },
		{ wch: 22 },
		{ wch: 18 },
		{ wch: 18 },
		{ wch: 22 },
	];
	for (let row = 1; row <= records.length + 1; row += 1) {
		for (const column of [1, 4, 5, 6]) {
			const cell = sheet[XLSX.utils.encode_cell({ r: row, c: column })];
			if (cell)
				cell.z =
					column === 6
						? "€ #,##0.00"
						: column === 5
							? "€ #,##0.00####"
							: "0.00####";
		}
	}
	return sheet;
}

export function DefaultConstructionForma2Export({
	siteName,
	document,
	rows,
	nonconformities = [],
	organizationLanguage,
}: {
	siteName: string;
	document: DocumentMetadata;
	rows: Forma2ResultRow[];
	nonconformities?: SbStommeForma2Nonconformity[];
	organizationLanguage?: string | null;
}) {
	const t = getForma2AnalyticsCopy(organizationLanguage);
	const [exporting, setExporting] = useState(false);

	const exportToExcel = async () => {
		if ((!rows.length && !nonconformities.length) || exporting) return;
		setExporting(true);
		try {
			const XLSX = await import("xlsx");
			const totals = calculateForma2MoneyTotals(rows);
			const assignedRecords = rows
				.filter((row) => !row.parentId)
				.reduce((sum, row) => sum + row.assignedRecords, 0);
			const typeLabel = {
				work: t.work,
				material: t.material,
				mechanism: t.mechanism,
			};
			const headers = [
				t.category,
				t.codeAndName,
				t.type,
				t.unit,
				t.contractQuantity,
				t.actualQuantity,
				t.plannedWork,
				t.plannedMaterials,
				t.plannedMechanisms,
				t.plannedTotal,
				t.actualWork,
				t.actualMaterials,
				t.actualMechanisms,
				t.actualTotal,
				t.remaining,
				t.recordsAssigned,
			];
			const positionRows = rows.map((row) => [
				[row.categoryCode, row.categoryName].filter(Boolean).join(" "),
				`${row.parentId ? "  - " : ""}${row.code ? `${row.code} ` : ""}${row.name}`,
				typeLabel[row.kind],
				row.unit,
				row.plannedQuantity,
				row.actualQuantity,
				row.plannedWorkCost,
				row.plannedMaterialCost,
				row.plannedMechanismCost,
				row.plannedTotalCost,
				row.actualWorkCost,
				row.actualMaterialCost,
				row.actualMechanismCost,
				row.actualTotalCost,
				row.variance,
				row.assignedRecords,
			]);
			const totalRow = [
				"",
				t.total,
				"",
				"",
				null,
				null,
				totals.plannedWorkCost,
				totals.plannedMaterialCost,
				totals.plannedMechanismCost,
				totals.plannedTotalCost,
				totals.actualWorkCost,
				totals.actualMaterialCost,
				totals.actualMechanismCost,
				totals.actualTotalCost,
				totals.variance,
				assignedRecords,
			];
			const documentLabel = document
				? `${document.fileName} - ${document.sheetName}`
				: "Forma 2";
			const worksheet = XLSX.utils.aoa_to_sheet([
				[`${t.results} - ${siteName}`],
				[documentLabel],
				[],
				headers,
				...positionRows,
				totalRow,
			]);
			const headerRowIndex = 3;
			const firstDataRowIndex = headerRowIndex + 1;
			const totalRowIndex = firstDataRowIndex + positionRows.length;
			worksheet["!merges"] = [
				{ s: { r: 0, c: 0 }, e: { r: 0, c: headers.length - 1 } },
				{ s: { r: 1, c: 0 }, e: { r: 1, c: headers.length - 1 } },
			];
			worksheet["!autofilter"] = {
				ref: `A${headerRowIndex + 1}:P${totalRowIndex}`,
			};
			worksheet["!cols"] = [
				{ wch: 28 },
				{ wch: 64 },
				{ wch: 14 },
				{ wch: 12 },
				{ wch: 18 },
				{ wch: 18 },
				{ wch: 18 },
				{ wch: 20 },
				{ wch: 18 },
				{ wch: 18 },
				{ wch: 20 },
				{ wch: 18 },
				{ wch: 18 },
				{ wch: 18 },
				{ wch: 18 },
				{ wch: 18 },
			];
			for (
				let rowIndex = firstDataRowIndex;
				rowIndex <= totalRowIndex;
				rowIndex += 1
			) {
				for (const columnIndex of [4, 5]) {
					const quantityCell =
						worksheet[XLSX.utils.encode_cell({ r: rowIndex, c: columnIndex })];
					if (quantityCell) quantityCell.z = "0.00";
				}
				const row = rows[rowIndex - firstDataRowIndex];
				if (row?.excludedQuantityRecords > 0) {
					const address = XLSX.utils.encode_cell({ r: rowIndex, c: 5 });
					worksheet[address] ??= { t: "s", v: "—" };
					worksheet[address].c = [
						{
							a: "WorksRecorded",
							t: t.quantityExcluded.replace(
								"{count}",
								String(row.excludedQuantityRecords),
							),
						},
					];
				}
				for (let columnIndex = 6; columnIndex <= 14; columnIndex += 1) {
					const cell =
						worksheet[XLSX.utils.encode_cell({ r: rowIndex, c: columnIndex })];
					if (cell) cell.z = "€ #,##0.00";
				}
			}
			const workbook = XLSX.utils.book_new();
			XLSX.utils.book_append_sheet(workbook, worksheet, "Forma 2");
			if (nonconformities.length) {
				XLSX.utils.book_append_sheet(
					workbook,
					nonconformitiesWorksheet(
						XLSX,
						nonconformities,
						t,
						getForma2AnalyticsLocale(organizationLanguage).startsWith("lv"),
					),
					t.nonconformities,
				);
			}
			const datePart = new Date().toISOString().slice(0, 10);
			XLSX.writeFile(
				workbook,
				`Forma-2-${safeFileNamePart(siteName)}-${datePart}.xlsx`,
			);
		} catch {
			toast.error(t.exportError);
		} finally {
			setExporting(false);
		}
	};

	return (
		<Button
			type="button"
			variant="outline"
			onClick={exportToExcel}
			disabled={(!rows.length && !nonconformities.length) || exporting}
			className="shrink-0"
		>
			{exporting ? (
				<Loader2 className="size-4 animate-spin" />
			) : (
				<Download className="size-4" />
			)}
			{exporting ? t.exportingExcel : t.exportExcel}
		</Button>
	);
}
