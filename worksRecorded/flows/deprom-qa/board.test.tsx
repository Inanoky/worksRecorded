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
