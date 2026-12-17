import "server-only";
import type { Prisma } from "@prisma/client";
import type { createPerfTrace } from "@/lib/observability/perf";
import { getAuthorizedProjectSite } from "@/lib/projects/authorized-project-site";
import { readApprovedProjectActor } from "./access";
import { readSbStommeOwnerAccess } from "./owner-access";
import { hasSbStommeAssignment } from "./scope";

export async function requireSbStommeDiaryAccess(
  db: Prisma.TransactionClient,
  siteId: string,
  userId: string,
  trace: ReturnType<typeof createPerfTrace>,
) {
  const site = await trace.measure("siteAccess", () =>
    getAuthorizedProjectSite(userId, siteId, db),
  );
  const organizationId = site?.organizationId;
  if (!organizationId) throw new Error("Nav piekļuves projektam.");

  const assignment = await trace.measure("assignment", () =>
    db.flowAssignment.findUnique({ where: { organizationId } }),
  );
  if (!hasSbStommeAssignment(assignment, organizationId)) {
    throw new Error("Nav piekļuves projektam.");
  }

  const access = await trace.measure("projectGrant", () =>
    readApprovedProjectActor(db, siteId, organizationId, {
      kind: "user",
      id: userId,
    }),
  );
  const canManageTeam = Boolean(access && access.actor.role !== "worker");
  if (
    !canManageTeam &&
    !(await trace.measure("ownerAccess", () =>
      readSbStommeOwnerAccess(db, userId, organizationId),
    ))
  )
    throw new Error("Nav piekļuves projektam.");

  return { site: { ...site, organizationId }, canManageTeam };
}
