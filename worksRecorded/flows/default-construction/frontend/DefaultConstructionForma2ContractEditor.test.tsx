import {
	fireEvent,
	render,
	screen,
	waitFor,
	within,
} from "@testing-library/react";
import { toast } from "sonner";
import type { Forma2ResultRow } from "@/flows/default-construction/lib/forma2-analytics";
import { DefaultConstructionForma2ContractEditor } from "./DefaultConstructionForma2ContractEditor";

const mockRefresh = jest.fn();
const mockUpdateContractPosition = jest.fn();
const mockSaveAdditionalWork = jest.fn();

jest.mock("next/navigation", () => ({
	useRouter: () => ({ refresh: mockRefresh }),
}));

jest.mock(
	"@/flows/default-construction/backend/forma2-analytics-actions",
	() => ({
		updateDefaultConstructionForma2ContractPosition: (...args: unknown[]) =>
			mockUpdateContractPosition(...args),
		saveSbStommeForma2AdditionalWork: (...args: unknown[]) =>
			mockSaveAdditionalWork(...args),
	}),
);

jest.mock("sonner", () => ({
	toast: { success: jest.fn(), error: jest.fn() },
}));

const row: Forma2ResultRow = {
	id: "position-1",
	code: "1.1",
	categoryCode: "1",
	categoryName: "Category",
	name: "Wall work",
	kind: "work",
	parentId: null,
	sourceRow: 10,
	unit: "m2",
	plannedQuantity: 5,
	actualQuantity: null,
	excludedQuantityRecords: 0,
	laborNormHoursPerUnit: null,
	hourlyRate: null,
	plannedWorkCost: 10,
	plannedMaterialCost: 20,
	plannedMechanismCost: 3,
	plannedTotalCost: 33,
	actualWorkCost: 0,
	actualMaterialCost: 0,
	actualMechanismCost: 0,
	actualTotalCost: 0,
	variance: 33,
	assignedRecords: 0,
};

const additionalRow: Forma2ResultRow = {
	...row,
	code: "PD-1",
	additionalWork: true,
};

describe("DefaultConstructionForma2ContractEditor", () => {
	beforeEach(() => {
		mockRefresh.mockReset();
		mockUpdateContractPosition.mockReset();
		mockUpdateContractPosition.mockResolvedValue({ position: row });
		mockSaveAdditionalWork.mockReset();
		mockSaveAdditionalWork.mockResolvedValue({ position: additionalRow });
		jest.mocked(toast.error).mockClear();
	});

	it("recalculates the total and saves edited contract values", async () => {
		render(
			<DefaultConstructionForma2ContractEditor siteId="site-1" row={row} />,
		);

		fireEvent.click(
			screen.getByRole("button", { name: "Edit contract values" }),
		);
		fireEvent.change(screen.getByLabelText("Contract work"), {
			target: { value: "-15" },
		});
		expect(screen.getByLabelText("Contract total")).toHaveValue(8);
		fireEvent.change(screen.getByLabelText("Contract total"), {
			target: { value: "-10" },
		});
		fireEvent.click(screen.getByRole("button", { name: "Save" }));

		await waitFor(() =>
			expect(mockUpdateContractPosition).toHaveBeenCalledWith({
				siteId: "site-1",
				positionId: row.id,
				plannedQuantity: 5,
				plannedWorkCost: -15,
				plannedMaterialCost: 20,
				plannedMechanismCost: 3,
				plannedTotalCost: -10,
			}),
		);
		expect(mockRefresh).toHaveBeenCalledTimes(1);
	});

	it("offers supported and project-specific units when creating additional work", async () => {
		render(
			<DefaultConstructionForma2ContractEditor
				siteId="site-1"
				organizationLanguage="lv"
				projectUnits={["tim"]}
			/>,
		);
		fireEvent.click(screen.getByRole("button", { name: "Pievienot darbu" }));
		const unit = screen.getByRole("combobox", { name: "Mērvienība" });
		expect(within(unit).getByRole("option", { name: "m²" })).toBeVisible();
		expect(within(unit).getByRole("option", { name: "tim" })).toBeVisible();
		expect(
			within(unit).queryByRole("option", { name: "random unit" }),
		).toBeNull();
		fireEvent.change(screen.getByLabelText("Darba nosaukums"), {
			target: { value: "Papildu darbs" },
		});
		fireEvent.change(unit, { target: { value: "tim" } });
		fireEvent.click(screen.getByRole("button", { name: "Saglabāt" }));
		await waitFor(() =>
			expect(mockSaveAdditionalWork).toHaveBeenCalledWith(
				expect.objectContaining({ unit: "tim", name: "Papildu darbs" }),
			),
		);
	});

	it("keeps an existing unit locked for recorded work while saving other edits", async () => {
		render(
			<DefaultConstructionForma2ContractEditor
				siteId="site-1"
				row={{ ...additionalRow, unit: "elements", assignedRecords: 2 }}
				organizationLanguage="lv"
			/>,
		);
		fireEvent.click(
			screen.getByRole("button", { name: "Labot papildu darbu" }),
		);
		const unit = screen.getByRole("combobox", { name: "Mērvienība" });
		expect(unit).toBeDisabled();
		expect(unit).toHaveValue("elements");
		expect(screen.getByText(/Mērvienību vairs nevar mainīt/)).toBeVisible();
		fireEvent.change(screen.getByLabelText("Darba nosaukums"), {
			target: { value: "Precizēts darbs" },
		});
		fireEvent.click(screen.getByRole("button", { name: "Saglabāt" }));
		await waitFor(() =>
			expect(mockSaveAdditionalWork).toHaveBeenCalledWith(
				expect.objectContaining({
					positionId: additionalRow.id,
					unit: "elements",
					name: "Precizēts darbs",
				}),
			),
		);
		expect(mockRefresh).toHaveBeenCalledTimes(1);
	});

	it("keeps the editor open with an explanation if a unit change is refused after opening it", async () => {
		mockSaveAdditionalWork.mockResolvedValueOnce({ notice: "unit-in-use" });
		render(
			<DefaultConstructionForma2ContractEditor
				siteId="site-1"
				row={additionalRow}
				organizationLanguage="lv"
			/>,
		);
		fireEvent.click(
			screen.getByRole("button", { name: "Labot papildu darbu" }),
		);
		const dialog = screen.getByRole("dialog");
		const unit = within(dialog).getByRole("combobox", { name: "Mērvienība" });
		fireEvent.change(unit, { target: { value: "gab" } });
		fireEvent.click(within(dialog).getByRole("button", { name: "Saglabāt" }));
		await waitFor(() =>
			expect(toast.error).toHaveBeenCalledWith(
				expect.stringContaining("Mērvienību vairs nevar mainīt"),
			),
		);
		expect(dialog).toBeVisible();
		expect(mockRefresh).not.toHaveBeenCalled();
		fireEvent.change(unit, { target: { value: additionalRow.unit } });
		fireEvent.click(within(dialog).getByRole("button", { name: "Saglabāt" }));
		await waitFor(() => expect(dialog).not.toBeInTheDocument());
		expect(mockRefresh).toHaveBeenCalledTimes(1);
	});
});
