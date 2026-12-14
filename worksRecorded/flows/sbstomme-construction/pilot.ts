import "server-only";
import type { Prisma } from "@prisma/client";
import { FLOW_MODULE_KEYS } from "@/lib/flows/types";
import { canAccessFlowConfigAdmin } from "@/lib/production-flow/config";
import { isSbStommePilotOrganization, pilotScope } from "./scope";

export async function assignSbStommeFlow(
  tx: Prisma.TransactionClient,
  organizationId: string,
  siteId: string | null,
  userId: string,
) {
  if (
    siteId?.includes(":") ||
    !isSbStommePilotOrganization(organizationId) ||
    !canAccessFlowConfigAdmin(userId)
  ) {
    throw new Error("SB Stomme plūsmu var piešķirt tikai savā organizācijā.");
  }
  const site = siteId
    ? await tx.site.findFirst({
        where: {
          id: siteId,
          organizationId,
          organization: { users: { some: { id: userId, status: "active" } } },
        },
        select: { name: true },
      })
    : null;
  const canAssign = siteId
    ? Boolean(site)
    : Boolean(
        await tx.user.findFirst({
          where: { id: userId, organizationId, status: "active" },
          select: { id: true },
        }),
      );
  if (!canAssign) {
    throw new Error(
      "Pārbaudiet savu piekļuvi organizācijai un testa projektam.",
    );
  }
  const current = await tx.flowAssignment.findUnique({
    where: { organizationId },
  });
  if (
    current?.enabled &&
    current.flowModuleKey !== FLOW_MODULE_KEYS.DEFAULT_CONSTRUCTION &&
    current.flowModuleKey !== FLOW_MODULE_KEYS.SBSTOMME_CONSTRUCTION
  ) {
    throw new Error("Organizācijai jau ir cita aktīva plūsma.");
  }
  const previousDefault =
    current?.enabled &&
    (current.flowModuleKey === FLOW_MODULE_KEYS.DEFAULT_CONSTRUCTION ||
      current.defaultConstructionProfile?.startsWith("default:"));
  const data = {
    enabled: true,
    flowModuleKey: FLOW_MODULE_KEYS.SBSTOMME_CONSTRUCTION,
    defaultConstructionProfile: pilotScope(siteId, Boolean(previousDefault)),
  };
  await tx.flowAssignment.upsert({
    where: { organizationId },
    create: { organizationId, ...data },
    update: data,
  });
  if (!siteId || !site) return null;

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
