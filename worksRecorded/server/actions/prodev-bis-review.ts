"use server";

import { Prisma } from "@prisma/client";
import { z } from "zod";
import { isProdevOrganization } from "@/lib/branding/prodev";
import { getAuthorizedProjectSite } from "@/lib/projects/authorized-project-site";
import {
	changeProdevBisReview,
	defaultProdevBisReview,
	type ProdevBisReviewUpdate,
	prodevBisReviewStatusSchema,
	readProdevBisReview,
} from "@/lib/site-diary/prodev-bis-review";
import { prisma } from "@/lib/utils/db";
import { requireUser } from "@/lib/utils/requireUser";

const scope = z.object({
	siteId: z.string().uuid(),
	recordId: z.string().uuid(),
});
const mutation = scope.extend({
	requestId: z.string().uuid(),
	status: prodevBisReviewStatusSchema,
	expectedVersion: z.number().int().nonnegative(),
});

async function authorizedScope(input: z.infer<typeof scope>) {
	const user = await requireUser();
	const site = await getAuthorizedProjectSite(user.id, input.siteId);
	if (!site?.organizationId || !isProdevOrganization(site.organization?.name))
		throw new Error("Nav piekļuves ProDev projektam.");
	return {
		user,
		where: {
			id: input.recordId,
			siteId: input.siteId,
			organizationId: site.organizationId,
			archivedAt: null,
		},
	};
}

type ReviewScope = Awaited<ReturnType<typeof authorizedScope>>["where"];
type ReviewRow = { id: string; evalMetadata: Prisma.JsonValue };

function reviewGroupQuery(where: ReviewScope, lock = false) {
	return Prisma.sql`
		WITH selected AS (
			SELECT COALESCE(NULLIF("evalMetadata" #>> '{prodevDailySplit,originalDiaryRecordId}', ''), id) AS job
			FROM public.sitediaryrecords
			WHERE id = ${where.id} AND "siteId" = ${where.siteId}
				AND "organizationId" = ${where.organizationId} AND "archivedAt" IS NULL
		)
		SELECT member.id, member."evalMetadata"
		FROM public.sitediaryrecords AS member
		JOIN selected ON selected.job =
			COALESCE(NULLIF(member."evalMetadata" #>> '{prodevDailySplit,originalDiaryRecordId}', ''), member.id)
		WHERE member."siteId" = ${where.siteId}
			AND member."organizationId" = ${where.organizationId}
			AND member."archivedAt" IS NULL
		ORDER BY member.id
		${lock ? Prisma.sql`FOR UPDATE OF member` : Prisma.empty}
	`;
}

function toUpdates(rows: ReviewRow[]): ProdevBisReviewUpdate[] {
	return rows.map((row) => ({
		recordId: row.id,
		state: readProdevBisReview(row.evalMetadata) ?? defaultProdevBisReview,
	}));
}

export async function getProdevBisReview(args: z.input<typeof scope>) {
	const { where } = await authorizedScope(scope.parse(args));
	const rows = await prisma.$queryRaw<ReviewRow[]>(reviewGroupQuery(where));
	if (!rows.some((row) => row.id === where.id))
		throw new Error("Ieraksts nav pieejams šajā projektā.");
	return toUpdates(rows);
}

export async function saveProdevBisReview(args: z.input<typeof mutation>) {
	const input = mutation.parse(args);
	const { user, where } = await authorizedScope(input);
	const actor = await prisma.user.findUnique({
		where: { id: user.id },
		select: { firstName: true, lastName: true, email: true },
	});
	const actorName =
		[actor?.firstName, actor?.lastName].filter(Boolean).join(" ") ||
		actor?.email ||
		user.id;
	return prisma.$transaction(
		async (tx) => {
			const rows = await tx.$queryRaw<ReviewRow[]>(
				reviewGroupQuery(where, true),
			);
			const updates = toUpdates(rows);
			const selected = updates.find((update) => update.recordId === where.id);
			if (!selected) throw new Error("Ieraksts nav pieejams šajā projektā.");
			if (selected.state.history.some((event) => event.id === input.requestId))
				return updates;

			const change = {
				id: input.requestId,
				to: input.status,
				actorId: user.id,
				actorName,
				at: new Date().toISOString(),
			};
			const selectedNext = changeProdevBisReview(selected.state, {
				...change,
				expectedVersion: input.expectedVersion,
			});
			const changed: ProdevBisReviewUpdate[] = [];
			for (const update of updates) {
				const current = update.state;
				const next =
					update.recordId === selected.recordId
						? selectedNext
						: changeProdevBisReview(current, {
								...change,
								expectedVersion: current.version,
							});
				if (next === current) continue;

				update.state = next;
				changed.push(update);
			}
			if (changed.length > 0) {
				await tx.$executeRaw`
				UPDATE public.sitediaryrecords AS member
				SET "evalMetadata" = jsonb_set(
					CASE WHEN jsonb_typeof(member."evalMetadata") = 'object'
						THEN member."evalMetadata" ELSE '{}'::jsonb END,
					'{prodevBisReview}', review.state
				)
				FROM jsonb_to_recordset(${JSON.stringify(changed)}::jsonb)
					AS review("recordId" text, state jsonb)
				WHERE member.id = review."recordId"
			`;
			}
			return updates;
		},
		{ timeout: 15_000 },
	);
}
