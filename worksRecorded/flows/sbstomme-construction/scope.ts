import { FLOW_MODULE_KEYS } from "@/lib/flows/types";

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
    assignment.organizationId === organizationId
  );
}
