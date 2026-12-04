import { fireEvent, render, screen, within } from "@testing-library/react";
import { getNavLinks } from "@/components/dashboard/NavLinks";
import {
	emptyZtcComparisonTotals,
	sumZtcComparisonTasks,
	ZTC_PROJECT_COMPARISON_VERSION,
	type ZtcComparisonSummary,
	type ZtcComparisonTask,
	type ZtcComparisonTotals,
} from "@/flows/ztc-production/lib/ztc-project-comparison";
import { FLOW_MODULE_KEYS } from "@/lib/flows/types";
import { ZtcProjectComparisonPage } from "./ZtcProjectComparisonPage";

const mockState = jest.fn();
const mockRefresh = jest.fn();
jest.mock("./useZtcProjectComparison", () => ({
	useZtcProjectComparison: () => mockState(),
}));
jest.mock("@/components/fima/FimaProjectNavigationLink", () => ({
	FimaProjectNavigationLink: (
		props: React.AnchorHTMLAttributes<HTMLAnchorElement>,
	) => <a {...props} />,
}));

function task(
	key: string,
	patch: Partial<ZtcComparisonTask> = {},
): ZtcComparisonTask {
	const value = {
		...emptyZtcComparisonTotals(),
		key,
		name: key,
		unit: "m2",
		records: 1,
		comparedRecords: 1,
		quantityRecords: 1,
		hours: 12,
		comparedHours: 12,
		plannedHours: 10,
		quantity: 20,
		pay: 100,
		...patch,
	};
	return { ...value, summary: summary(value) };
}

function summary(
	total: ZtcComparisonTotals,
	additionalHours = 0,
	additionalPay = 0,
): ZtcComparisonSummary {
	return {
		elementM2: 20,
		technicalHours: total.comparedHours,
		hours: total.hours + additionalHours,
		money: total.pay + additionalPay,
		costPerM2: (total.pay + additionalPay) / 20,
		laborNormTotal: {
			hours: total.comparedHours,
			amount: total.quantity,
			plannedHours: total.comparedRecords ? total.plannedHours : null,
			hoursDifference: total.comparedRecords
				? total.comparedHours - total.plannedHours
				: null,
			actual: total.comparedRecords ? total.comparedHours / 20 : null,
			planned: total.comparedRecords ? total.plannedHours / 20 : null,
			difference: total.comparedRecords
				? (total.comparedHours - total.plannedHours) / 20
				: null,
		},
	};
}

function project(
	key: string,
	name: string,
	tasks: ZtcComparisonTask[],
	additionalHours: number,
	additionalPay: number,
) {
	return {
		key,
		name,
		tasks,
		additionalHours,
		additionalPay,
		summary: summary(
			sumZtcComparisonTasks(tasks),
			additionalHours,
			additionalPay,
		),
	};
}
function state() {
	return {
		loading: false,
		refreshing: false,
		denied: false,
		error: null,
		refresh: mockRefresh,
		data: {
			version: ZTC_PROJECT_COMPARISON_VERSION,
			scope: "user:org",
			checkedAt: "2026-11-30T12:00:00Z",
			sites: [
				{
					siteId: "site",
					name: "Ražotne",
					revision: "first",
					unassignedAdditionalHours: 0,
					projects: [
						project(
							"a",
							"Projekts A",
							[
								task("Sienu montāža"),
								task("Grīdu montāža", { hours: 7, comparedHours: 7 }),
							],
							4,
							20,
						),
						project(
							"b",
							"Projekts B",
							[task("Sienu montāža", { hours: 24, comparedHours: 24 })],
							2,
							10,
						),
						project(
							"c",
							"Projekts C",
							[
								task("Grīdu montāža", {
									comparedRecords: 0,
									comparedHours: 0,
									plannedHours: 0,
									unpricedRecords: 1,
								}),
							],
							0,
							0,
						),
					],
				},
			],
		},
	};
}
beforeEach(() => {
	jest.clearAllMocks();
	mockState.mockReturnValue(state());
});

it("adds a separate Latvian global navigation page only for ZTC", () => {
	expect(
		getNavLinks("en", { flowModuleKey: FLOW_MODULE_KEYS.ZTC_PRODUCTION }),
	).toContainEqual(
		expect.objectContaining({
			name: "Projektu salīdzinājums",
			href: "/dashboard/project-comparison",
		}),
	);
	for (const flowModuleKey of [
		FLOW_MODULE_KEYS.DEFAULT_CONSTRUCTION,
		FLOW_MODULE_KEYS.FIMA,
		FLOW_MODULE_KEYS.TGEM_INVOICE_APPROVAL,
	])
		expect(
			getNavLinks("lv", { flowModuleKey }).some(
				(link) => link.href === "/dashboard/project-comparison",
			),
		).toBe(false);
});

it("shows Latvian labels and sorts known overruns ahead of missing norms", () => {
	render(<ZtcProjectComparisonPage />);
	expect(
		screen.getByRole("heading", { name: "Projektu salīdzinājums" }),
	).toBeVisible();
	const rows = within(
		screen.getByRole("table", { name: "Projektu salīdzinājums" }),
	).getAllByRole("row");
	expect(rows[1]).toHaveTextContent("Projekts B");
	expect(rows[3]).toHaveTextContent("Projekts C");
	expect(within(rows[3]).getAllByText("—")).toHaveLength(3);
});

it("shows the Project Kopsavilkums fields including element area and total area cost", () => {
	render(<ZtcProjectComparisonPage />);
	const table = screen.getByRole("table", { name: "Projektu salīdzinājums" });
	expect(
		within(table)
			.getAllByRole("columnheader")
			.map((cell) => cell.textContent),
	).toEqual([
		"Projekts",
		"Elementu laukums, m²",
		"Tehniskās stundas",
		"Plānotās stundas",
		"Faktiskā izstrāde, st./m²",
		"Plānotā izstrāde, st./m²",
		"Kopējās stundas",
		"Kopējās izmaksas",
		"Izmaksas uz m²",
	]);
	const row = within(table)
		.getAllByRole("row")
		.find((row) => row.textContent?.includes("Projekts A"));
	if (!row) throw new Error("Project row missing");
	expect(
		within(row)
			.getAllByRole("cell")
			.map((cell) => cell.textContent?.replace(/\u00a0/g, " ")),
	).toEqual([
		"Projekts A",
		"20,00",
		"19,00",
		"20,00",
		"0,95",
		"1,00",
		"23,00",
		"220,00 €",
		"11,00 €",
	]);
});

it("does not substitute work quantity for missing element area", () => {
	const value = state();
	value.data.sites[0].projects[0].summary.elementM2 = null;
	value.data.sites[0].projects[0].summary.costPerM2 = null;
	mockState.mockReturnValue(value);
	render(<ZtcProjectComparisonPage />);
	const table = screen.getByRole("table", { name: "Projektu salīdzinājums" });
	const row = within(table)
		.getAllByRole("row")
		.find((row) => row.textContent?.includes("Projekts A"));
	if (!row) throw new Error("Project row missing");
	const cells = within(row).getAllByRole("cell");
	expect(cells[1]).toHaveTextContent("—");
	expect(cells[8]).toHaveTextContent("—");
});

it("filters matching work locally and shows its summary costs without another load", () => {
	render(<ZtcProjectComparisonPage />);
	fireEvent.change(screen.getByLabelText("Darbu veids"), {
		target: { value: "Sienu montāža" },
	});
	const table = screen.getByRole("table", { name: "Projektu salīdzinājums" });
	expect(within(table).queryByText("Projekts C")).not.toBeInTheDocument();
	expect(within(table).getByText("Izmaksas uz m²")).toBeVisible();
	expect(within(table).getAllByText(/5,00/)).toHaveLength(2);
	expect(mockRefresh).not.toHaveBeenCalled();
	fireEvent.change(screen.getByLabelText("Kārtošana"), {
		target: { value: "name" },
	});
	expect(within(table).getAllByRole("row")[1]).toHaveTextContent("Projekts A");
	expect(mockRefresh).not.toHaveBeenCalled();
});

it("opens a selected work breakdown and links to the source journal", () => {
	render(<ZtcProjectComparisonPage />);
	fireEvent.click(screen.getByRole("button", { name: "Projekts A" }));
	expect(
		screen.getByRole("heading", { name: "Projekts A", level: 2 }),
	).toBeVisible();
	expect(screen.getByRole("link", { name: "Atvērt žurnālu" })).toHaveAttribute(
		"href",
		"/dashboard/sites/site/dashboard",
	);
	expect(screen.getByRole("button", { name: "Projekts A" })).toHaveAttribute(
		"aria-pressed",
		"true",
	);
});

it("keeps cached results visible during refresh errors", () => {
	mockState.mockReturnValue({ ...state(), error: "Nav savienojuma" });
	render(<ZtcProjectComparisonPage />);
	expect(screen.getByRole("alert")).toHaveTextContent(
		"iepriekš saglabātie dati",
	);
	expect(
		screen.getByRole("table", { name: "Projektu salīdzinājums" }),
	).toBeVisible();
	fireEvent.click(screen.getByRole("button", { name: "Atjaunot" }));
	expect(mockRefresh).toHaveBeenCalledTimes(1);
});

it("shows an empty state and does not invent example projects", () => {
	const empty = state();
	empty.data.sites = [];
	mockState.mockReturnValue(empty);
	render(<ZtcProjectComparisonPage />);
	expect(
		screen.getByRole("heading", { name: "Nav salīdzināmu ierakstu" }),
	).toBeVisible();
	expect(screen.queryByRole("table")).not.toBeInTheDocument();
});

it("hides cached data after access is denied", () => {
	mockState.mockReturnValue({ ...state(), data: null, denied: true });
	render(<ZtcProjectComparisonPage />);
	expect(screen.getByRole("alert")).toHaveTextContent("nav piekļuves");
	expect(screen.queryByRole("table")).not.toBeInTheDocument();
});

it("keeps the comparison table visible below the chart and shares selection and filters", () => {
	render(<ZtcProjectComparisonPage />);
	const chart = screen.getByRole("region", {
		name: "Projektu salīdzinājuma grafiks",
	});
	const table = screen.getByRole("table", { name: "Projektu salīdzinājums" });
	expect(chart).toBeVisible();
	expect(table).toBeVisible();
	expect(
		chart.compareDocumentPosition(table) & Node.DOCUMENT_POSITION_FOLLOWING,
	).toBeTruthy();
	expect(
		screen.queryByRole("button", { name: "Diagramma" }),
	).not.toBeInTheDocument();
	fireEvent.click(within(chart).getByRole("button", { name: /^Projekts A:/ }));
	expect(
		within(table).getByRole("button", { name: "Projekts A" }),
	).toHaveAttribute("aria-pressed", "true");
	fireEvent.change(screen.getByLabelText("Darbu veids"), {
		target: { value: "Sienu montāža" },
	});
	expect(
		within(chart).queryByRole("button", { name: /^Projekts C:/ }),
	).not.toBeInTheDocument();
	expect(within(table).queryByText("Projekts C")).not.toBeInTheDocument();
	fireEvent.change(screen.getByLabelText("Grafika rādītājs"), {
		target: { value: "technicalHours" },
	});
	expect(table).toBeVisible();
	expect(mockRefresh).not.toHaveBeenCalled();
});
