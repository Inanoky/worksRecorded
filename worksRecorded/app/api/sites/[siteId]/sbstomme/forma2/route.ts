import { sbScope } from "@/components/projects/workspace-store";
import { sectionResponse } from "@/flows/sbstomme-construction/workspace-response";
import { getWorkspaceRouteContext } from "@/components/projects/workspace-access";
import { canEditSbStommeForma2Estimate } from "@/flows/default-construction/backend/forma2-access";
import { readAuthorizedForma2Results } from "@/flows/default-construction/backend/forma2-data-read";
import { FLOW_MODULE_KEYS } from "@/lib/flows/types";
import { createPerfTrace } from "@/lib/observability/perf";

export const runtime = "nodejs";
const headers = { "Cache-Control": "private, no-store" };

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ siteId: string }> },
) {
  const { siteId } = await params;
  const trace = createPerfTrace({
    route: "/api/sites/[siteId]/sbstomme/forma2",
    category: "api",
    siteId,
  });
  const context = await trace.measure("access", () =>
    getWorkspaceRouteContext(siteId).catch(() => null),
  );
  const descriptor = context?.descriptor;
  if (
    !context ||
    !descriptor?.organizationId ||
    (_request?.headers?.get?.("X-SB-Scope") && _request.headers.get("X-SB-Scope") !== encodeURIComponent(sbScope(descriptor))) ||
    descriptor.flowModuleKey !== FLOW_MODULE_KEYS.SBSTOMME_CONSTRUCTION
  ) {
    trace.end({ status: 403 });
    return Response.json(
      { error: "Nav piekļuves Forma 2." },
      { status: 403, headers },
    );
  }
  const { organizationId, sbStommeRole, userId } = descriptor;
  try {
    const [data, canEditEstimate] = await Promise.all([
      readAuthorizedForma2Results(
        siteId,
        {
          siteName: descriptor.name,
          siteDiaryRecordsMap: context.siteDiaryRecordsMap,
          bisCaseId: context.bisCaseId,
          sbStommeOrganizationId: organizationId,
        },
        trace,
      ),
      trace.measure("estimateAccess", () =>
        canEditSbStommeForma2Estimate(userId, organizationId, sbStommeRole),
      ),
    ]);
    const canManageSupplementaryRecords =
      sbStommeRole === "project_manager" || sbStommeRole === "foreman";
    const payload = {
        data,
        organizationLanguage: context.organizationLanguage,
        readOnly: !canEditEstimate,
        canDeleteImport: canEditEstimate,
        canManageAdditionalWorks: canManageSupplementaryRecords,
        canManageNonconformities: canManageSupplementaryRecords,
      };
    const response = _request?.headers?.get?.("X-SB-Scope") ? sectionResponse(_request,payload) : Response.json(payload,{headers});
    trace.end({ status: 200, extra: { empty: data.document === null } });
    return response;
  } catch (error) {
    trace.fail(error, { status: 503 });
    return Response.json(
      { error: "Neizdevās ielādēt Forma 2." },
      { status: 503, headers },
    );
  }
}
