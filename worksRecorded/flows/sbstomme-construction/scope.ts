import { DEIVIDS_ORGANIZATION_ID } from "@/lib/client-flows/constants";
import type { FlowAssignmentRow } from "@/lib/flows/assignments-server";
import { FLOW_MODULE_KEYS } from "@/lib/flows/types";

export function isSbStommePilotOrganization(organizationId?: string | null) {
  return organizationId === DEIVIDS_ORGANIZATION_ID;
}

export function pilotScope(siteId: string, previousDefault: boolean) {
  return `${previousDefault ? "default" : "auto"}:${siteId}`;
}

export function pilotSiteId(assignment: FlowAssignmentRow) {
  if (assignment.flowModuleKey !== FLOW_MODULE_KEYS.SBSTOMME_CONSTRUCTION)
    return null;
  return (
    /^(auto|default):([^:]+)$/.exec(
      assignment.defaultConstructionProfile ?? "",
    )?.[2] ?? null
  );
}

export function scopedAssignment(
  assignment: FlowAssignmentRow | null,
  context: { organizationId?: string | null; siteId?: string | null },
) {
  if (assignment?.flowModuleKey !== FLOW_MODULE_KEYS.SBSTOMME_CONSTRUCTION)
    return assignment;
  if (
    !assignment.enabled ||
    !isSbStommePilotOrganization(context.organizationId) ||
    assignment.organizationId !== context.organizationId
  )
    return null;
  if (context.siteId && context.siteId === pilotSiteId(assignment))
    return assignment;
  return assignment.defaultConstructionProfile?.startsWith("default:")
    ? { ...assignment, flowModuleKey: FLOW_MODULE_KEYS.DEFAULT_CONSTRUCTION }
    : null;
}
