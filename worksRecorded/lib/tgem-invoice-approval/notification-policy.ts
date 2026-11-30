import { fromZonedTime } from "date-fns-tz";
import {
	DEFAULT_TGEM_NOTIFICATION_SETTINGS,
	type TgemNotificationSettings,
} from "@/lib/tgem-invoice-approval/notification-settings";

export const TGEM_APPROVAL_EMAIL_POLICY = {
	timeZone: "Europe/Riga",
	maxAttempts: 5,
	globalDailyLimit: 200,
	leaseMs: 5 * 60_000,
	expiryMs: 7 * 24 * 60 * 60_000,
	retryWindowMs: 23 * 60 * 60_000,
} as const;

const localFormatter = new Intl.DateTimeFormat("en-GB", {
	timeZone: TGEM_APPROVAL_EMAIL_POLICY.timeZone,
	year: "numeric",
	month: "2-digit",
	day: "2-digit",
	weekday: "short",
	hour: "2-digit",
	minute: "2-digit",
	hourCycle: "h23",
});

export function isTgemApprovalEmailTime(
	now: Date,
	settings: TgemNotificationSettings = DEFAULT_TGEM_NOTIFICATION_SETTINGS,
) {
	const parts = Object.fromEntries(
		localFormatter.formatToParts(now).map((part) => [part.type, part.value]),
	);
	const day =
		["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].indexOf(parts.weekday) +
		1;
	const time = `${parts.hour}:${parts.minute}`;
	return (
		settings.weekdays.includes(day) &&
		time >= settings.startTime &&
		time < settings.endTime
	);
}

export function nextTgemApprovalEmailTime(
	now: Date,
	settings: TgemNotificationSettings = DEFAULT_TGEM_NOTIFICATION_SETTINGS,
) {
	if (isTgemApprovalEmailTime(now, settings)) return now;
	const parts = Object.fromEntries(
		localFormatter.formatToParts(now).map((part) => [part.type, part.value]),
	);
	const localDay = Date.UTC(
		Number(parts.year),
		Number(parts.month) - 1,
		Number(parts.day),
	);
	for (let offset = 0; offset < 8; offset += 1) {
		const day = new Date(localDay + offset * 86_400_000)
			.toISOString()
			.slice(0, 10);
		const candidate = fromZonedTime(
			`${day}T${settings.startTime}:00`,
			TGEM_APPROVAL_EMAIL_POLICY.timeZone,
		);
		if (candidate >= now && isTgemApprovalEmailTime(candidate, settings))
			return candidate;
	}
	throw new Error("notification_schedule_unavailable");
}

export function tgemApprovalEmailRetryTime(
	now: Date,
	attempt: number,
	settings: TgemNotificationSettings = DEFAULT_TGEM_NOTIFICATION_SETTINGS,
) {
	const minutes = [5, 15, 60, 180][Math.min(attempt - 1, 3)];
	return nextTgemApprovalEmailTime(
		new Date(now.getTime() + minutes * 60_000),
		settings,
	);
}
