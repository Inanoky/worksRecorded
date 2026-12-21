import { getWorkspaceRouteContext } from "@/components/projects/workspace-access";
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
    descriptor.flowModuleKey !== FLOW_MODULE_KEYS.SBSTOMME_CONSTRUCTION
  ) {
    trace.end({ status: 403 });
    return Response.json(
      { error: "Nav piekļuves Forma 2." },
      { status: 403, headers },
    );
  }
  const { organizationId, sbStommeRole } = descriptor;
  try {
    const data = await readAuthorizedForma2Results(
      siteId,
      {
        siteName: descriptor.name,
        siteDiaryRecordsMap: context.siteDiaryRecordsMap,
        bisCaseId: context.bisCaseId,
        sbStommeOrganizationId: organizationId,
      },
      trace,
    );
    const response = Response.json(
      {
        data,
        organizationLanguage: context.organizationLanguage,
        readOnly: sbStommeRole !== "project_manager",
        canDeleteImport: sbStommeRole === "project_manager",
        canManageNonconformities:
          sbStommeRole === "project_manager" || sbStommeRole === "foreman",
      },
      { headers },
    );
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
