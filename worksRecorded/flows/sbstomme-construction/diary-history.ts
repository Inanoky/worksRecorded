import "server-only";

import type { Prisma } from "@prisma/client";
import { readDiaryEditHistory } from "./diary-edit-history";
import { diaryRecordScope } from "./diary-record";

function fullName(firstName: string | null, lastName: string | null) {
	return [firstName, lastName].filter(Boolean).join(" ").trim() || null;
}

export async function readSbStommeRecordHistory(
	tx: Prisma.TransactionClient,
	siteId: string,
	organizationId: string,
	entryId: string,
) {
	const record = await tx.sitediaryrecords.findFirst({
		where: { id: entryId, ...diaryRecordScope(siteId, organizationId) },
		select: {
			diaryNumber: true,
			Works: true,
			workerId: true,
			evalMetadata: true,
		},
	});
	if (!record) throw new Error("Ieraksts nav pieejams.");

	const edits = readDiaryEditHistory(record).reverse();

	const missingNames = edits.filter((edit) => !edit.actor.name?.trim());
	const userIds = [
		...new Set(
			missingNames
				.filter((edit) => edit.actor.kind === "user")
				.map((edit) => edit.actor.id),
		),
	];
	const workerIds = [
		...new Set(
			missingNames
				.filter((edit) => edit.actor.kind === "worker")
				.map((edit) => edit.actor.id),
		),
	];
	const [users, workers] = await Promise.all([
		userIds.length
			? tx.user.findMany({
					where: { id: { in: userIds } },
					select: { id: true, firstName: true, lastName: true },
				})
			: [],
		workerIds.length
			? tx.workers.findMany({
					where: { id: { in: workerIds } },
					select: { id: true, name: true, surname: true },
				})
			: [],
	]);
	const names = new Map([
		...users.map(
			(user) =>
				[`user:${user.id}`, fullName(user.firstName, user.lastName)] as const,
		),
		...workers.map(
			(worker) =>
				[`worker:${worker.id}`, fullName(worker.name, worker.surname)] as const,
		),
	]);
	return {
		diaryNumber: record.diaryNumber,
		work: record.Works,
		events: edits.map(({ at, actor, changes }) => ({
			at,
			actor: {
				kind: actor.kind,
				name:
					actor.name?.trim() || names.get(`${actor.kind}:${actor.id}`) || null,
			},
			changes,
			hasDetails: changes.length > 0,
		})),
	};
}
