import { getWorkspaceRouteContext } from "@/components/projects/workspace-access";
import { requireForma2FlowAccess } from "@/flows/default-construction/backend/forma2-access";
import { readAuthorizedForma2Results } from "@/flows/default-construction/backend/forma2-data-read";
import { readApprovedProjectActor } from "@/flows/sbstomme-construction/access";
import { FLOW_MODULE_KEYS } from "@/lib/flows/types";
import { createPerfTrace } from "@/lib/observability/perf";
import { prisma } from "@/lib/utils/db";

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
  const { userId, organizationId, sbStommeRole } = descriptor;
  try {
    const role =
      sbStommeRole ??
      (
        await trace.measure("forma2ProjectGrant", () =>
          readApprovedProjectActor(prisma, siteId, organizationId, {
            kind: "user",
            id: userId,
          }),
        )
      )?.actor.role;
    const access =
      role === "project_manager" || role === "foreman"
        ? { sbStomme: true }
        : await trace.measure("forma2Access", () =>
            requireForma2FlowAccess(
              userId,
              siteId,
              organizationId,
              "read",
            ).catch(() => null),
          );
    if (!access) {
      trace.end({ status: 403 });
      return Response.json(
        { error: "Nav piekļuves Forma 2." },
        { status: 403, headers },
      );
    }

    const data = await readAuthorizedForma2Results(
      siteId,
      {
        siteName: descriptor.name,
        siteDiaryRecordsMap: context.siteDiaryRecordsMap,
        bisCaseId: context.bisCaseId,
        sbStommeOrganizationId: access.sbStomme ? organizationId : null,
      },
      trace,
    );
    const response = Response.json(
      {
        data,
        organizationLanguage: context.organizationLanguage,
        readOnly: role === "foreman",
        canDeleteImport: role === "project_manager",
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
