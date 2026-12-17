import "server-only";

import { notFound } from "next/navigation";
import { getWorkspaceAccess } from "@/components/projects/workspace-access";
import { FLOW_MODULE_KEYS } from "@/lib/flows/types";
import { prisma } from "@/lib/utils/db";

export async function requireSbStommeDeviationWorkspace(siteId: string) {
  if (typeof siteId !== "string" || !siteId) notFound();
  const workspace = await getWorkspaceAccess(siteId);
  const { organizationId } = workspace;
  if (
    workspace.flowModuleKey !== FLOW_MODULE_KEYS.SBSTOMME_CONSTRUCTION ||
    !organizationId
  )
    notFound();
  return { ...workspace, organizationId };
}

export async function readSbStommeDeviationSummary(where: {
  siteId: string;
  organizationId: string;
}) {
  const { _count, _max } = await prisma.sbStommeDeviation.aggregate({
    where,
    _count: { _all: true, resolvedAt: true },
    _max: { number: true },
  });
  return {
    count: _count._all,
    revision: `${_count._all}:${_count.resolvedAt}:${_max.number ?? 0}`,
  };
}
