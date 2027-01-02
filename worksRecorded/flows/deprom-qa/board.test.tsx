import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { sampleBoard } from "./model";
import { PanelBoard } from "./PanelBoard";

it("shows the recorded issue, filters, and refreshes the selected panel after reinspection", async () => {
	const initial = sampleBoard("Abbey Street");
	const changed = sampleBoard(initial.name);
	changed.reports.push({
		...changed.reports[8],
		id: "retry",
		sample: false,
		photos: ["https://example.test/a.jpg"],
		answers: ["pass", "pass", "pass", "pass"],
		note: "",
		at: "2027-01-02T10:00:00Z",
	});
	const before = global.fetch;
	global.fetch = jest
		.fn()
		.mockResolvedValue({ ok: true, json: async () => changed });
	try {
		render(<PanelBoard siteId="example" initial={initial} />);
		fireEvent.click(screen.getByRole("button", { name: "Hold · 1" }));
		expect(
			screen.getByText(/Threaded rod out of position/),
		).toBeInTheDocument();
		expect(screen.queryByRole("button", { name: "L08-P034" })).toBeNull();
		fireEvent.click(screen.getByRole("button", { name: "All · 5" }));
		fireEvent.click(screen.getByRole("button", { name: "L08-P033" }));
		fireEvent.click(screen.getByRole("button", { name: "Refresh" }));
		await waitFor(() =>
			expect(screen.getByText("Hold · 0")).toBeInTheDocument(),
		);
		expect(screen.getByRole("img", { name: /L08-P033/ })).toHaveAttribute(
			"src",
			"https://example.test/a.jpg",
		);
		expect(
			screen.getByText(/Threaded rod out of position/),
		).toBeInTheDocument();
	} finally {
		global.fetch = before;
	}
});
it("pairs individual measurements with their evidence on the dashboard", () => {
	const board = sampleBoard("Test");
	const url = "https://example.test/diagonals.jpg";
	board.reports.push({
		...board.reports[0],
		id: "record",
		panel: "L08-P034",
		sample: false,
		mm: undefined,
		at: "2027-01-02T10:00:00Z",
		photos: [url],
		points: [0, 1, 2, 3].map((i) => ({
			note: i === 1 ? "Measured on the left" : "",
			deviations: i === 1 ? { mm: 3, diagonal: -8 } : {},
			photos: i === 1 ? [url] : [],
		})),
	});
	render(<PanelBoard siteId="example" initial={board} />);
	fireEvent.click(screen.getByRole("button", { name: "L08-P034" }));
	expect(screen.getByText("Length +3 mm · S1 − S2 -8 mm")).toBeInTheDocument();
	expect(screen.getByText("Measured on the left")).toBeInTheDocument();
	expect(screen.getAllByRole("img")).toHaveLength(1);
	expect(
		screen.getByRole("img", { name: /Dimensions and diagonals/ }),
	).toHaveAttribute("src", url);
	expect(screen.getByRole("link", { name: /View tolerances/ })).toHaveAttribute(
		"href",
		"/deprom-qa/example/tolerances",
	);
});
