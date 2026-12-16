import "server-only";
import type { Prisma } from "@prisma/client";
import type { ProjectActor } from "./permissions";
import {
  hasSbStommeAssignment,
  isSbStommePilotOrganization,
  pilotSiteIds,
} from "./scope";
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
  if (
    !organizationId ||
    !workerId ||
    !isSbStommePilotOrganization(organizationId)
  )
    return [];
  const assignment = await db.flowAssignment.findUnique({
    where: { organizationId },
  });
  if (!hasSbStommeAssignment(assignment, organizationId)) return [];
  const siteIds = pilotSiteIds(assignment);
  if (!siteIds.length) return [];
  const grants = await db.sbStommeProjectMember.findMany({
    where: {
      ...workerGrant(organizationId, workerId),
      siteId: { in: siteIds },
      site: { organizationId },
      approvedAt: { not: null },
      approvedByUserId: { not: null },
    },
    orderBy: [{ site: { name: "asc" } }, { siteId: "asc" }],
    select: {
      siteId: true,
      site: { select: { name: true } },
      whatsappLanguage: true,
    },
  });
  return grants.map(({ siteId, site, whatsappLanguage }) => ({
    id: siteId,
    name: site.name,
    language: workerLanguage(whatsappLanguage),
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
    !isSbStommePilotOrganization(organizationId) ||
    (expectedOrganizationId !== undefined &&
      expectedOrganizationId !== organizationId)
  )
    return null;
  const assignment = await db.flowAssignment.findUnique({
    where: { organizationId },
  });
  if (!assignment?.enabled || !pilotSiteIds(assignment).includes(siteId))
    return null;
  return readApprovedProjectActor(db, siteId, organizationId, principal);
}

export async function readApprovedProjectActor(
  db: Prisma.TransactionClient,
  siteId: string,
  organizationId: string,
  principal: Principal,
) {
  if (!isSbStommePilotOrganization(organizationId)) return null;
  const member = await db.sbStommeProjectMember.findFirst({
    where: {
      siteId,
      site: { organizationId },
      approvedAt: { not: null },
      approvedByUserId: { not: null },
      ...(principal.kind === "user"
        ? {
            userId: principal.id,
            workerId: null,
            user: { organizationId, status: "active" },
          }
        : workerGrant(organizationId, principal.id)),
    },
    select: {
      role: true,
      ...(principal.kind === "worker" ? { whatsappLanguage: true } : {}),
    },
  });
  if (!member) return null;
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
      ? { language: workerLanguage(member.whatsappLanguage) }
      : {}),
  };
}
