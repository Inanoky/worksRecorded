import {
	fireEvent,
	render,
	screen,
	waitFor,
	within,
} from "@testing-library/react";
import { writeFile } from "xlsx";
import {
	clearDefaultConstructionForma2Import,
	saveSbStommeForma2AdditionalWork,
} from "../backend/forma2-analytics-actions";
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
	saveSbStommeForma2AdditionalWork: jest.fn(async () => ({})),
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

it("lets a site manager add and edit additional work while the imported contract is read-only", async () => {
	const extra = {
		...data.clientCosts.positions[0],
		id: "extra",
		code: "PD-1",
		name: "Papildu paneļu montāža",
		additionalWork: true,
	};
	render(
		<DefaultConstructionForma2View
			siteId="pilot"
			data={{
				...data,
				clientCosts: {
					...data.clientCosts,
					positions: [...data.clientCosts.positions, extra],
				},
			}}
			organizationLanguage="lv"
			readOnly
			canDeleteImport={false}
			showAdditionalWorks
			canManageAdditionalWorks
		/>,
	);
	expect(screen.queryByRole("button", { name: "Labot līguma vērtības" })).not.toBeInTheDocument();
	expect(screen.queryByRole("button", { name: "Dzēst importu" })).not.toBeInTheDocument();
	expect(screen.getByRole("button", { name: "Pievienot darbu" })).toBeVisible();
	fireEvent.click(screen.getByRole("button", { name: "Labot papildu darbu" }));
	fireEvent.change(screen.getByLabelText("Darba nosaukums"), {
		target: { value: "Precizēta paneļu montāža" },
	});
	fireEvent.click(screen.getByRole("button", { name: "Saglabāt" }));
	await waitFor(() =>
		expect(saveSbStommeForma2AdditionalWork).toHaveBeenCalledWith(
			expect.objectContaining({ siteId: "pilot", positionId: extra.id, name: "Precizēta paneļu montāža" }),
		),
	);
});

it("offers an additional-work section without a Forma 2 import and saves a manually entered work", async () => {
	render(
		<DefaultConstructionForma2View
			siteId="pilot"
			data={{
				siteName: "Pilotprojekts",
				document: null,
				resultRows: [],
				clientCosts: { positions: [], sources: [], allocations: [] },
			}}
			organizationLanguage="lv"
			showAdditionalWorks
		/>,
	);
	const table = screen.getByRole("table");
	expect(within(table).getByText("Papildu darbi")).toBeVisible();
	fireEvent.click(
		within(table).getByRole("button", { name: "Pievienot darbu" }),
	);
	fireEvent.change(screen.getByLabelText("Darba nosaukums"), {
		target: { value: "Papildu paneļu montāža" },
	});
	fireEvent.change(screen.getByLabelText("Mērvienība"), {
		target: { value: "m²" },
	});
	fireEvent.click(screen.getByRole("button", { name: "Saglabāt" }));
	await waitFor(() =>
		expect(saveSbStommeForma2AdditionalWork).toHaveBeenCalledWith(
			expect.objectContaining({
				siteId: "pilot",
				name: "Papildu paneļu montāža",
				unit: "m²",
				plannedQuantity: null,
				requestId: expect.any(String),
			}),
		),
	);
});

it.each([
	{ project: "Līmeni", showAdditionalWorks: false },
	{ project: "SB Stomme", showAdditionalWorks: true },
])(
	"includes additional works in the same table and all cost totals for $project",
	({ showAdditionalWorks }) => {
		const extra = {
			...data.clientCosts.positions[0],
			id: "extra",
			code: "PD-1",
			categoryCode: "PD",
			categoryName: "Papildu darbi",
			name: "Papildu paneļu montāža",
			additionalWork: showAdditionalWorks,
			plannedWorkCost: 200,
			plannedMaterialCost: 30,
			plannedMechanismCost: 20,
			plannedTotalCost: 250,
		};
		const sources = [
			{
				id: "original-work",
				type: "work" as const,
				selectedPositionId: "floor",
				label: "Betonēšana",
				secondaryLabel: "",
				date: null,
				unit: "m²",
				quantity: 15,
				hours: 10,
				actualCost: 300,
			},
			{
				id: "extra-work",
				type: "work" as const,
				selectedPositionId: extra.id,
				label: extra.name,
				secondaryLabel: "",
				date: null,
				unit: "m²",
				quantity: 3,
				hours: 2,
				actualCost: 75,
			},
			{
				id: "extra-material",
				type: "material" as const,
				selectedPositionId: extra.id,
				label: "Materiāli",
				secondaryLabel: "",
				date: null,
				unit: "gab.",
				quantity: 1,
				hours: null,
				actualCost: 15,
			},
			{
				id: "extra-mechanism",
				type: "material" as const,
				label: "Mehānismi",
				secondaryLabel: "",
				date: null,
				unit: "h",
				quantity: 1,
				hours: null,
				actualCost: 7,
			},
		];
		const { data: combined } = calculateForma2Results({
			siteName: data.siteName,
			document: data.document,
			clientCosts: {
				positions: [data.clientCosts.positions[0], extra],
				sources,
				allocations: [
					{
						sourceId: "extra-mechanism",
						sourceType: "material",
						positionId: extra.id,
						method: "manual",
						confidence: null,
						assignedAt: "2026-12-18",
						costKind: "mechanism",
					},
				],
			},
		});
		render(
			<DefaultConstructionForma2View
				siteId="pilot"
				data={combined}
				organizationLanguage="lv"
				showAdditionalWorks={showAdditionalWorks}
				readOnly
			/>,
		);
		const table = screen.getByRole("table");
		expect(within(table).getByText(/Betonēšana/)).toBeVisible();
		expect(within(table).getByText(/Papildu darbi/)).toBeVisible();
		expect(
			within(table).getByText(/PD-1.*Papildu paneļu montāža/),
		).toBeVisible();
		const currency = new Intl.NumberFormat("lv-LV", {
			style: "currency",
			currency: "EUR",
			minimumFractionDigits: 2,
			maximumFractionDigits: 2,
		});
		const totalRows = within(table)
			.getAllByRole("row")
			.filter((row) => within(row).queryByRole("cell", { name: "Kopā" }));
		expect(totalRows).toHaveLength(2);
		for (const row of totalRows) {
			expect(
				within(row)
					.getAllByRole("cell")
					.map((cell) => cell.textContent),
			).toEqual([
				"Kopā",
				...[1000, 30, 20, 1050, 375, 15, 7, 397, 653].map((amount) =>
					currency.format(amount),
				),
			]);
		}
		expect(screen.getByText(/Darba izmaksas kopā/).textContent).toContain(
			currency.format(375),
		);
		expect(
			screen.queryByRole("button", { name: "Pievienot darbu" }),
		).not.toBeInTheDocument();
	},
);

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
