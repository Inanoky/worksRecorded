import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import * as XLSX from "xlsx";
import {
	buildForma2AnalyticsView,
	type Forma2Position,
} from "../lib/forma2-analytics";
import { getForma2AnalyticsCopy } from "../lib/forma2-analytics-copy";
import { DefaultConstructionForma2Export } from "./DefaultConstructionForma2Export";

jest.mock("xlsx", () => ({
	...jest.requireActual("xlsx"),
	writeFile: jest.fn(),
}));
jest.mock("sonner", () => ({ toast: { error: jest.fn() } }));

describe("Forma 2 quantity export", () => {
	it.each(["en", "lv"])(
		"exports both numeric quantities and correctly aligned costs in %s",
		async (language) => {
			jest.mocked(XLSX.writeFile).mockClear();
			const position: Forma2Position = {
				id: "work",
				code: "1",
				categoryCode: "",
				categoryName: "",
				name: "Floor",
				kind: "work",
				parentId: null,
				sourceRow: 1,
				unit: "m2",
				plannedQuantity: 67,
				laborNormHoursPerUnit: null,
				hourlyRate: null,
				plannedWorkCost: 100,
				plannedMaterialCost: 0,
				plannedMechanismCost: 0,
				plannedTotalCost: 999,
			};
			const view = buildForma2AnalyticsView({
				positions: [position],
				sources: [
					{
						id: "diary",
						type: "work",
						selectedPositionId: position.id,
						label: "Floor",
						secondaryLabel: "",
						date: null,
						unit: "m2",
						quantity: 74.67,
						hours: null,
						actualCost: 120,
					},
				],
				allocations: [],
			});
			view.resultRows[0].excludedQuantityRecords = 1;
			const t = getForma2AnalyticsCopy(language);
			render(
				<DefaultConstructionForma2Export
					siteName="Test"
					document={null}
					rows={view.resultRows}
					organizationLanguage={language}
				/>,
			);
			fireEvent.click(screen.getByRole("button", { name: t.exportExcel }));
			await waitFor(() => expect(XLSX.writeFile).toHaveBeenCalledTimes(1));
			const workbook = jest.mocked(XLSX.writeFile).mock.calls[0][0];
			const sheet = workbook.Sheets["Forma 2"];
			expect(sheet.E4.v).toBe(t.contractQuantity);
			expect(sheet.F4.v).toBe(t.actualQuantity);
			expect(sheet.E5).toMatchObject({ v: 67, t: "n", z: "0.00" });
			expect(sheet.F5).toMatchObject({ v: 74.67, t: "n", z: "0.00" });
			expect(sheet.F5.c?.[0].t).toBe(
				t.quantityExcluded.replace("{count}", "1"),
			);
			expect(sheet.G5).toMatchObject({ v: 100, z: "€ #,##0.00" });
			expect(sheet.K5).toMatchObject({ v: 120, z: "€ #,##0.00" });
			expect(sheet.P5.v).toBe(1);
			expect(sheet.O5.v).toBe(-20);
			expect(sheet.O6.v).toBe(-20);
			expect(sheet.E6).toBeUndefined();
			expect(sheet.F6).toBeUndefined();
			expect(sheet["!autofilter"]?.ref).toBe("A4:P5");
			expect(sheet["!cols"]).toHaveLength(16);
		},
	);
});

it("exports a separate nonconformities worksheet even before an estimate is imported", async () => {
	jest.mocked(XLSX.writeFile).mockClear();
	render(
		<DefaultConstructionForma2Export
			siteName="MyOrg"
			document={null}
			rows={[]}
			organizationLanguage="lv"
			nonconformities={[
				{
					id: "ed55c513-a179-4ac8-930e-73b3e853566b",
					revision: 1,
					description: "Nepareizi uzstādīti paneļi",
					quantity: 12.5,
					unit: "m2",
					pricing: { kind: "hourly", hours: 3.5, rate: 42 },
					createdAt: "2026-12-18T10:00:00.000Z",
					updatedAt: "2026-12-18T10:00:00.000Z",
					createdBy: "manager",
					updatedBy: "manager",
				},
			]}
		/>,
	);
	fireEvent.click(screen.getByRole("button", { name: "Eksportēt uz Excel" }));
	await waitFor(() => expect(XLSX.writeFile).toHaveBeenCalledTimes(1));
	const workbook = jest.mocked(XLSX.writeFile).mock.calls[0][0];
	expect(workbook.SheetNames).toEqual(["Forma 2", "Neatbilstības"]);
	const worksheet = workbook.Sheets.Neatbilstības;
	expect(worksheet.A2.v).toBe("Nepareizi uzstādīti paneļi");
	expect(worksheet.B2).toMatchObject({ v: 12.5, t: "n" });
	expect(worksheet.C2.v).toBe("m²");
	expect(worksheet.E2).toMatchObject({ v: 3.5, t: "n" });
	expect(worksheet.F2).toMatchObject({ v: 42, t: "n" });
	expect(worksheet.G2.v).toBe(147);
	expect(worksheet.G3.v).toBe(147);
	expect(workbook.Sheets["Forma 2"].N5.v).toBe(0);
});
