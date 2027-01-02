"use server";

import { hasSbStommeAssignment } from "@/flows/sbstomme-construction/scope";
import { TGEM_ORGANIZATION_ID } from "@/lib/client-flows/constants";
import { FLOW_MODULE_KEYS, type FlowModuleKey } from "@/lib/flows/types";
import {
  loadProductionFlowResolutionData,
  resolveProductionFlowConfigForRuntime,
} from "@/lib/production-flow/config-server";

type FlowContext = {
  organizationId?: string | null;
  siteId?: string | null;
};

export async function resolveFlowModuleKeyForRuntime(
  args: FlowContext,
): Promise<FlowModuleKey> {
  const resolutionData = await loadProductionFlowResolutionData(
    args.organizationId,
  );
  const { assignment } = resolutionData;
  if (hasSbStommeAssignment(assignment, args.organizationId))
    return FLOW_MODULE_KEYS.SBSTOMME_CONSTRUCTION;
  if (args.organizationId === TGEM_ORGANIZATION_ID)
    return FLOW_MODULE_KEYS.TGEM_INVOICE_APPROVAL;
  if (assignment?.enabled && assignment.flowModuleKey === FLOW_MODULE_KEYS.DEPROM_QA) {
    if (!args.siteId || !args.organizationId) return FLOW_MODULE_KEYS.DEFAULT_CONSTRUCTION;
    const { prisma } = await import("@/lib/utils/db");
    const qa = await prisma.sitediarysettings.findFirst({
      where: {
        siteId: args.siteId,
        organizationId: args.organizationId,
        targets: { path: ["kind"], equals: FLOW_MODULE_KEYS.DEPROM_QA },
      },
      select: { id: true },
    });
    return qa ? FLOW_MODULE_KEYS.DEPROM_QA : FLOW_MODULE_KEYS.DEFAULT_CONSTRUCTION;
  }
  if (
    assignment?.enabled &&
    assignment.flowModuleKey !== FLOW_MODULE_KEYS.SBSTOMME_CONSTRUCTION
  )
    return assignment.flowModuleKey === FLOW_MODULE_KEYS.DEMO
      ? FLOW_MODULE_KEYS.DEFAULT_CONSTRUCTION
      : assignment.flowModuleKey;

  const productionConfig = await resolveProductionFlowConfigForRuntime(
    args,
    resolutionData,
  );
  return productionConfig?.flowModuleKey &&
    productionConfig.flowModuleKey !== FLOW_MODULE_KEYS.SBSTOMME_CONSTRUCTION
    ? productionConfig.flowModuleKey
    : FLOW_MODULE_KEYS.DEFAULT_CONSTRUCTION;
}

export async function resolveProjectUiFlow(
  args: FlowContext & { siteId: string },
) {
  return { flowModuleKey: await resolveFlowModuleKeyForRuntime(args) };
}
