import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { getWorkspaceAccess } from "@/components/projects/workspace-access";
import ReportsLoading from "./loading";
import ProjectReportsPage, * as reportsPage from "./page";

jest.mock("next/navigation", () => ({
	usePathname: () => "/dashboard/sites/project/reports",
	notFound: () => {
		throw new Error("not found");
	},
}));
jest.mock("@/components/projects/workspace-access", () => ({
	getWorkspaceAccess: jest.fn(),
}));
jest.mock("@/flows/sbstomme-construction/SbStommeClientWeeklyReport", () => ({
	SbStommeClientWeeklyReport: () => <h1>Klienta nedēļas atskaite</h1>,
}));

const params = Promise.resolve({ siteId: "project" });
const manager = {
	siteId: "project",
	organizationId: "org",
	userId: "manager",
	name: "Projekts",
	flowModuleKey: "sbstomme-construction" as const,
	sbStommeRole: "project_manager" as const,
	fimaActs: false,
	fimaForma2: false,
	visualPreload: false,
	constructionWorkspace: false,
};
const fetchMock = jest.fn();
const originalFetch = globalThis.fetch;
const preview = {
	range: {
		mode: "week",
		from: "2026-01-05",
		through: "2026-01-11",
		week: 2,
		isoWeek: "2026-W02",
	},
	days: [
		{
			date: "2026-01-05",
			employed: 1,
			rows: [
				{
					id: "work:wall-installation",
					work: "Sienu montāža",
					unit: "gab",
					plannedQuantity: 3,
					actualQuantity: 2,
					hours: 1.5,
				},
			],
		},
	],
};

beforeEach(() => {
	jest.resetAllMocks();
	jest.mocked(getWorkspaceAccess).mockResolvedValue(manager);
	globalThis.fetch = fetchMock;
});

afterEach(() => {
	globalThis.fetch = originalFetch;
});

async function openExcelReport() {
	render(await ProjectReportsPage({ params }));
	fireEvent.mouseDown(screen.getByRole("tab", { name: "Izpilde Excel" }), {
		button: 0,
		ctrlKey: false,
	});
	return screen.findByLabelText("Atskaites datums");
}

function jsonResponse(data: unknown, ok = true) {
	return { ok, json: async () => data };
}

it("shows only the three client report tabs and opens the client PDF first", async () => {
	render(await ProjectReportsPage({ params }));
	expect(screen.getAllByRole("tab").map((tab) => tab.textContent)).toEqual([
		"Klienta PDF",
		"Izpilde Excel",
		"Papildu darbi klientam",
	]);
	expect(
		screen.getByRole("tab", { name: "Klienta PDF", selected: true }),
	).toBeVisible();
	expect(
		await screen.findByRole("heading", { name: "Klienta nedēļas atskaite" }),
	).toBeVisible();
});

it("loads the selected report period before offering the matching Excel downloads", async () => {
	const date = await openExcelReport();
	fireEvent.change(date, { target: { value: "2026-01-05" } });
	expect(fetchMock).not.toHaveBeenCalled();
	expect(screen.getByRole("button", { name: "Dienas Excel" })).toBeDisabled();
	expect(screen.getByRole("button", { name: "Nedēļas Excel" })).toBeDisabled();
	fetchMock.mockResolvedValueOnce(jsonResponse(preview));
	fireEvent.click(screen.getByRole("button", { name: "Ielādēt datus" }));
	expect(await screen.findByText("Sienu montāža")).toBeVisible();
	const table = screen.getByRole("table", { name: "Izpildes priekšskatījums" });
	expect(within(table).getByText("2 gab")).toBeVisible();
	expect(within(table).getByText("1,5")).toBeVisible();
	expect(fetchMock).toHaveBeenCalledTimes(1);
	expect(fetchMock).toHaveBeenCalledWith(
		"/api/sites/project/sbstomme/reports/client-progress?mode=week&date=2026-01-05&format=preview",
		expect.objectContaining({ cache: "no-store", signal: expect.anything() }),
	);
	expect(screen.getByRole("link", { name: "Dienas Excel" })).toHaveAttribute(
		"href",
		"/api/sites/project/sbstomme/reports/client-progress?mode=day&date=2026-01-05",
	);
	expect(screen.getByRole("link", { name: "Nedēļas Excel" })).toHaveAttribute(
		"href",
		"/api/sites/project/sbstomme/reports/client-progress?mode=week&date=2026-01-05",
	);
	fireEvent.change(date, { target: { value: "" } });
	expect(screen.getByRole("button", { name: "Ielādēt datus" })).toBeDisabled();
	expect(screen.getByRole("button", { name: "Dienas Excel" })).toBeDisabled();
	expect(screen.queryByText("Sienu montāža")).not.toBeInTheDocument();
});

it("shows an empty week, then offers only the week download when another day has data", async () => {
	const date = await openExcelReport();
	fireEvent.change(date, { target: { value: "2026-01-19" } });
	fetchMock.mockResolvedValueOnce(
		jsonResponse({
			range: {
				...preview.range,
				from: "2026-01-19",
				through: "2026-01-25",
				week: 4,
				isoWeek: "2026-W04",
			},
			days: [],
		}),
	);
	fireEvent.click(screen.getByRole("button", { name: "Ielādēt datus" }));
	expect(
		await screen.findByText("Šajā nedēļā nav atskaites datu."),
	).toBeVisible();
	expect(screen.getByRole("button", { name: "Nedēļas Excel" })).toBeDisabled();

	fireEvent.change(date, { target: { value: "2026-01-06" } });
	fetchMock.mockResolvedValueOnce(jsonResponse(preview));
	fireEvent.click(screen.getByRole("button", { name: "Ielādēt datus" }));
	expect(
		await screen.findByText("Izvēlētajā dienā nav atskaites datu."),
	).toBeVisible();
	expect(screen.getByRole("button", { name: "Dienas Excel" })).toBeDisabled();
	expect(screen.getByRole("link", { name: "Nedēļas Excel" })).toHaveAttribute(
		"href",
		"/api/sites/project/sbstomme/reports/client-progress?mode=week&date=2026-01-06",
	);
});

it("discards a late response from the previous period and allows retrying a failed read", async () => {
	const date = await openExcelReport();
	let completeFirst!: (result: ReturnType<typeof jsonResponse>) => void;
	fetchMock.mockReturnValueOnce(
		new Promise((resolve) => {
			completeFirst = resolve;
		}),
	);
	fireEvent.change(date, { target: { value: "2026-01-19" } });
	fireEvent.click(screen.getByRole("button", { name: "Ielādēt datus" }));
	expect(screen.getByRole("button", { name: "Ielādēt datus" })).toHaveAttribute(
		"aria-disabled",
		"true",
	);
	const signal: AbortSignal = fetchMock.mock.calls[0][1].signal;
	fireEvent.change(date, { target: { value: "2026-01-05" } });
	expect(signal.aborted).toBe(true);
	fetchMock.mockRejectedValueOnce(new Error("network"));
	fireEvent.click(screen.getByRole("button", { name: "Ielādēt datus" }));
	expect(await screen.findByRole("alert")).toHaveTextContent(
		"Neizdevās ielādēt izpildes datus.",
	);
	expect(screen.getByRole("button", { name: "Nedēļas Excel" })).toBeDisabled();
	fetchMock.mockResolvedValueOnce(jsonResponse(preview));
	fireEvent.click(screen.getByRole("button", { name: "Ielādēt datus" }));
	expect(await screen.findByText("Sienu montāža")).toBeVisible();
	await act(async () => completeFirst(jsonResponse({ days: [] })));
	expect(screen.getByText("Sienu montāža")).toBeVisible();
	expect(screen.queryByRole("alert")).not.toBeInTheDocument();
});

it("keeps the inherited dashboard title and renders the client report loading shell", () => {
	expect(reportsPage).not.toHaveProperty("metadata");
	expect(reportsPage).not.toHaveProperty("generateMetadata");
	render(<ReportsLoading />);
	expect(screen.getByRole("heading", { name: "Atskaites" })).toBeVisible();
	expect(
		screen.getByRole("tab", { name: "Klienta PDF", selected: true }),
	).toBeDisabled();
	expect(
		screen.getByRole("status", { name: "Ielādē klienta atskaiti…" }),
	).toBeInTheDocument();
});

it("keeps this route unavailable for other construction flows", async () => {
	jest.mocked(getWorkspaceAccess).mockResolvedValue({
		...manager,
		flowModuleKey: "default-construction",
	});
	await expect(ProjectReportsPage({ params })).rejects.toThrow("not found");
});
