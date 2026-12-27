import "server-only";
import type { Prisma } from "@prisma/client";
import { diaryMetadata, diaryRecordScope } from "./diary-record";
import type { WorkDiaryLabel } from "./work-diary-analysis";

type PersonKind = "worker" | "user";

type DiaryPersonRecord = {
	workerId?: string | null;
	userId?: string | null;
	evalMetadata?: Prisma.JsonValue;
	Worker?: { name: string | null; surname: string | null } | null;
	User?: { firstName: string | null; lastName: string | null } | null;
};

export const diaryOwnWorkWhere = {
	workerId: null,
	evalMetadata: {
		path: ["sbStommeManagement", "ownWork"],
		equals: true,
	},
} satisfies Prisma.sitediaryrecordsWhereInput;

export function parseDiaryPersonKey(key: string | null) {
	if (!key) return null;
	const match = /^(worker|user):(.+)$/u.exec(key);
	if (!match) throw new Error("Nederīgs darbinieka filtrs.");
	return { kind: match[1] as PersonKind, id: match[2] };
}

// The existing deviation register stores a text key in workerId. Preserve historical
// worker UUIDs and use the diary's user:<id> namespace for manager submissions.
export function deviationReporterId(kind: PersonKind, id: string) {
	return kind === "user" ? `user:${id}` : id;
}

export function deviationReporterLabel(
	workerId: string,
	reportedBy: string,
	lv = true,
) {
	return workerId.startsWith("user:")
		? personLabel("user", workerId.slice("user:".length), reportedBy, lv)
		: personLabel("worker", workerId, reportedBy, lv);
}

function personLabel(
	kind: PersonKind,
	id: string,
	name: string,
	lv: boolean,
): WorkDiaryLabel {
	return {
		key: `${kind}:${id}`,
		label:
			name.trim() ||
			(kind === "worker"
				? lv
					? "Darbinieks"
					: "Worker"
				: lv
					? "Vadītājs"
					: "Manager"),
	};
}

function fullName(first?: string | null, last?: string | null) {
	return [first?.trim(), last?.trim()].filter(Boolean).join(" ");
}

export function diaryPerson(
	record: DiaryPersonRecord,
	lv = true,
): WorkDiaryLabel | undefined {
	if (record.workerId) {
		return personLabel(
			"worker",
			record.workerId,
			fullName(record.Worker?.name, record.Worker?.surname),
			lv,
		);
	}
	const management = diaryMetadata(record).stored.sbStommeManagement;
	if (
		record.userId &&
		management &&
		typeof management === "object" &&
		!Array.isArray(management) &&
		management.ownWork === true
	) {
		return personLabel(
			"user",
			record.userId,
			fullName(record.User?.firstName, record.User?.lastName),
			lv,
		);
	}
}

export async function readDiaryPeople(
	db: Pick<
		Prisma.TransactionClient,
		"workers" | "user" | "sbStommeDeviation" | "sbStommeInspection"
	>,
	siteId: string,
	organizationId: string,
	lv: boolean,
) {
	const records = diaryRecordScope(siteId, organizationId);
	const registers = { siteId, organizationId };
	const [workers, managers, deviations, inspections] = await Promise.all([
		db.workers.findMany({
			where: { sitediaryrecords: { some: records } },
			select: { id: true, name: true, surname: true },
		}),
		db.user.findMany({
			where: {
				sitediaryrecords: { some: { ...records, ...diaryOwnWorkWhere } },
			},
			select: { id: true, firstName: true, lastName: true },
		}),
		db.sbStommeDeviation.findMany({
			where: registers,
			distinct: ["workerId"],
			orderBy: [{ createdAt: "desc" }, { id: "desc" }],
			select: { workerId: true, reportedBy: true },
		}),
		db.sbStommeInspection.findMany({
			where: registers,
			distinct: ["submittedByKind", "submittedById"],
			orderBy: [{ createdAt: "desc" }, { id: "desc" }],
			select: { submittedByKind: true, submittedById: true, submittedBy: true },
		}),
	]);
	const people = [
		...deviations.map(({ workerId, reportedBy }) =>
			deviationReporterLabel(workerId, reportedBy, lv),
		),
		...inspections.flatMap(({ submittedByKind, submittedById, submittedBy }) =>
			submittedByKind === "worker" || submittedByKind === "user"
				? [personLabel(submittedByKind, submittedById, submittedBy, lv)]
				: [],
		),
		...workers.map(({ id, name, surname }) =>
			personLabel("worker", id, fullName(name, surname), lv),
		),
		...managers.map(({ id, firstName, lastName }) =>
			personLabel("user", id, fullName(firstName, lastName), lv),
		),
	];
	return [...new Map(people.map((person) => [person.key, person])).values()];
}
