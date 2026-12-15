import { DEIVIDS_ORGANIZATION_ID } from "@/lib/client-flows/constants";
import type { FlowAssignmentRow } from "@/lib/flows/assignments-server";
import { FLOW_MODULE_KEYS } from "@/lib/flows/types";

export function isSbStommePilotOrganization(organizationId?: string | null) {
  return organizationId === DEIVIDS_ORGANIZATION_ID;
}

export function pilotScope(
  siteIds: readonly string[],
  previousDefault: boolean,
) {
  return `${previousDefault ? "default" : "auto"}:${siteIds.join(",")}`;
}

export function pilotSiteIds(
  assignment: {
    flowModuleKey: string;
    defaultConstructionProfile?: string | null;
  } | null,
) {
  if (assignment?.flowModuleKey !== FLOW_MODULE_KEYS.SBSTOMME_CONSTRUCTION)
    return [];
  const projectIds = /^(auto|default):([^:]*)$/.exec(
    assignment.defaultConstructionProfile ?? "",
  )?.[2];
  return projectIds ? [...new Set(projectIds.split(",").filter(Boolean))] : [];
}

export function hasSbStommeAssignment(
  assignment: {
    organizationId: string;
    flowModuleKey: string;
    enabled: boolean;
  } | null,
  organizationId?: string | null,
) {
  return (
    assignment?.enabled === true &&
    assignment.flowModuleKey === FLOW_MODULE_KEYS.SBSTOMME_CONSTRUCTION &&
    assignment.organizationId === organizationId &&
    isSbStommePilotOrganization(organizationId)
  );
}

export function scopedAssignment(
  assignment: FlowAssignmentRow | null,
  context: { organizationId?: string | null; siteId?: string | null },
) {
  if (assignment?.flowModuleKey !== FLOW_MODULE_KEYS.SBSTOMME_CONSTRUCTION)
    return assignment;
  if (!hasSbStommeAssignment(assignment, context.organizationId)) return null;
  if (context.siteId && pilotSiteIds(assignment).includes(context.siteId))
    return assignment;
  return assignment.defaultConstructionProfile?.startsWith("default:")
    ? { ...assignment, flowModuleKey: FLOW_MODULE_KEYS.DEFAULT_CONSTRUCTION }
    : null;
}
