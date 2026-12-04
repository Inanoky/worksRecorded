import { fireEvent, render, screen, within } from "@testing-library/react";
import { getNavLinks } from "@/components/dashboard/NavLinks";
import {
	emptyZtcComparisonTotals,
	type ZtcComparisonTask,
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
	return {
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
}
function state() {
	return {
		loading: false,
		refreshing: false,
		denied: false,
		error: null,
		refresh: mockRefresh,
		data: {
			version: 1,
			scope: "user:org",
			checkedAt: "2026-11-30T12:00:00Z",
			sites: [
				{
					siteId: "site",
					name: "Ražotne",
					revision: "first",
					unassignedAdditionalHours: 0,
					projects: [
						{
							key: "a",
							name: "Projekts A",
							additionalHours: 4,
							additionalPay: 20,
							tasks: [
								task("Sienu montāža"),
								task("Grīdu montāža", { hours: 7, comparedHours: 7 }),
							],
						},
						{
							key: "b",
							name: "Projekts B",
							additionalHours: 2,
							additionalPay: 10,
							tasks: [task("Sienu montāža", { hours: 24, comparedHours: 24 })],
						},
						{
							key: "c",
							name: "Projekts C",
							additionalHours: 0,
							additionalPay: 0,
							tasks: [
								task("Grīdu montāža", {
									comparedRecords: 0,
									comparedHours: 0,
									plannedHours: 0,
									unpricedRecords: 1,
								}),
							],
						},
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
	expect(rows[3]).toHaveTextContent("1 ier. bez salīdzinājuma");
	expect(rows[3]).toHaveTextContent("Nepilnas darba likmes");
});

it("filters matching work locally and switches to unit pay without another load", () => {
	render(<ZtcProjectComparisonPage />);
	fireEvent.change(screen.getByLabelText("Darbu veids"), {
		target: { value: "Sienu montāža" },
	});
	const table = screen.getByRole("table", { name: "Projektu salīdzinājums" });
	expect(within(table).queryByText("Projekts C")).not.toBeInTheDocument();
	expect(within(table).getByText("Darba samaksa / m²")).toBeVisible();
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
		screen.getByRole("heading", { name: "Projekts A · Darbu sadalījums" }),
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
