import "server-only";
import type { Prisma } from "@prisma/client";
import { canAccessFlowConfigAdmin } from "@/lib/production-flow/config";
import type { ProjectActor } from "./permissions";
import { hasSbStommeAssignment } from "./scope";
import { type WorkerLanguage, workerLanguage } from "./whatsapp-language";

export type Principal = { kind: "user" | "worker"; id: string };

export type ApprovedWorkerProject = {
  id: string;
  name: string;
  language: WorkerLanguage;
};

function workerGrant(organizationId: string, workerId: string) {
  return {
    userId: null,
    workerId,
    role: "worker" as const,
    worker: { organizationId },
  };
}

export async function listApprovedSbStommeWorkerProjects(
  db: Prisma.TransactionClient,
  organizationId: string | null,
  workerId: string,
): Promise<ApprovedWorkerProject[]> {
  if (!organizationId || !workerId) return [];
  const assignment = await db.flowAssignment.findUnique({
    where: { organizationId },
  });
  if (!hasSbStommeAssignment(assignment, organizationId)) return [];
  const grants = await db.sbStommeProjectMember.findMany({
    where: {
      ...workerGrant(organizationId, workerId),
      site: { organizationId },
      approvedAt: { not: null },
      approvedByUserId: { not: null },
    },
    orderBy: [{ site: { name: "asc" } }, { siteId: "asc" }],
    select: {
      siteId: true,
      site: { select: { name: true } },
      worker: { select: { whatsappLanguage: true } },
    },
  });
  return grants.map(({ siteId, site, worker }) => ({
    id: siteId,
    name: site.name,
    language: workerLanguage(worker?.whatsappLanguage),
  }));
}

export async function approvedActor(
  db: Prisma.TransactionClient,
  siteId: string,
  principal: Principal,
  expectedOrganizationId?: string,
) {
  if (!siteId || !principal.id) return null;
  const site = await db.site.findUnique({
    where: { id: siteId },
    select: { organizationId: true },
  });
  const organizationId = site?.organizationId;
  if (
    !organizationId ||
    (expectedOrganizationId !== undefined &&
      expectedOrganizationId !== organizationId)
  )
    return null;
  const assignment = await db.flowAssignment.findUnique({
    where: { organizationId },
  });
  if (!hasSbStommeAssignment(assignment, organizationId)) return null;
  return readApprovedProjectActor(db, siteId, organizationId, principal);
}

export async function readApprovedProjectActor(
  db: Prisma.TransactionClient,
  siteId: string,
  organizationId: string,
  principal: Principal,
) {
  const member = await db.sbStommeProjectMember.findFirst({
    where: {
      siteId,
      site: { organizationId },
      ...(principal.kind === "user"
        ? {
            userId: principal.id,
            workerId: null,
            user: { organizationId, status: "active" },
          }
        : {
            ...workerGrant(organizationId, principal.id),
            approvedAt: { not: null },
            approvedByUserId: { not: null },
          }),
    },
    select: {
      role: true,
      approvedAt: true,
      approvedByUserId: true,
      ...(principal.kind === "worker"
        ? { worker: { select: { whatsappLanguage: true } } }
        : {}),
    },
  });
  if (!member) {
    if (principal.kind !== "user") return null;
    const userId = principal.id;
    const managedSite = await db.site.findFirst({
      where: {
        id: siteId,
        organizationId,
        ...(canAccessFlowConfigAdmin(userId) ? {} : { userId }),
        organization: { users: { some: { id: userId, status: "active" } } },
      },
      select: { id: true },
    });
    if (!managedSite) return null;
    return {
      organizationId,
      actor: { role: "project_manager" as const, siteId, userId },
    };
  }
  if (
    principal.kind === "user" &&
    (!member.approvedAt || !member.approvedByUserId)
  )
    return null;
  let actor: ProjectActor;
  if (member.role === "worker" && principal.kind === "worker") {
    actor = { role: member.role, siteId, workerId: principal.id };
  } else if (member.role !== "worker" && principal.kind === "user") {
    actor = { role: member.role, siteId, userId: principal.id };
  } else return null;
  return {
    organizationId,
    actor,
    ...(actor.role === "worker"
      ? { language: workerLanguage(member.worker?.whatsappLanguage) }
      : {}),
  };
}
