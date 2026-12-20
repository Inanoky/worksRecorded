import "server-only";

import type { Prisma } from "@prisma/client";
import {
	approvedWorkQuantity,
	attributedWorkQuantity,
	type DiaryEntry,
	type DiaryTask,
} from "./diary-analysis";
import { buildSbStommeDiary } from "./diary-data";
import { diaryRecordScope, diaryReviewFields } from "./diary-record";
import {
	type ReportDateRange,
	type ReportPerson,
	reportIncludesDate,
} from "./internal-report-query";

type DiaryRecord = Parameters<typeof buildSbStommeDiary>[0]["records"][number];
type ReportSite = {
	id: string;
	organizationId: string;
	name: string;
	siteDiaryRecordsMap: unknown;
};

export type InternalReportFact = {
	entry: DiaryEntry;
	personKey: string | null;
	submittedBy: string | null;
	task: DiaryTask | null;
	attributedQuantity: number | null;
	normMinutes: number | null;
};

export type InternalReportData = {
	projectName: string;
	period: ReportDateRange;
	people: ReportPerson[];
	facts: InternalReportFact[];
	budget: { plannedMinutes: number | null; unbudgetedPositions: number };
};

function displayName(first?: string | null, last?: string | null) {
	return [first?.trim(), last?.trim()].filter(Boolean).join(" ");
}

function sortPeople(people: ReportPerson[]) {
	return people.sort(
		(a, b) => a.name.localeCompare(b.name, "lv") || a.key.localeCompare(b.key),
	);
}

function personForRecord(
	row: DiaryRecord,
	entry: DiaryEntry,
): ReportPerson | null {
	if (entry.status === "historical") return null;
	if (row.workerId)
		return {
			key: `worker:${row.workerId}`,
			name: entry.workerName || "Darbinieks",
			kind: "worker",
		};
	if (row.userId)
		return {
			key: `user:${row.userId}`,
			name: entry.workerName || "Vadītājs",
			kind: "manager",
		};
	return null;
}

export function buildInternalReportData(args: {
	projectName: string;
	analytics: unknown;
	siteDiaryRecordsMap: unknown;
	records: DiaryRecord[];
	people: ReportPerson[];
	period: ReportDateRange;
}): InternalReportData {
	const { entries, tasks } = buildSbStommeDiary(args);
	const taskById = new Map(tasks.map((task) => [task.id, task]));
	const recordById = new Map(args.records.map((record) => [record.id, record]));
	const people = new Map(args.people.map((person) => [person.key, person]));
	const facts: InternalReportFact[] = [];

	for (const entry of entries) {
		if (
			entry.date
				? !reportIncludesDate(entry.date, args.period)
				: args.period.from || args.period.through
		)
			continue;
		const record = recordById.get(entry.id);
		if (!record) continue;
		const person = personForRecord(record, entry);
		if (person && !people.has(person.key)) people.set(person.key, person);
		const task = entry.taskId ? (taskById.get(entry.taskId) ?? null) : null;
		const quantity = task ? approvedWorkQuantity(entry, task) : null;
		const normMinutes =
			quantity !== null && entry.minutes !== null && task?.hoursPerUnit != null
				? quantity * task.hoursPerUnit * 60
				: null;
		facts.push({
			entry,
			personKey: person?.key ?? null,
			submittedBy:
				person?.name ??
				(displayName(record.Worker?.name, record.Worker?.surname) ||
					displayName(record.User?.firstName, record.User?.lastName) ||
					null),
			task,
			attributedQuantity:
				entry.status === "historical" ? null : attributedWorkQuantity(entry),
			normMinutes,
		});
	}

	let plannedMinutes: number | null = null;
	let unbudgetedPositions = 0;
	for (const task of tasks) {
		if (task.plannedQuantity === null || task.hoursPerUnit === null) {
			unbudgetedPositions += 1;
			continue;
		}
		plannedMinutes =
			(plannedMinutes ?? 0) + task.plannedQuantity * task.hoursPerUnit * 60;
	}

	return {
		projectName: args.projectName,
		period: args.period,
		people: sortPeople([...people.values()]),
		facts,
		budget: { plannedMinutes, unbudgetedPositions },
	};
}

export function summarizeReportHours(facts: InternalReportFact[]) {
	let approvedMinutes = 0;
	let pendingMinutes = 0;
	let comparableMinutes = 0;
	let normMinutes: number | null = null;
	for (const { entry, normMinutes: earned } of facts) {
		if (entry.minutes === null) continue;
		if (entry.status === "pending") pendingMinutes += entry.minutes;
		if (entry.status !== "approved") continue;
		approvedMinutes += entry.minutes;
		if (earned === null) continue;
		comparableMinutes += entry.minutes;
		normMinutes = (normMinutes ?? 0) + earned;
	}
	const varianceMinutes =
		normMinutes === null ? null : normMinutes - comparableMinutes;
	return {
		approvedMinutes,
		pendingMinutes,
		comparableMinutes,
		normMinutes,
		unmeasuredMinutes: approvedMinutes - comparableMinutes,
		varianceMinutes,
		varianceRatio:
			normMinutes && varianceMinutes !== null
				? varianceMinutes / normMinutes
				: null,
	};
}

export async function readReportPeople(
	db: Pick<Prisma.TransactionClient, "workers" | "user">,
	siteId: string,
	organizationId: string,
): Promise<ReportPerson[]> {
	const records = diaryRecordScope(siteId, organizationId);
	const [workers, managers] = await Promise.all([
		db.workers.findMany({
			where: {
				OR: [
					{
						organizationId,
						OR: [
							{ siteId },
							{
								sbStommeProjectMemberships: {
									some: {
										siteId,
										role: "worker",
										approvedAt: { not: null },
										approvedByUserId: { not: null },
									},
								},
							},
						],
					},
					{ sitediaryrecords: { some: records } },
				],
			},
			select: { id: true, name: true, surname: true },
		}),
		db.user.findMany({
			where: {
				sitediaryrecords: {
					some: {
						...records,
						workerId: null,
						evalMetadata: {
							path: ["sbStommeManagement", "ownWork"],
							equals: true,
						},
					},
				},
			},
			select: { id: true, firstName: true, lastName: true },
		}),
	]);
	return sortPeople([
		...workers.map((worker) => ({
			key: `worker:${worker.id}`,
			name: displayName(worker.name, worker.surname) || "Darbinieks",
			kind: "worker" as const,
		})),
		...managers.map((manager) => ({
			key: `user:${manager.id}`,
			name: displayName(manager.firstName, manager.lastName) || "Vadītājs",
			kind: "manager" as const,
		})),
	]);
}

export async function readInternalReportData(
	tx: Prisma.TransactionClient,
	site: ReportSite,
	period: ReportDateRange,
) {
	const { id: siteId, organizationId } = site;
	const from = period.from
		? new Date(`${period.from}T00:00:00.000Z`)
		: undefined;
	const end = period.through
		? new Date(`${period.through}T00:00:00.000Z`)
		: undefined;
	if (end) end.setUTCDate(end.getUTCDate() + 1);
	const [analytics, records, people] = await Promise.all([
		tx.analytics.findUnique({
			where: { siteId },
			select: { currentWeekProgress: true },
		}),
		tx.sitediaryrecords.findMany({
			where: {
				...diaryRecordScope(siteId, organizationId),
				...(from || end ? { Date: { gte: from, lt: end } } : {}),
			},
			orderBy: [{ Date: "asc" }, { diaryNumber: "asc" }],
			select: {
				...diaryReviewFields,
				diaryNumber: true,
				Worker: { select: { name: true, surname: true } },
				User: { select: { firstName: true, lastName: true } },
			},
		}),
		readReportPeople(tx, siteId, organizationId),
	]);
	return buildInternalReportData({
		projectName: site.name,
		siteDiaryRecordsMap: site.siteDiaryRecordsMap,
		analytics: analytics?.currentWeekProgress,
		records,
		people,
		period,
	});
}
