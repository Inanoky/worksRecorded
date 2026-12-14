import "server-only";
import type { Prisma } from "@prisma/client";
import { FLOW_MODULE_KEYS } from "@/lib/flows/types";
import { canAccessFlowConfigAdmin } from "@/lib/production-flow/config";
import { isSbStommePilotOrganization, pilotScope, pilotSiteId } from "./scope";

export async function activatePilot(
  tx: Prisma.TransactionClient,
  organizationId: string,
  siteId: string,
  userId: string,
) {
  if (
    !siteId ||
    siteId.includes(":") ||
    !isSbStommePilotOrganization(organizationId) ||
    !canAccessFlowConfigAdmin(userId)
  ) {
    throw new Error("Izvēlieties savas organizācijas testa projektu.");
  }
  const site = await tx.site.findFirst({
    where: {
      id: siteId,
      organizationId,
      organization: { users: { some: { id: userId, status: "active" } } },
    },
    select: { name: true },
  });
  if (!site) throw new Error("Izvēlieties savas organizācijas testa projektu.");
  const current = await tx.flowAssignment.findUnique({
    where: { organizationId },
  });
  if (
    current?.enabled &&
    current.flowModuleKey !== FLOW_MODULE_KEYS.DEFAULT_CONSTRUCTION &&
    pilotSiteId(current) !== siteId
  ) {
    throw new Error("Organizācijai jau ir cita aktīva plūsma.");
  }
  const previousDefault =
    current?.enabled &&
    current.flowModuleKey === FLOW_MODULE_KEYS.DEFAULT_CONSTRUCTION;
  const data = {
    enabled: true,
    flowModuleKey: FLOW_MODULE_KEYS.SBSTOMME_CONSTRUCTION,
    defaultConstructionProfile:
      current?.enabled && pilotSiteId(current) === siteId
        ? current.defaultConstructionProfile
        : pilotScope(siteId, Boolean(previousDefault)),
  };
  await tx.flowAssignment.upsert({
    where: { organizationId },
    create: { organizationId, ...data },
    update: data,
  });
  const approval = {
    role: "project_manager" as const,
    approvedAt: new Date(),
    approvedByUserId: userId,
  };
  await tx.sbStommeProjectMember.upsert({
    where: { siteId_userId: { siteId, userId } },
    create: { siteId, userId, ...approval },
    update: { ...approval, workerId: null },
  });
  return site.name;
}
