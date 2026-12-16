import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { writeFile } from "xlsx";
import { clearDefaultConstructionForma2Import } from "../backend/forma2-analytics-actions";
import { calculateForma2Results } from "../lib/forma2-results";
import { DefaultConstructionForma2View } from "./DefaultConstructionForma2View";

jest.mock("next/navigation", () => ({
	useRouter: () => ({ refresh: jest.fn() }),
}));
jest.mock("xlsx", () => ({
	...jest.requireActual("xlsx"),
	writeFile: jest.fn(),
}));
jest.mock("../backend/forma2-analytics-actions", () => ({
	clearDefaultConstructionForma2Import: jest.fn(async () => ({
		removedWorks: 1,
	})),
}));
jest.mock("./DefaultConstructionForma2TableScroll", () => ({
	DefaultConstructionForma2TableScroll: ({
		children,
	}: {
		children: React.ReactNode;
	}) => children,
}));

const { data } = calculateForma2Results({
	siteName: "Pilotprojekts",
	document: {
		id: "document",
		fileName: "Tāme.xlsx",
		sheetName: "Darbi",
		importedAt: "2026-12-16",
		positionCount: 1,
	},
	clientCosts: {
		positions: [
			{
				id: "floor",
				kind: "work",
				code: "B11",
				categoryCode: "",
				categoryName: "",
				name: "Betonēšana",
				parentId: null,
				sourceRow: 1,
				unit: "m²",
				plannedQuantity: 40,
				laborNormHoursPerUnit: 1,
				hourlyRate: 20,
				plannedWorkCost: 800,
				plannedMaterialCost: 0,
				plannedMechanismCost: 0,
				plannedTotalCost: 800,
			},
		],
		sources: [],
		allocations: [],
	},
});

afterEach(() => {
	jest.clearAllMocks();
	jest.restoreAllMocks();
});

it("exports an Excel workbook from the site manager's read-only view", async () => {
	render(
		<DefaultConstructionForma2View
			siteId="pilot"
			data={data}
			organizationLanguage="lv"
			readOnly
			canDeleteImport={false}
		/>,
	);
	expect(
		screen.queryByRole("button", { name: "Dzēst importu" }),
	).not.toBeInTheDocument();
	fireEvent.click(screen.getByRole("button", { name: "Eksportēt uz Excel" }));
	await waitFor(() =>
		expect(writeFile).toHaveBeenCalledWith(
			expect.objectContaining({ SheetNames: ["Forma 2"] }),
			expect.stringMatching(/^Forma-2-Pilotprojekts-.*\.xlsx$/),
		),
	);
});

it("hides deletion in an editable view without permission", () => {
	render(
		<DefaultConstructionForma2View
			siteId="pilot"
			data={data}
			organizationLanguage="lv"
			canDeleteImport={false}
		/>,
	);
	expect(screen.getByRole("button", { name: "Aizstāt Formu 2" })).toBeVisible();
	expect(
		screen.queryByRole("button", { name: "Dzēst importu" }),
	).not.toBeInTheDocument();
});

it("requires confirmation before submitting an allowed deletion", async () => {
	const confirm = jest
		.spyOn(window, "confirm")
		.mockReturnValueOnce(false)
		.mockReturnValueOnce(true);
	render(
		<DefaultConstructionForma2View
			siteId="pilot"
			data={data}
			organizationLanguage="lv"
			canDeleteImport
		/>,
	);
	const deleteButton = screen.getByRole("button", { name: "Dzēst importu" });
	fireEvent.click(deleteButton);
	expect(clearDefaultConstructionForma2Import).not.toHaveBeenCalled();
	fireEvent.click(deleteButton);
	await waitFor(() =>
		expect(clearDefaultConstructionForma2Import).toHaveBeenCalledWith("pilot"),
	);
	expect(confirm).toHaveBeenCalledTimes(2);
});
