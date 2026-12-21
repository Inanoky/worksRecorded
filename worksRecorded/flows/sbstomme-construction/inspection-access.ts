import "server-only";
import type { Prisma } from "@prisma/client";
import {
	type ApprovedWorkerProject,
	approvedActor,
	listApprovedSbStommeWorkerProjects,
	type Principal,
} from "./access";

export async function listInspectionProjects(
	db: Prisma.TransactionClient,
	organizationId: string,
	workerId: string,
) {
	const projects = await listApprovedSbStommeWorkerProjects(
		db,
		organizationId,
		workerId,
	);
	return filterInspectionProjects(db, workerId, projects);
}

export async function filterInspectionProjects(
	db: Prisma.TransactionClient,
	workerId: string,
	projects: ApprovedWorkerProject[],
) {
	if (!projects.length) return [];
	const assigned = await db.sbStommeProjectMember.findMany({
		where: {
			workerId,
			role: "worker",
			userId: null,
			siteId: { in: projects.map(({ id }) => id) },
			canSubmitInspection: true,
			approvedAt: { not: null },
			approvedByUserId: { not: null },
		},
		select: { siteId: true },
	});
	const authorized = new Set(assigned.map(({ siteId }) => siteId));
	return projects.filter(({ id }) => authorized.has(id));
}

export async function canSubmitInspection(
	db: Prisma.TransactionClient,
	siteId: string,
	organizationId: string,
	principal: Principal,
) {
	const access = await approvedActor(db, siteId, principal, organizationId);
	if (!access || principal.kind === "user") return access;
	const grant = await db.sbStommeProjectMember.findFirst({
		where: {
			workerId: principal.id,
			userId: null,
			siteId,
			role: "worker",
			canSubmitInspection: true,
			approvedAt: { not: null },
			approvedByUserId: { not: null },
			site: { organizationId },
		},
		select: { id: true },
	});
	return grant ? access : null;
}
