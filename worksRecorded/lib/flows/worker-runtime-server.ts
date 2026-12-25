"use server";

import { hasSbStommeAssignment } from "@/flows/sbstomme-construction/scope";
import { getFlowModuleByKey } from "@/lib/flows/registry";
import { resolveFlowModuleKeyForRuntime } from "@/lib/flows/resolve-flow-module-server";
import {
  FLOW_MODULE_KEYS,
  type FlowModuleDefinition,
  type FlowModuleKey,
} from "@/lib/flows/types";
import { resolveProductionFlowConfigForRuntime } from "@/lib/production-flow/config-server";
import { prisma } from "@/lib/utils/db";

export type WorkerFlowRuntime = {
  organizationId: string | null;
  flowModuleKey: FlowModuleKey;
  flowModule: FlowModuleDefinition | null;
  productionConfig: Awaited<
    ReturnType<typeof resolveProductionFlowConfigForRuntime>
  >;
};

async function legacySbStommeOrganization(siteId?: string | null) {
  if (!siteId) return null;
  const site = await prisma.site.findUnique({
    where: { id: siteId },
    select: { organizationId: true },
  });
  const organizationId = site?.organizationId;
  if (!organizationId) return null;
  const assignment = await prisma.flowAssignment.findUnique({ where: { organizationId } });
  return hasSbStommeAssignment(assignment, organizationId) ? organizationId : null;
}

export async function resolveWorkerFlowRuntime(worker: {
  organizationId?: string | null;
  siteId?: string | null;
}): Promise<WorkerFlowRuntime> {
  const legacyOrganizationId = worker.organizationId ? null : await legacySbStommeOrganization(worker.siteId);
  const organizationId = worker.organizationId ?? legacyOrganizationId;
  const flowModuleKey = legacyOrganizationId
    ? FLOW_MODULE_KEYS.SBSTOMME_CONSTRUCTION
    : await resolveFlowModuleKeyForRuntime({ organizationId, siteId: worker.siteId });
  const productionConfig =
    flowModuleKey === FLOW_MODULE_KEYS.SBSTOMME_CONSTRUCTION
      ? null
      : await resolveProductionFlowConfigForRuntime({
          organizationId: worker.organizationId,
          siteId: worker.siteId,
        });

  return {
    organizationId,
    flowModuleKey,
    flowModule: getFlowModuleByKey(flowModuleKey),
    productionConfig,
  };
}
