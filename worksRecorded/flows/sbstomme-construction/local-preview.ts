import "server-only";
import { cookies, headers } from "next/headers";
import { cache } from "react";
import { DEIVIDS_ORGANIZATION_ID } from "@/lib/client-flows/constants";
import { isLocalhostHost } from "@/lib/production-flow/config";
import { prisma } from "@/lib/utils/db";
import { requireUser } from "@/lib/utils/requireUser";
import { readSbStommeDiary } from "./diary-data";

export function isLocalSbStommePreviewOrganization(organizationId?: string | null) {
  return organizationId === DEIVIDS_ORGANIZATION_ID;
}

export const localSbStommePreviewCookie =
  "wr-local-sbstomme-organization-preview";

export function localSbStommePreviewCookieValue(userId: string) {
  return `${DEIVIDS_ORGANIZATION_ID}:${userId}`;
}

export function canOpenLocalDiaryPreview(host: string | null) {
  return process.env.NODE_ENV === "development" && isLocalhostHost(host);
}

function localPreviewSiteWhere(siteId: string, userId: string) {
  return {
    id: siteId,
    organizationId: DEIVIDS_ORGANIZATION_ID,
    organization: { users: { some: { id: userId, status: "active" } } },
  };
}

export async function canAccessLocalSbStommeProject(
  siteId: string,
  userId: string,
) {
  return Boolean(
    await prisma.site.findFirst({
      where: localPreviewSiteWhere(siteId, userId),
      select: { id: true },
    }),
  );
}

export const getLocalSbStommePreviewHost = cache(
  async ({
    siteId,
    userId,
    organizationId,
  }: {
    siteId: string;
    userId?: string;
    organizationId: string | null;
  }) => {
    if (
      process.env.NODE_ENV !== "development" ||
      !isLocalSbStommePreviewOrganization(organizationId)
    )
      return null;
    const host = (await headers()).get("host");
    if (!canOpenLocalDiaryPreview(host)) return null;
    const preview = (await cookies()).get(localSbStommePreviewCookie)?.value;
    if (!preview?.startsWith(`${organizationId}:`)) return null;
    const viewerId = userId ?? (await requireUser()).id;
    if (preview !== localSbStommePreviewCookieValue(viewerId)) return null;
    return (await canAccessLocalSbStommeProject(siteId, viewerId))
      ? host
      : null;
  },
);

export async function readLocalSbStommeDiary({
  host,
  siteId,
  userId,
}: {
  host: string | null;
  siteId: string;
  userId: string;
}) {
  if (!canOpenLocalDiaryPreview(host)) return null;

  return prisma.$transaction(
    async (tx) => {
      await tx.$executeRaw`SET TRANSACTION READ ONLY`;
      const site = await tx.site.findFirst({
        where: localPreviewSiteWhere(siteId, userId),
        select: { id: true, name: true, siteDiaryRecordsMap: true },
      });
      return site
        ? readSbStommeDiary(tx, {
            ...site,
            organizationId: DEIVIDS_ORGANIZATION_ID,
          })
        : null;
    },
    { isolationLevel: "RepeatableRead" },
  );
}
