import "server-only";
import type { Prisma } from "@prisma/client";
import { cache } from "react";
import { canAccessFlowConfigAdmin } from "@/lib/production-flow/config";
import { prisma } from "@/lib/utils/db";
import { hasSbStommeAssignment } from "./scope";

export async function readSbStommeOwnerAccess(
  db: Pick<
    Prisma.TransactionClient,
    "flowAssignment" | "sbStommeProjectMember" | "user"
  >,
  userId: string,
  organizationId?: string | null,
) {
  if (!organizationId) return null;

  const assignment = await db.flowAssignment.findUnique({
    where: { organizationId },
    select: {
      organizationId: true,
      flowModuleKey: true,
      enabled: true,
    },
  });
  if (!hasSbStommeAssignment(assignment, organizationId)) return null;
  const activeProjectManager = {
    organizationId,
    status: "active",
    role: "project manager",
  };
  if (
    canAccessFlowConfigAdmin(userId) &&
    (await db.user.findFirst({
      where: { id: userId, ...activeProjectManager },
      select: { id: true },
    }))
  )
    return { organizationId };

  const member = await db.sbStommeProjectMember.findFirst({
    where: {
      userId,
      workerId: null,
      role: "project_manager",
      approvedAt: { not: null },
      approvedByUserId: { not: null },
      site: { organizationId },
      user: activeProjectManager,
    },
    select: { siteId: true },
  });
  return member ? { organizationId } : null;
}

export const getSbStommeOwnerAccess = cache(
  (userId: string, organizationId?: string | null) =>
    readSbStommeOwnerAccess(prisma, userId, organizationId),
);
