"use server";

import {
  hasSbStommeAssignment,
  pilotSiteIds,
  scopedAssignment,
} from "@/flows/sbstomme-construction/scope";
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

async function resolveFlow(
  args: FlowContext,
  projectUi: boolean,
): Promise<{ flowModuleKey: FlowModuleKey; sbStommePilot: boolean }> {
  if (args.organizationId === TGEM_ORGANIZATION_ID) {
    return {
      flowModuleKey: FLOW_MODULE_KEYS.TGEM_INVOICE_APPROVAL,
      sbStommePilot: false,
    };
  }

  const resolutionData = await loadProductionFlowResolutionData(
    args.organizationId,
  );
  const { assignment: organizationAssignment } = resolutionData;
  const assignment =
    projectUi &&
    hasSbStommeAssignment(organizationAssignment, args.organizationId)
      ? organizationAssignment
      : scopedAssignment(organizationAssignment, args);
  if (assignment?.enabled) {
    return {
      flowModuleKey:
        assignment.flowModuleKey === FLOW_MODULE_KEYS.DEMO
          ? FLOW_MODULE_KEYS.DEFAULT_CONSTRUCTION
          : assignment.flowModuleKey,
      sbStommePilot: Boolean(
        args.siteId && pilotSiteIds(assignment).includes(args.siteId),
      ),
    };
  }

  const productionConfig = await resolveProductionFlowConfigForRuntime(
    args,
    resolutionData,
  );
  return {
    flowModuleKey:
      productionConfig?.flowModuleKey &&
      productionConfig.flowModuleKey !== FLOW_MODULE_KEYS.SBSTOMME_CONSTRUCTION
        ? productionConfig.flowModuleKey
        : FLOW_MODULE_KEYS.DEFAULT_CONSTRUCTION,
    sbStommePilot: false,
  };
}

export async function resolveFlowModuleKeyForRuntime(args: FlowContext) {
  return (await resolveFlow(args, false)).flowModuleKey;
}

export async function resolveProjectUiFlow(
  args: FlowContext & { siteId: string },
) {
  return resolveFlow(args, true);
}
