"use server";

import { revalidatePath } from "next/cache";
import { notFound, redirect } from "next/navigation";
import { z } from "zod";
import { getWorkspaceAccess } from "@/components/projects/workspace-access";
import { approvedActor } from "@/flows/sbstomme-construction/access";
import {
	inspectionFields,
	inspectionWeek,
} from "@/flows/sbstomme-construction/inspection-fields";
import {
	inspectionQuery,
	type RegisterSearch,
	registerPageSize,
} from "@/flows/sbstomme-construction/register-query";
import { FLOW_MODULE_KEYS } from "@/lib/flows/types";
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
						worker: { organizationId: scope.organizationId },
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
			const candidates = {
				siteId,
				role: "worker" as const,
				userId: null,
				site: { organizationId: access.organizationId },
				worker: { organizationId: access.organizationId },
			};
			const approved = {
				...candidates,
				workerId: { in: workerIds },
				approvedAt: { not: null },
				approvedByUserId: { not: null },
			};
			if (
				(await db.sbStommeProjectMember.count({ where: approved })) !==
				workerIds.length
			)
				throw new Error("Izvēlies apstiprinātus projekta darbiniekus.");
			await db.sbStommeProjectMember.updateMany({
				where: { ...candidates, canSubmitInspection: true },
				data: { canSubmitInspection: false },
			});
			await db.sbStommeProjectMember.updateMany({
				where: approved,
				data: { canSubmitInspection: true },
			});
		},
		{ isolationLevel: "Serializable" },
	);
	revalidatePath(`/dashboard/sites/${siteId}/inspections`);
}

export async function reviewSbStommeInspection(
	siteId: string,
	reportId: string,
	revision: string,
	week: string,
	input: FormData,
) {
	const user = await requireUser();
	const id = z.string().uuid().parse(reportId);
	const previousRevision = z.string().datetime().parse(revision);
	const fields = inspectionFields.safeParse({
		supplier: input.get("supplier"),
		inspection_date: input.get("inspection_date"),
		problems: input.getAll("problems"),
		description: input.get("description"),
	});
	const approve = input.get("intent") === "approve";
	const notice = await prisma.$transaction(
		async (db) => {
			const access = await approvedActor(db, siteId, {
				kind: "user",
				id: user.id,
			});
			if (!access || access.actor.role === "worker") notFound();
			const where = { id, siteId, organizationId: access.organizationId };
			const report = await db.sbStommeInspection.findFirst({
				where,
				select: { photos: true },
			});
			if (!report) notFound();
			if (!fields.success) return "invalid";
			if (fields.data.problems.length && !report.photos.length)
				return "photo-required";
			const result = await db.sbStommeInspection.updateMany({
				where: { ...where, updatedAt: new Date(previousRevision) },
				data: {
					...fields.data,
					approvedAt: approve ? new Date() : null,
					approvedBy: approve ? user.id : null,
				},
			});
			return result.count ? (approve ? "approved" : "saved") : "conflict";
		},
		{ isolationLevel: "Serializable" },
	);
	const start = inspectionWeek(week).start.toISOString().slice(0, 10);
	const path = `/dashboard/sites/${siteId}/inspections`;
	revalidatePath(path);
	if (notice === "approved" || notice === "saved") {
		const nextWeek = inspectionWeek(
			fields.success
				? fields.data.inspectionDate.toISOString().slice(0, 10)
				: start,
		)
			.start.toISOString()
			.slice(0, 10);
		redirect(`${path}?week=${nextWeek}&notice=${notice}#${id}`);
	}
	redirect(`${path}?week=${start}&notice=${notice}#${id}`);
}
