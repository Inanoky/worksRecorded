import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { GanttCalendar } from "./GanttCalendar";

const before = global.fetch;
afterEach(() => {
	global.fetch = before;
	window.history.replaceState(null, "", "/");
});
const reply = (value: unknown) => ({ ok: true, json: async () => value });
test("opens on demand and disconnects only after confirmation", async () => {
	const status = {
		configured: true,
		connected: true,
		syncedAt: "2026-12-01T10:00:00Z",
		eventCount: 34,
	};
	const mock = jest
		.fn()
		.mockResolvedValueOnce(reply(status))
		.mockResolvedValueOnce(reply(status))
		.mockResolvedValueOnce(reply({ configured: true, connected: false }));
	global.fetch = mock;
	render(<GanttCalendar active count={34} disabled={false} />);
	expect(mock).not.toHaveBeenCalled();
	fireEvent.click(screen.getByRole("button", { name: "Google Calendar" }));
	fireEvent.click(await screen.findByText("Sinhronizēt tagad"));
	await waitFor(() => expect(mock).toHaveBeenCalledTimes(2));
	expect(JSON.parse(mock.mock.calls[1][1].body)).toEqual({ action: "sync" });
	await waitFor(() => expect(screen.getByText("Atvienot")).toBeEnabled());
	fireEvent.click(screen.getByText("Atvienot"));
	expect(mock).toHaveBeenCalledTimes(2);
	fireEvent.click(screen.getByText("Apturēt sinhronizāciju"));
	expect(await screen.findByText("Savienot ar Google Calendar")).toBeVisible();
	expect(JSON.parse(mock.mock.calls[2][1].body)).toEqual({
		action: "disconnect",
	});
});
test("restores the Grafiks dialog after consent and keeps the local route intact", async () => {
	window.history.replaceState(null, "", "/dashboard/grafiks#calendar=linked");
	global.fetch = jest.fn().mockResolvedValue(
		reply({
			configured: true,
			connected: true,
			syncedAt: null,
			syncing: true,
		}),
	);
	render(<GanttCalendar active count={34} disabled={false} />);
	expect(await screen.findByText("Sinhronizē darbus…")).toBeVisible();
	expect(window.location.pathname).toBe("/dashboard/grafiks");
	expect(window.location.hash).toBe("");
});
test("does not offer a broken authorization flow when server credentials are missing", async () => {
	global.fetch = jest.fn().mockResolvedValue(reply({ configured: false }));
	render(<GanttCalendar active count={34} disabled={false} />);
	fireEvent.click(screen.getByRole("button", { name: "Google Calendar" }));
	expect(await screen.findByText(/vēl nav konfigurēts/)).toBeVisible();
	expect(screen.queryByText("Savienot ar Google Calendar")).toBeNull();
});
