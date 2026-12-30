import "server-only";
import { randomUUID } from "node:crypto";
import type { Prisma } from "@prisma/client";
import { calendar } from "googleapis/build/src/apis/calendar";
import { prisma } from "@/lib/utils/db";
import { LIMENI_ORGANIZATION_ID as organizationId } from "../../lib/diary-photos";
import { ganttScope } from "../limeni-gantt";
import { readCalendarSchedule } from "../limeni-gantt-data";
import {
	type CalendarConfig,
	calendarConfig,
	googleClient,
	unseal,
} from "./auth";
import { calendarFeed, resolveCalendar, syncEvents } from "./events";

const idle = { leaseId: null, leaseUntil: null };
const reset = { syncedAt: null, eventCount: 0, lastError: null, ...idle };

export async function connectCalendar(userId: string, refreshToken: string) {
	await prisma.limeniCalendarConnection.upsert({
		where: { userId },
		create: { userId, organizationId, refreshToken },
		update: { organizationId, refreshToken, ...reset },
	});
}

export async function calendarStatus(userId: string) {
	const row = await prisma.limeniCalendarConnection.findFirst({
		where: { userId, organizationId },
		select: {
			refreshToken: true,
			syncedAt: true,
			leaseUntil: true,
			eventCount: true,
			lastError: true,
		},
	});
	return {
		connected: !!row?.refreshToken,
		syncing: !!row?.leaseUntil && row.leaseUntil.getTime() > Date.now(),
		syncedAt: row?.syncedAt ?? null,
		eventCount: row?.eventCount ?? 0,
		error: row?.lastError ?? null,
	};
}

export async function disconnectCalendar(
	userId: string,
	config: CalendarConfig,
) {
	const where = { userId, organizationId };
	const row = await prisma.limeniCalendarConnection.findFirst({
		where,
		select: { refreshToken: true },
	});
	if (!row?.refreshToken) return;
	const result = await prisma.limeniCalendarConnection.updateMany({
		where: { ...where, refreshToken: row.refreshToken },
		data: { ...reset, refreshToken: null },
	});
	if (result.count) {
		try {
			await googleClient(config).revokeToken(
				unseal(config, userId, "token", row.refreshToken),
			);
		} catch {
			return false;
		}
	}
	return true;
}

async function syncOne(
	config: CalendarConfig,
	userId: string,
	plans: typeof readCalendarSchedule,
	deadline: number,
) {
	const leaseId = randomUUID();
	const owner = { userId, organizationId };
	const claimed = await prisma.limeniCalendarConnection.updateMany({
		where: {
			...owner,
			refreshToken: { not: null },
			OR: [{ leaseUntil: null }, { leaseUntil: { lt: new Date() } }],
		},
		data: { leaseId, leaseUntil: new Date(deadline + 45000) },
	});
	if (!claimed.count) return "skipped";
	const where = { ...owner, leaseId };
	const save = (data: Prisma.LimeniCalendarConnectionUpdateManyMutationInput) =>
		prisma.limeniCalendarConnection.updateMany({ where, data });
	try {
		if (!(await ganttScope(userId))) {
			await prisma.limeniCalendarConnection.deleteMany({ where });
			return "skipped";
		}
		const row = await prisma.limeniCalendarConnection.findFirst({ where });
		if (!row?.refreshToken) return "skipped";
		const oauth = googleClient(config);
		oauth.setCredentials({
			refresh_token: unseal(config, userId, "token", row.refreshToken),
		});
		const api = calendar({ version: "v3", auth: oauth });
		const tasks = await plans();
		const calendarId = await resolveCalendar(api, row.calendarId);
		if (!(await save({ calendarId })).count) return "skipped";
		const eventCount = await syncEvents(
			api,
			calendarId,
			calendarFeed(userId),
			config.origin,
			tasks,
			deadline,
		);
		await save({ ...idle, syncedAt: new Date(), eventCount, lastError: null });
		return "synced";
	} catch (error) {
		const invalid =
			(error as { response?: { data?: { error?: unknown } } })?.response?.data
				?.error === "invalid_grant";
		await save(
			invalid
				? { ...idle, refreshToken: null, lastError: "reconnect" }
				: { ...idle, lastError: "retry" },
		);
		return "failed";
	}
}

export async function syncCalendars(userId?: string) {
	const config = calendarConfig();
	const result = { synced: 0, skipped: 0, failed: 0 };
	if (!config) return result;
	const deadline = Date.now() + 210000;
	const users = await prisma.limeniCalendarConnection.findMany({
		where: { userId, organizationId, refreshToken: { not: null } },
		select: { userId: true },
		orderBy: { updatedAt: "asc" },
	});
	let schedule: ReturnType<typeof readCalendarSchedule> | undefined;
	const plans = () => {
		schedule ??= readCalendarSchedule();
		return schedule;
	};
	for (const user of users) {
		if (Date.now() > deadline - 15000) {
			result.skipped +=
				users.length - result.synced - result.skipped - result.failed;
			break;
		}
		result[await syncOne(config, user.userId, plans, deadline)]++;
	}
	return result;
}
