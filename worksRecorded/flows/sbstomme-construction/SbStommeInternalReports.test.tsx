import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { SbStommeInternalReports } from "./SbStommeInternalReports";

const people = [
	{ key: "worker:a", name: "Anna Testa", kind: "worker" as const },
	{ key: "worker:b", name: "Jānis Testa", kind: "worker" as const },
];

const mockFetch = jest.fn();
const originalFetch = global.fetch;

beforeEach(() => {
	global.fetch = mockFetch;
	mockFetch.mockReset();
	Object.defineProperty(URL, "createObjectURL", {
		configurable: true,
		value: jest.fn(() => "blob:test"),
	});
	Object.defineProperty(URL, "revokeObjectURL", {
		configurable: true,
		value: jest.fn(),
	});
	jest.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
});

afterEach(() => {
	global.fetch = originalFetch;
	jest.restoreAllMocks();
});

function renderReports() {
	render(
		<SbStommeInternalReports
			siteId="project-1"
			projectName="Barkaby"
			initialMonth="2026-12"
			people={people}
		/>,
	);
}

it("lets managers choose date range, workers and report sheets and downloads one workbook", async () => {
	mockFetch.mockResolvedValue({
		ok: true,
		headers: new Headers({
			"content-disposition": 'attachment; filename="atskaite.xlsx"',
		}),
		blob: async () => new Blob(),
	});
	renderReports();
	expect(screen.getByLabelText("Pārskata mēnesis")).toHaveValue("2026-12");
	expect(screen.getByRole("radio", { name: "Mēnesis" })).toBeChecked();
	expect(
		screen.queryByRole("radio", { name: "Viss periods" }),
	).not.toBeInTheDocument();
	fireEvent.click(screen.getByRole("radio", { name: "Datumu periods" }));
	fireEvent.change(screen.getByLabelText("No"), {
		target: { value: "2026-12-10" },
	});
	fireEvent.change(screen.getByLabelText("Līdz"), {
		target: { value: "2026-12-18" },
	});
	fireEvent.click(screen.getByRole("checkbox", { name: "Jānis Testa" }));
	fireEvent.click(screen.getByRole("checkbox", { name: "Mēneša tabele" }));
	fireEvent.click(screen.getByRole("checkbox", { name: "Darbu dati" }));
	fireEvent.click(screen.getByRole("button", { name: "Eksportēt Excel" }));
	await waitFor(() => expect(mockFetch).toHaveBeenCalledTimes(1));
	const [url, options] = mockFetch.mock.calls[0];
	expect(url).toBe("/api/sites/project-1/sbstomme/reports/export");
	expect(JSON.parse(options.body)).toEqual({
		period: { type: "range", from: "2026-12-10", through: "2026-12-18" },
		people: ["worker:a"],
		sheets: ["project", "workers", "daily"],
	});
	await waitFor(() =>
		expect(screen.getByText("Excel atskaite sagatavota.")).toBeInTheDocument(),
	);
	expect(HTMLAnchorElement.prototype.click).toHaveBeenCalledTimes(1);
});

it("shows the default report controls while participants load and selects the returned people by default", () => {
	const props = {
		siteId: "project-1",
		projectName: "Barkaby",
		initialMonth: "2026-12",
	};
	const { rerender } = render(
		<SbStommeInternalReports {...props} people={undefined} />,
	);
	expect(screen.getByRole("heading", { name: "Atskaites" })).toBeVisible();
	expect(screen.getByLabelText("Pārskata mēnesis")).toHaveValue("2026-12");
	expect(screen.getByRole("checkbox", { name: "Mēneša tabele" })).toBeChecked();
	expect(
		screen.getByRole("status", { name: "Ielādē darbiniekus…" }),
	).toBeVisible();
	expect(
		screen.getByRole("button", { name: "Eksportēt Excel" }),
	).toBeDisabled();
	fireEvent.click(screen.getByRole("radio", { name: "Datumu periods" }));
	fireEvent.change(screen.getByLabelText("No"), {
		target: { value: "2026-12-10" },
	});
	rerender(<SbStommeInternalReports {...props} people={people} />);
	expect(screen.getByRole("checkbox", { name: "Anna Testa" })).toBeChecked();
	expect(screen.getByRole("checkbox", { name: "Jānis Testa" })).toBeChecked();
	expect(screen.getByLabelText("No")).toHaveValue("2026-12-10");
	expect(screen.getByRole("button", { name: "Eksportēt Excel" })).toBeEnabled();
	expect(
		screen.queryByRole("status", { name: "Ielādē darbiniekus…" }),
	).not.toBeInTheDocument();
});

it("blocks reversed dates and displays an export error with a retryable button", async () => {
	mockFetch.mockResolvedValue({
		ok: false,
		json: async () => ({ error: "Neizdevās sagatavot Excel atskaiti." }),
	});
	renderReports();
	fireEvent.click(screen.getByRole("radio", { name: "Datumu periods" }));
	fireEvent.change(screen.getByLabelText("No"), {
		target: { value: "2026-12-30" },
	});
	fireEvent.change(screen.getByLabelText("Līdz"), {
		target: { value: "2026-12-10" },
	});
	expect(
		screen.getByRole("button", { name: "Eksportēt Excel" }),
	).toBeDisabled();
	fireEvent.change(screen.getByLabelText("Līdz"), {
		target: { value: "2026-12-31" },
	});
	fireEvent.click(screen.getByRole("button", { name: "Eksportēt Excel" }));
	expect(await screen.findByRole("alert")).toHaveTextContent(
		"Neizdevās sagatavot Excel atskaiti.",
	);
	expect(screen.getByRole("button", { name: "Eksportēt Excel" })).toBeEnabled();
});
