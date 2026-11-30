import {
	isTgemApprovalEmailTime,
	nextTgemApprovalEmailTime,
	tgemApprovalEmailRetryTime,
} from "./notification-policy";
import { DEFAULT_TGEM_NOTIFICATION_SETTINGS } from "./notification-settings";

describe("TGEM approval email hours in Riga", () => {
	it.each([
		["2026-11-30T06:59:59Z", false],
		["2026-11-30T07:00:00Z", true],
		["2026-11-30T15:59:59Z", true],
		["2026-11-30T16:00:00Z", false],
		["2026-11-28T10:00:00Z", false],
		["2026-11-29T10:00:00Z", false],
		["2026-07-06T06:00:00Z", true],
		["2026-07-06T15:00:00Z", false],
	])("handles %s as allowed=%s", (date, allowed) => {
		expect(isTgemApprovalEmailTime(new Date(date))).toBe(allowed);
	});
	it.each([
		["2026-11-30T06:00:00Z", "2026-11-30T07:00:00.000Z"],
		["2026-11-27T16:00:00Z", "2026-11-30T07:00:00.000Z"],
		["2026-03-27T16:00:00Z", "2026-03-30T06:00:00.000Z"],
		["2026-10-23T15:00:00Z", "2026-10-26T07:00:00.000Z"],
	])("defers %s to the next weekday opening", (from, expected) => {
		expect(nextTgemApprovalEmailTime(new Date(from)).toISOString()).toBe(
			expected,
		);
	});
	it("keeps an already eligible time and defers retries through the weekend", () => {
		const now = new Date("2026-11-30T08:00:00Z");
		expect(nextTgemApprovalEmailTime(now)).toBe(now);
		expect(
			tgemApprovalEmailRetryTime(
				new Date("2026-11-27T15:59:00Z"),
				1,
			).toISOString(),
		).toBe("2026-11-30T07:00:00.000Z");
	});
	it("uses organization-selected days and minute-level sending times", () => {
		const settings = {
			...DEFAULT_TGEM_NOTIFICATION_SETTINGS,
			weekdays: [6],
			startTime: "10:30",
			endTime: "12:15",
		};
		expect(
			isTgemApprovalEmailTime(new Date("2026-11-28T08:29:59Z"), settings),
		).toBe(false);
		expect(
			isTgemApprovalEmailTime(new Date("2026-11-28T08:30:00Z"), settings),
		).toBe(true);
		expect(
			isTgemApprovalEmailTime(new Date("2026-11-28T10:15:00Z"), settings),
		).toBe(false);
		expect(
			isTgemApprovalEmailTime(new Date("2026-11-30T09:00:00Z"), settings),
		).toBe(false);
		expect(
			nextTgemApprovalEmailTime(
				new Date("2026-11-30T09:00:00Z"),
				settings,
			).toISOString(),
		).toBe("2026-12-05T08:30:00.000Z");
	});
});
