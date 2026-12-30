/** @jest-environment node */
import { auth } from "googleapis/build/src/apis/calendar";
import { GET as tick } from "@/app/api/cron/limeni-calendar/route";
import { LIMENI_ORGANIZATION_ID as organizationId } from "../../lib/diary-photos";
import { calendarConfig, seal } from "./auth";
import { calendarStatus, disconnectCalendar, syncCalendars } from "./sync";

const mockSettings = {
	findMany: jest.fn(),
	findFirst: jest.fn(),
	updateMany: jest.fn(),
	deleteMany: jest.fn(),
};
const mockLoad = jest.fn(),
	mockScope = jest.fn();
const mockList = jest.fn(),
	mockInsert = jest.fn(),
	mockCalendars = jest.fn();
jest.mock("@/lib/utils/db", () => ({
	prisma: {
		get limeniCalendarConnection() {
			return mockSettings;
		},
	},
}));
jest.mock("../limeni-gantt", () => ({
	ganttScope: (id: string) => mockScope(id),
}));
jest.mock("../limeni-gantt-data", () => ({
	readCalendarSchedule: () => mockLoad(),
}));
jest.mock("googleapis/build/src/apis/calendar", () => ({
	...jest.requireActual("googleapis/build/src/apis/calendar"),
	calendar: () => ({
		events: { list: mockList, insert: mockInsert },
		calendars: { get: mockCalendars },
	}),
}));
const original = process.env;
const job = {
	id: "a",
	siteId: "alpha",
	project: "Šmerļa iela",
	work: "XPS",
	quantity: 21,
	unit: "m2",
	startDate: "2026-03-29",
	endDate: "2026-03-29",
};
beforeEach(() => {
	jest.resetAllMocks();
	process.env = {
		...original,
		LIMENI_GOOGLE_CLIENT_ID: "id",
		LIMENI_GOOGLE_CLIENT_SECRET: "secret",
		LIMENI_CALENDAR_KEY: Buffer.alloc(32, 3).toString("base64"),
		CRON_SECRET: "cron",
	};
	const config = calendarConfig();
	if (!config) throw Error();
	mockSettings.findMany.mockResolvedValue([{ userId: "one" }]);
	mockSettings.findFirst.mockResolvedValue({
		refreshToken: seal(config, "one", "token", "refresh"),
		calendarId: "work",
	});
	mockSettings.updateMany.mockResolvedValue({ count: 1 });
	mockScope.mockResolvedValue("valid");
	mockLoad.mockResolvedValue([job]);
	mockList.mockResolvedValue({ data: { items: [] } });
});
afterEach(() => {
	process.env = original;
	jest.restoreAllMocks();
});

test("only an authorized scheduler can publish the organization's works", async () => {
	const request = (secret: string) =>
		new Request("https://example.test", {
			headers: { Authorization: `Bearer ${secret}` },
		});
	expect((await tick(request("wrong"))).status).toBe(401);
	expect(mockSettings.findMany).not.toHaveBeenCalled();
	expect(await (await tick(request("cron"))).json()).toEqual({
		synced: 1,
		skipped: 0,
		failed: 0,
	});
	expect(mockSettings.findMany.mock.calls[0][0].where).toMatchObject({
		organizationId,
		refreshToken: { not: null },
	});
	expect(mockInsert.mock.calls[0][0]).toMatchObject({
		calendarId: "work",
		requestBody: { summary: "Šmerļa iela – XPS" },
	});
	expect(mockSettings.updateMany.mock.calls.at(-1)[0].data).toMatchObject({
		leaseId: null,
		eventCount: 1,
		lastError: null,
	});
});
test("does not publish for a revoked user or during an overlapping refresh", async () => {
	mockSettings.findMany.mockResolvedValue([
		{ userId: "busy" },
		{ userId: "removed" },
	]);
	mockSettings.updateMany.mockResolvedValueOnce({ count: 0 });
	mockScope.mockResolvedValue(null);
	expect(await syncCalendars()).toEqual({ skipped: 2, failed: 0, synced: 0 });
	expect(mockSettings.deleteMany.mock.calls[0][0].where).toMatchObject({
		userId: "removed",
		organizationId,
	});
	expect(mockLoad).not.toHaveBeenCalled();
	expect(mockCalendars).not.toHaveBeenCalled();
	expect(mockInsert).not.toHaveBeenCalled();
});
test("invalid grants request reconnection, while temporary outages preserve the grant for retry", async () => {
	mockList
		.mockRejectedValueOnce({ response: { data: { error: "invalid_grant" } } })
		.mockRejectedValueOnce(Error("temporary"));
	expect((await syncCalendars("one")).failed).toBe(1);
	expect(mockSettings.updateMany.mock.calls.at(-1)[0].data).toMatchObject({
		leaseId: null,
		refreshToken: null,
		lastError: "reconnect",
	});
	expect((await syncCalendars("one")).failed).toBe(1);
	expect(mockSettings.updateMany.mock.calls.at(-1)[0].data).toEqual({
		leaseId: null,
		leaseUntil: null,
		lastError: "retry",
	});
	expect(mockSettings.findMany.mock.calls[0][0].where.userId).toBe("one");
});
test("status hides credentials and disconnection clears local access before revoking Google", async () => {
	const config = calendarConfig();
	if (!config) throw Error();
	const revoke = jest
		.spyOn(auth.OAuth2.prototype, "revokeToken")
		.mockImplementation(jest.fn());
	expect(await calendarStatus("one")).toEqual({
		connected: true,
		syncing: false,
		syncedAt: null,
		eventCount: 0,
		error: null,
	});
	await disconnectCalendar("one", config);
	expect(mockSettings.updateMany.mock.calls[0][0]).toMatchObject({
		where: { userId: "one", organizationId },
		data: { refreshToken: null },
	});
	expect(revoke).toHaveBeenCalledWith("refresh");
	expect(mockSettings.updateMany.mock.invocationCallOrder[0]).toBeLessThan(
		revoke.mock.invocationCallOrder[0],
	);
});
