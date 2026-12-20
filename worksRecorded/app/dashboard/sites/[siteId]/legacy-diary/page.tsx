import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getWorkspaceRouteContext } from "@/components/projects/workspace-access";
import SiteDiaryList from "@/components/sitediary/SiteDiaryList";
import { getLocalSbStommePreviewHost } from "@/flows/sbstomme-construction/local-preview";
import { SbStommeTeamLink } from "@/flows/sbstomme-construction/SbStommeTeamLink";
import { resolveFlowModuleKeyForRuntime } from "@/lib/flows/resolve-flow-module-server";
import { FLOW_MODULE_KEYS } from "@/lib/flows/types";

export default async function LegacyDiaryPage({
  params,
}: {
  params: Promise<{ siteId: string }>;
}) {
  const { siteId } = await params;
  const { descriptor, organizationLanguage } =
    await getWorkspaceRouteContext(siteId);
  const sbStommeReview =
    descriptor.flowModuleKey === FLOW_MODULE_KEYS.SBSTOMME_CONSTRUCTION;
  if (!sbStommeReview && !(await getLocalSbStommePreviewHost(descriptor)))
    notFound();
  const batchEditing =
    !sbStommeReview &&
    (await resolveFlowModuleKeyForRuntime({
      organizationId: descriptor.organizationId,
      siteId,
    })) === FLOW_MODULE_KEYS.DEFAULT_CONSTRUCTION;

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3 px-2 pt-4 sm:px-4">
        <Link
          href={`/dashboard/sites/${siteId}/dashboard`}
          className="inline-flex items-center gap-2 text-sm font-medium underline-offset-4 hover:underline"
        >
          <ArrowLeft className="size-4" aria-hidden="true" />
          Atpakaļ uz darbu žurnālu
        </Link>
        {sbStommeReview && descriptor.sbStommeRole ? (
          <SbStommeTeamLink
            siteId={siteId}
            organizationLanguage={organizationLanguage}
          />
        ) : null}
      </div>
      <SiteDiaryList
        siteId={siteId}
        bisEnabled={false}
        showRecordIds
        sbStommeReview={sbStommeReview}
        sbStommeRole={sbStommeReview ? descriptor.sbStommeRole : undefined}
        organizationLanguage={organizationLanguage}
        batchEditing={batchEditing}
      />
    </>
  );
}
