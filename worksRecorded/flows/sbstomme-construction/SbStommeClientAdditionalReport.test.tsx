import {
	fireEvent,
	render,
	screen,
	waitFor,
	within,
} from "@testing-library/react";
import { SbStommeReports } from "./SbStommeReports";

const period = { from: "2026-12-14", through: "2026-12-20" };
const work = {
	id: "extra",
	code: "PD-1",
	name: "Margu labošana",
	unit: "m",
	entries: [
		{
			id: "one",
			date: "2026-12-15",
			location: "A1",
			quantity: 3.25,
			description: "Bojāta marga",
		},
		{
			id: "two",
			date: "2026-12-16",
			location: "A2",
			quantity: 1,
			description: "Second railing",
		},
	],
};
const data = {
	projectName: "Barkaby",
	period,
	works: [work],
	pendingCount: 2,
	photos: Array.from({ length: 12 }, (_, index) => ({
		key: `photo-${index + 1}`,
		url: `https://files.ufs.sh/f/photo-${index + 1}`,
		label: "PD-1",
		date: period.from,
		entryIds: [index === 0 ? "two" : "one"],
	})),
};
const mockFetch = jest.fn();
const originalFetch = global.fetch;

jest.mock("next/image", () => ({
	__esModule: true,
	default: ({ alt }: { alt: string }) => <span>{alt}</span>,
}));
jest.mock("./SbStommeClientWeeklyReport", () => ({
	SbStommeClientWeeklyReport: () => null,
}));

function json(value: unknown) {
	return { ok: true, json: async () => value };
}
function openReports() {
	render(
		<SbStommeReports
			siteId="project"
			projectName="Barkaby"
			initialMonth="2026-12"
			initialWeek={period.from}
		/>,
	);
	expect(mockFetch).not.toHaveBeenCalled();
	fireEvent.mouseDown(
		screen.getByRole("tab", { name: "Papildu darbi klientam" }),
	);
}

beforeEach(() => {
	global.fetch = mockFetch;
	mockFetch.mockReset();
	Object.defineProperty(URL, "createObjectURL", {
		configurable: true,
		value: jest.fn(() => "blob:additional"),
	});
	Object.defineProperty(URL, "revokeObjectURL", {
		configurable: true,
		value: jest.fn(),
	});
});
afterEach(() => {
	global.fetch = originalFetch;
	jest.restoreAllMocks();
});

it("edits a client-only draft, excludes rows and photos, and uses the same translated selection in PDF and Excel", async () => {
	mockFetch.mockResolvedValueOnce(json(data));
	openReports();
	await screen.findByDisplayValue(work.name);
	expect(mockFetch.mock.calls[0][0]).toContain(
		"from=2026-12-14&through=2026-12-20",
	);
	fireEvent.change(screen.getByLabelText("Darba nosaukums PD-1"), {
		target: { value: "Repair railing" },
	});
	fireEvent.change(screen.getByLabelText("Apjoms PD-1 2026-12-15 1"), {
		target: { value: "4.5" },
	});
	fireEvent.change(screen.getByLabelText("Apraksts PD-1 2026-12-15 1"), {
		target: { value: "Repair damaged railing" },
	});
	const photos = screen.getByRole("group", { name: "Situācijas bildes" });
	expect(within(photos).getAllByRole("button", { pressed: true })).toHaveLength(
		10,
	);
	expect(
		within(photos).getByRole("button", { name: "Foto 11: PD-1" }),
	).toBeDisabled();
	fireEvent.click(
		screen.getByRole("button", { name: "Noņemt ierakstu PD-1 2026-12-16 2" }),
	);
	expect(within(photos).getAllByRole("button", { pressed: true })).toHaveLength(
		9,
	);
	expect(
		within(photos).queryByRole("button", { name: "Foto 1: PD-1" }),
	).not.toBeInTheDocument();
	const candidate = within(photos).getAllByRole("button", {
		pressed: false,
	})[0];
	fireEvent.click(candidate);
	expect(within(photos).getAllByRole("button", { pressed: true })).toHaveLength(
		10,
	);
	fireEvent.mouseDown(screen.getByRole("tab", { name: "Izpilde Excel" }));
	fireEvent.mouseDown(
		screen.getByRole("tab", { name: "Papildu darbi klientam" }),
	);
	expect(screen.getByDisplayValue("Repair railing")).toBeInTheDocument();

	fireEvent.change(screen.getByLabelText("Eksporta valoda"), {
		target: { value: "sv" },
	});
	const translated = [
		{
			...work,
			name: "Reparera räcke",
			entries: [
				{
					...work.entries[0],
					quantity: 4.5,
					description: "Reparera skadat räcke",
				},
			],
		},
	];
	mockFetch.mockResolvedValueOnce(json({ works: translated }));
	fireEvent.click(screen.getByRole("button", { name: "Tulkot zviedriski" }));
	await screen.findByDisplayValue("Reparera räcke");
	expect(JSON.parse(mockFetch.mock.calls[1][1].body).works[0].entries).toEqual([
		expect.objectContaining({
			quantity: 4.5,
			description: "Repair damaged railing",
		}),
	]);
	fireEvent.change(screen.getByLabelText("Apraksts PD-1 2026-12-15 1"), {
		target: { value: "Åtgärda skadat räcke" },
	});
	function file(extension: string) {
		return {
			ok: true,
			blob: async () => new Blob(),
			headers: { get: () => `attachment; filename="additional.${extension}"` },
		};
	}
	mockFetch.mockResolvedValueOnce(file("pdf"));
	fireEvent.click(screen.getByRole("button", { name: "Sagatavot PDF" }));
	expect(
		await screen.findByTitle("Papildu darbu PDF priekšskatījums"),
	).toBeInTheDocument();
	const pdf = JSON.parse(mockFetch.mock.calls[2][1].body);
	expect(pdf).toMatchObject({
		format: "pdf",
		period,
		language: "sv",
		works: [
			{
				name: "Reparera räcke",
				entries: [{ quantity: 4.5, description: "Åtgärda skadat räcke" }],
			},
		],
	});
	expect(pdf.photoKeys).toHaveLength(10);
	expect(pdf.photoKeys).not.toContain("photo-1");
	mockFetch.mockResolvedValueOnce(file("xlsx"));
	fireEvent.click(screen.getByRole("button", { name: "Sagatavot Excel" }));
	expect(
		await screen.findByRole("link", { name: "Lejupielādēt Excel" }),
	).toHaveAttribute("download", "additional.xlsx");
	expect(JSON.parse(mockFetch.mock.calls[3][1].body)).toEqual({
		...pdf,
		format: "xlsx",
	});
});

it("loads full months or a custom interval only when the manager opens the chosen period", async () => {
	mockFetch.mockResolvedValueOnce(json(data));
	openReports();
	await screen.findByDisplayValue(work.name);
	fireEvent.change(screen.getByLabelText("Periods"), {
		target: { value: "month" },
	});
	fireEvent.change(
		within(
			screen.getByRole("tabpanel", { name: "Papildu darbi klientam" }),
		).getByLabelText("Mēnesis"),
		{ target: { value: "2028-02" } },
	);
	expect(mockFetch).toHaveBeenCalledTimes(1);
	mockFetch.mockResolvedValueOnce(
		json({
			...data,
			period: { from: "2028-02-01", through: "2028-02-29" },
			works: [],
			photos: [],
		}),
	);
	fireEvent.click(screen.getByRole("button", { name: "Atvērt periodu" }));
	await screen.findByText("Šajā periodā nav apstiprinātu papildu darbu.");
	expect(mockFetch.mock.calls[1][0]).toContain(
		"from=2028-02-01&through=2028-02-29",
	);
	expect(screen.getByRole("button", { name: "Sagatavot PDF" })).toBeDisabled();
	fireEvent.change(screen.getByLabelText("Periods"), {
		target: { value: "range" },
	});
	fireEvent.change(screen.getByLabelText("No"), {
		target: { value: "2028-02-10" },
	});
	fireEvent.change(screen.getByLabelText("Līdz"), {
		target: { value: "2028-03-05" },
	});
	mockFetch.mockResolvedValueOnce(
		json({
			...data,
			period: { from: "2028-02-10", through: "2028-03-05" },
			works: [],
			photos: [],
		}),
	);
	fireEvent.click(screen.getByRole("button", { name: "Atvērt periodu" }));
	await waitFor(() => expect(mockFetch).toHaveBeenCalledTimes(3));
	expect(mockFetch.mock.calls[2][0]).toContain(
		"from=2028-02-10&through=2028-03-05",
	);
});
