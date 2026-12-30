import type { calendar_v3 } from "googleapis/build/src/apis/calendar";
import {
	asEvent,
	type CalendarTask,
	calendarFeed,
	resolveCalendar,
	syncEvents,
} from "./events";

const origin = "https://example.test";
const feed = calendarFeed("one");
const task: CalendarTask = {
	project: "Šmerļa iela 3",
	id: "a",
	siteId: "alpha",
	work: "Estrich",
	location: "3. stāvs",
	crew: "Brigāde A",
	contact: "Other",
	drawingId: "file",
	quantity: 475.38,
	unit: "m2",
	startDate: "2026-03-27",
	endDate: "2026-03-29",
};
const plain = asEvent(task, feed, origin);
const run = (tasks: CalendarTask[]) =>
	syncEvents(api, "work", feed, origin, tasks, Date.now() + 10000);
const events = {
	list: jest.fn(),
	insert: jest.fn(),
	patch: jest.fn(),
	delete: jest.fn(),
};
const calendars = { get: jest.fn(), insert: jest.fn() };
const api = { events, calendars } as unknown as calendar_v3.Calendar;
beforeEach(() => {
	jest.resetAllMocks();
});

test("uses all-day inclusive dates across Riga daylight saving and year end, with project, assignment and drawing", () => {
	expect(plain).toMatchObject({
		summary: "Šmerļa iela 3 – Estrich",
		location: "Šmerļa iela 3",
		start: { date: "2026-03-27" },
		end: { date: "2026-03-30" },
		transparency: "transparent",
	});
	expect(plain.description).toContain("3. stāvs");
	expect(plain.description).toContain("475,38 m²");
	expect(plain.description).toContain("Brigāde A");
	expect(plain.description).toContain(
		"/dashboard/sites/alpha/izpildshemas#drawing=file&amp;plan=a",
	);
	expect(plain.description).not.toContain("Other");
	const single = asEvent(
		{
			...task,
			startDate: "2026-12-31",
			endDate: "2026-12-31",
			crew: null,
			drawingId: null,
		},
		feed,
		origin,
	);
	expect(single.end.date).toBe("2027-01-01");
	expect(single.description).toContain("Atbildīgais: Other");
	expect(single.description).toContain("/dashboard/grafiks");
});
test("inserts missing work, fixes changed Google dates and removes archived and duplicate events only in the same feed", async () => {
	const next = { ...task, id: "b", project: "Raudas iela", siteId: "beta" };
	events.list
		.mockResolvedValueOnce({
			data: {
				items: [
					{ id: "kept", ...plain, start: { date: "2025-11-10" } },
					{ id: "other", ...asEvent(task, calendarFeed("two"), origin) },
					{ id: "manual", summary: "Personal" },
					{
						id: "archived",
						...asEvent({ ...task, id: "archived" }, feed, origin),
					},
				],
				nextPageToken: "second",
			},
		})
		.mockResolvedValueOnce({ data: { items: [{ ...plain, id: "duplicate" }] } })
		.mockResolvedValueOnce({
			data: {
				items: [
					{ ...plain, id: "kept" },
					{ ...asEvent(next, feed, origin), id: "new" },
				],
			},
		});
	expect(await run([task, next])).toBe(2);
	expect(events.list.mock.calls[1][0]).toMatchObject({
		calendarId: "work",
		pageToken: "second",
		privateExtendedProperty: [`wrFeed=${feed}`],
	});
	expect(events.insert.mock.calls[0][0]).toMatchObject({
		sendUpdates: "none",
		requestBody: {
			summary: "Raudas iela – Estrich",
			extendedProperties: { private: { wrPlan: "b" } },
		},
	});
	expect(events.patch.mock.calls[0][0]).toMatchObject({
		eventId: "kept",
		requestBody: { start: { date: "2026-03-27" } },
	});
	expect(events.delete.mock.calls.map(([r]) => r.eventId)).toEqual([
		"archived",
		"duplicate",
	]);
	await run([task, next]);
	expect(events.insert).toHaveBeenCalledTimes(1);
	expect(events.patch).toHaveBeenCalledTimes(1);
	expect(events.delete).toHaveBeenCalledTimes(2);
});
test("never writes a partial Calendar listing and retries incomplete writes without duplicating successful ones", async () => {
	events.list
		.mockResolvedValueOnce({
			data: { items: [{ id: "old", ...plain }], nextPageToken: "more" },
		})
		.mockRejectedValueOnce(Error("offline"));
	await expect(run([])).rejects.toThrow("offline");
	expect(events.delete).not.toHaveBeenCalled();
	events.list
		.mockResolvedValueOnce({ data: { items: [] } })
		.mockResolvedValueOnce({ data: { items: [{ id: "existing", ...plain }] } });
	events.insert
		.mockResolvedValueOnce({})
		.mockRejectedValueOnce(Error("429"))
		.mockResolvedValueOnce({});
	const jobs = [task, { ...task, id: "b" }];
	await expect(run(jobs)).rejects.toThrow("429");
	await run(jobs);
	expect(
		events.insert.mock.calls.map(
			([r]) => r.requestBody.extendedProperties.private.wrPlan,
		),
	).toEqual(["a", "b", "b"]);
});
test("reuses the dedicated calendar, recreating only a missing one", async () => {
	calendars.get
		.mockResolvedValueOnce({})
		.mockRejectedValueOnce({ response: { status: 503 } })
		.mockRejectedValueOnce({ response: { status: 404 } });
	calendars.insert.mockResolvedValue({ data: { id: "replacement" } });
	expect(await resolveCalendar(api, "work")).toBe("work");
	await expect(resolveCalendar(api, "work")).rejects.toBeDefined();
	expect(calendars.insert).not.toHaveBeenCalled();
	expect(await resolveCalendar(api, "work")).toBe("replacement");
	expect(calendars.insert.mock.calls[0][0].requestBody).toMatchObject({
		timeZone: "Europe/Riga",
		summary: "LĪMENI – Darbu grafiks",
	});
});
