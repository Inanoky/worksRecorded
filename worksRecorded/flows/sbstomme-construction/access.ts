import "server-only";
import type { Prisma } from "@prisma/client";
import type { ProjectActor } from "./permissions";
import { isSbStommePilotOrganization, pilotSiteId } from "./scope";

export type Principal = { kind: "user" | "worker"; id: string };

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
  if (!assignment?.enabled || pilotSiteId(assignment) !== siteId) return null;
  const member = await db.sbStommeProjectMember.findFirst({
    where: {
      siteId,
      approvedAt: { not: null },
      approvedByUserId: { not: null },
      ...(principal.kind === "user"
        ? {
            userId: principal.id,
            workerId: null,
            user: { organizationId, status: "active" },
          }
        : {
            workerId: principal.id,
            userId: null,
            worker: { organizationId, siteId },
          }),
    },
    select: { role: true },
  });
  if (!member) return null;
  let actor: ProjectActor;
  if (member.role === "worker" && principal.kind === "worker") {
    actor = { role: member.role, siteId, workerId: principal.id };
  } else if (member.role !== "worker" && principal.kind === "user") {
    actor = { role: member.role, siteId, userId: principal.id };
  } else return null;
  return { organizationId, actor };
}
