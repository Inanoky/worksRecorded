import "server-only";
import type { Prisma } from "@prisma/client";
import { cache } from "react";
import { prisma } from "@/lib/utils/db";
import {
  hasSbStommeAssignment,
  isSbStommePilotOrganization,
  pilotSiteIds,
} from "./scope";

export async function readSbStommeOwnerAccess(
  db: Pick<
    Prisma.TransactionClient,
    "flowAssignment" | "sbStommeProjectMember"
  >,
  userId: string,
  organizationId?: string | null,
) {
  if (!organizationId || !isSbStommePilotOrganization(organizationId))
    return null;

  const assignment = await db.flowAssignment.findUnique({
    where: { organizationId },
    select: {
      organizationId: true,
      flowModuleKey: true,
      enabled: true,
      defaultConstructionProfile: true,
    },
  });
  if (!hasSbStommeAssignment(assignment, organizationId)) return null;
  const siteIds = pilotSiteIds(assignment);
  if (!siteIds.length) return null;

  const member = await db.sbStommeProjectMember.findFirst({
    where: {
      siteId: { in: siteIds },
      userId,
      workerId: null,
      role: "project_manager",
      approvedAt: { not: null },
      approvedByUserId: { not: null },
      site: { organizationId },
      user: { organizationId, status: "active" },
    },
    select: { siteId: true },
  });
  return member ? { organizationId } : null;
}

export const getSbStommeOwnerAccess = cache(
  (userId: string, organizationId?: string | null) =>
    readSbStommeOwnerAccess(prisma, userId, organizationId),
);
