"use server";

import { revalidatePath } from "next/cache";
import { notFound } from "next/navigation";
import { z } from "zod";
import { getWorkspaceAccess } from "@/components/projects/workspace-access";
import { approvedActor } from "@/flows/sbstomme-construction/access";
import {
	inspectionDiarySelect,
	mapInspectionDiaryRow,
} from "@/flows/sbstomme-construction/inspection-diary-read";
import {
	inspectionFields,
	inspectionReviewProblemOptions,
	inspectionWeek,
} from "@/flows/sbstomme-construction/inspection-fields";
import {
	inspectionQuery,
	type RegisterSearch,
	registerPageSize,
} from "@/flows/sbstomme-construction/register-query";
import { FLOW_MODULE_KEYS } from "@/lib/flows/types";
import { organizationWorkerWhere } from "@/lib/flows/worker-organization-scope";
import { prisma } from "@/lib/utils/db";
import { requireUser } from "@/lib/utils/requireUser";

export async function getSbStommeInspectionPage(
	siteId: string,
	search: RegisterSearch,
) {
	if (typeof siteId !== "string" || !siteId) notFound();
	const workspace = await getWorkspaceAccess(siteId);
	if (
		workspace.flowModuleKey !== FLOW_MODULE_KEYS.SBSTOMME_CONSTRUCTION ||
		!workspace.organizationId
	)
		notFound();
	const { status, week, page: requestedPage } = inspectionQuery(search);
	const { start, end } = inspectionWeek(week);
	const scope = { siteId, organizationId: workspace.organizationId };
	const where = {
		...scope,
		inspectionDate: { gte: start, lt: end },
		...(status === "approved"
			? { approvedAt: { not: null } }
			: status === "pending"
				? { approvedAt: null }
				: {}),
	};
	const [count, workers] = await Promise.all([
		prisma.sbStommeInspection.count({ where }),
		workspace.sbStommeRole
			? prisma.sbStommeProjectMember.findMany({
					where: {
						role: "worker",
						siteId,
						userId: null,
						worker: organizationWorkerWhere(scope.organizationId),
						canSubmitInspection: true,
						approvedAt: { not: null },
						approvedByUserId: { not: null },
					},
					select: {
						workerId: true,
						canSubmitInspection: true,
						worker: { select: { name: true, surname: true, phone: true } },
					},
					orderBy: [
						{ worker: { name: "asc" } },
						{ worker: { surname: "asc" } },
					],
				})
			: [],
	]);
	const lastPage = Math.max(1, Math.ceil(count / registerPageSize));
	const page = Math.min(requestedPage, lastPage);
	const reports = await prisma.sbStommeInspection.findMany({
		where,
		orderBy: [{ inspectionDate: "desc" }, { number: "desc" }],
		skip: (page - 1) * registerPageSize,
		take: registerPageSize,
		select: {
			id: true,
			number: true,
			inspectionDate: true,
			supplier: true,
			submittedBy: true,
			problems: true,
			description: true,
			photos: true,
			updatedAt: true,
			approvedAt: true,
		},
	});
	return {
		projectName: workspace.name,
		role: workspace.sbStommeRole,
		count,
		page,
		lastPage,
		workers: workers.map(({ worker, ...member }) => ({
			...member,
			worker: worker
				? {
						name: worker.name,
						surname: worker.surname,
						hasPhone: Boolean(worker.phone),
					}
				: null,
		})),
		reports,
	};
}

export async function setSbStommeInspectionWorkers(
	siteId: string,
	input: FormData,
) {
	const user = await requireUser();
	const workerIds = Array.from(
		new Set(
			input
				.getAll("inspector")
				.filter((id): id is string => typeof id === "string" && Boolean(id)),
		),
	);
	if (workerIds.length > 2)
		throw new Error("Var norīkot līdz diviem darbiniekiem.");
	await prisma.$transaction(
		async (db) => {
			const access = await approvedActor(db, siteId, {
				kind: "user",
				id: user.id,
			});
			if (!access || access.actor.role === "worker") notFound();
			const { organizationId } = access;
			const workers = await db.workers.findMany({
				where: { id: { in: workerIds }, ...organizationWorkerWhere(organizationId) },
				select: { id: true, phone: true },
			});
			if (workers.length !== workerIds.length || workers.some(({ phone }) => !phone?.trim()))
				throw new Error("Izvēlies organizācijas darbiniekus ar tālruņa numuru.");
			const projectInspectors = {
				siteId,
				role: "worker" as const,
				userId: null,
				site: { organizationId },
				canSubmitInspection: true,
			};
			const current = await db.sbStommeProjectMember.findMany({
				where: {
					...projectInspectors,
					workerId: { in: workerIds },
					approvedAt: { not: null },
					approvedByUserId: { not: null },
				},
				select: { workerId: true },
			});
			await db.sbStommeProjectMember.updateMany({
				where: {
					...projectInspectors,
					...(workerIds.length > 0 ? { workerId: { notIn: workerIds } } : {}),
				},
				data: { canSubmitInspection: false },
			});
			const approvedAt = new Date();
			for (const workerId of workerIds) {
				if (current.some((member) => member.workerId === workerId)) continue;
				const data = {
					workerId,
					userId: null,
					role: "worker" as const,
					approvedAt,
					approvedByUserId: user.id,
					canSubmitInspection: true,
				};
				await db.sbStommeProjectMember.upsert({
					where: { siteId_workerId: { siteId, workerId } },
					create: { siteId, ...data },
					update: data,
				});
			}
		},
		{ isolationLevel: "Serializable" },
	);
	revalidatePath(`/dashboard/sites/${siteId}/settings`);
}

export async function reviewSbStommeInspection(
	siteId: string,
	reportId: string,
	revision: string,
	input: FormData,
) {
	const user = await requireUser();
	const id = z.string().uuid().parse(reportId);
	const previousRevision = z.string().datetime().parse(revision);
	const values = {
		supplier: input.get("supplier"),
		inspection_date: input.get("inspection_date"),
		problems: input.getAll("problems"),
		description: input.get("description"),
	};
	const approve = input.get("intent") === "approve";
	const result = await prisma.$transaction(
		async (db) => {
			const access = await approvedActor(db, siteId, {
				kind: "user",
				id: user.id,
			});
			if (!access || access.actor.role === "worker") notFound();
			const where = { id, siteId, organizationId: access.organizationId };
			const report = await db.sbStommeInspection.findFirst({
				where,
				select: { photos: true, problems: true },
			});
			if (!report) notFound();
			const fields = inspectionFields(
				inspectionReviewProblemOptions(report.problems),
			).safeParse(values);
			if (!fields.success) return { ok: false, notice: "invalid" } as const;
			if (fields.data.problems.length && !report.photos.length)
				return { ok: false, notice: "photo-required" } as const;
			const [saved] = await db.sbStommeInspection.updateManyAndReturn({
				where: { ...where, updatedAt: new Date(previousRevision) },
				data: {
					...fields.data,
					approvedAt: approve ? new Date() : null,
					approvedBy: approve ? user.id : null,
				},
				select: inspectionDiarySelect,
			});
			return saved
				? ({ ok: true, row: mapInspectionDiaryRow(saved, true) } as const)
				: ({ ok: false, notice: "conflict" } as const);
		},
		{ isolationLevel: "Serializable" },
	);
	return result;
}
