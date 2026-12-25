import { getKindeServerSession } from "@kinde-oss/kinde-auth-nextjs/server";
import { NextResponse } from "next/server";

import {
  sbStommePhotoAuthorSelect,
  withSbStommePhotoAuthor,
} from "@/flows/sbstomme-construction/photo-author";
import {
  isSbStommePhotoWeekStart,
  readSbStommePhotoWeekGroups,
  sbStommePhotoWeekRange,
} from "@/flows/sbstomme-construction/photo-week-groups";
import { FLOW_MODULE_KEYS } from "@/lib/flows/types";
import { createPerfTrace } from "@/lib/observability/perf";
import { getSitePhotoContext } from "@/lib/photos/flow-photo-store";
import { siteDiaryPhotoPurposeWhere } from "@/lib/photos/media-purpose";
import { prisma } from "@/lib/utils/db";
import { orgCheck } from "@/server/actions/shared-actions";

export const dynamic = "force-dynamic";

const PHOTOS_PER_PAGE = 30;

export async function GET(
  request: Request,
  { params }: { params: Promise<{ siteId: string }> },
) {
  const { siteId } = await params;
  const trace = createPerfTrace({
    route: "/api/sites/[siteId]/photos",
    category: "api",
    requestId: request.headers.get("x-vercel-id") ?? undefined,
    siteId,
  });
  let userId: string | null = null;
  let page = 1;
  let returnedCount = 0;
  let totalCount = 0;

  try {
    const { getUser } = getKindeServerSession();
    const user = await trace.measure("auth", () => getUser());

    if (!user) {
      trace.end({
        status: 401,
        extra: {
          userId,
          page,
          pageSize: PHOTOS_PER_PAGE,
          returnedCount,
          totalCount,
        },
      });
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    userId = user.id;

    const site = await trace.measure("orgCheck", () =>
      orgCheck(user.id, siteId),
    );

    if (!site) {
      trace.end({
        status: 404,
        extra: {
          userId,
          page,
          pageSize: PHOTOS_PER_PAGE,
          returnedCount,
          totalCount,
        },
      });
      return NextResponse.json({ error: "Not found" }, { status: 404 });
    }

    const { searchParams } = new URL(request.url);
    const requestedPage = Number(searchParams.get("page") ?? "1");
    page =
      Number.isSafeInteger(requestedPage) && requestedPage > 0
        ? requestedPage
        : 1;
    const skip = (page - 1) * PHOTOS_PER_PAGE;
    const { photoStore, flowModuleKey } = await getSitePhotoContext({
      siteId,
      organizationId: site.organizationId,
    });
    const showAuthor = flowModuleKey === FLOW_MODULE_KEYS.SBSTOMME_CONSTRUCTION;
    const where = {
      siteId,
      AND: [
        { fileUrl: { not: null } },
        { fileUrl: { not: "" } },
        siteDiaryPhotoPurposeWhere(),
      ],
      ...(showAuthor
        ? {
            OR: [
              { organizationId: site.organizationId },
              { organizationId: null },
            ],
          }
        : {}),
    };
    const query = {
      where,
      orderBy: showAuthor
        ? [{ Date: "desc" as const }, { id: "desc" as const }]
        : { Date: "desc" as const },
      skip,
      take: PHOTOS_PER_PAGE,
    };
    const select = {
      id: true,
      fileUrl: true,
      Date: true,
      Comment: true,
      Location: true,
    } as const;

    if (showAuthor && searchParams.get("groupBy") === "week") {
      const requestedWeek = searchParams.get("week");
      const pageOnly =
        searchParams.get("includeWeeks") === "0" &&
        isSbStommePhotoWeekStart(requestedWeek);
      const result = await trace.measure("weeklyGallery", () =>
        prisma.$transaction(
          async (tx) => {
            const weeks = pageOnly
              ? undefined
              : await readSbStommePhotoWeekGroups(
                  tx,
                  siteId,
                  site.organizationId,
                );
            const count =
              weeks?.reduce((sum, week) => sum + week.count, 0) ?? 0;
            const active =
              weeks?.find((week) => week.start === requestedWeek) ?? weeks?.[0];
            const weekStart = pageOnly ? requestedWeek : active?.start;
            if (!weekStart)
              return {
                photos: [],
                totalCount: 0,
                weeks: weeks ?? [],
                activeWeek: null,
                page: 1,
              };
            const weekWhere = {
              ...where,
              createdAt: sbStommePhotoWeekRange(weekStart),
            };
            const weekCount = pageOnly
              ? await tx.photos.count({ where: weekWhere })
              : (active?.count ?? 0);
            if (!weekCount)
              return { photos: [], weekCount: 0, activeWeek: null, page: 1 };
            const groupPage = Math.min(
              page,
              Math.ceil(weekCount / PHOTOS_PER_PAGE),
            );
            const records = await tx.photos.findMany({
              where: weekWhere,
              orderBy: [{ createdAt: "desc" }, { id: "desc" }],
              skip: (groupPage - 1) * PHOTOS_PER_PAGE,
              take: PHOTOS_PER_PAGE,
              select: { ...select, ...sbStommePhotoAuthorSelect },
            });
            const photos = records.map((photo) =>
              withSbStommePhotoAuthor(photo, site),
            );
            const result = { photos, activeWeek: weekStart, page: groupPage };
            return pageOnly
              ? { ...result, weekCount }
              : { ...result, totalCount: count, weeks };
          },
          { isolationLevel: "RepeatableRead" },
        ),
      );
      page = result.page;
      returnedCount = result.photos.length;
      totalCount = result.totalCount ?? result.weekCount ?? 0;
      trace.end({
        status: 200,
        extra: {
          userId,
          page,
          pageSize: PHOTOS_PER_PAGE,
          returnedCount,
          totalCount,
          weeks: result.weeks?.length,
        },
      });
      return NextResponse.json(result);
    }

    const [photos, countedPhotos] = await Promise.all([
      trace.measure("photosQuery", async () => {
        if (!showAuthor) return photoStore.findMany({ ...query, select });
        const records = await photoStore.findMany({
          ...query,
          select: { ...select, ...sbStommePhotoAuthorSelect },
        });
        return records.map((photo) => withSbStommePhotoAuthor(photo, site));
      }),
      trace.measure("countQuery", () => photoStore.count({ where })),
    ]);
    returnedCount = photos.length;
    totalCount = countedPhotos;

    trace.end({
      status: 200,
      extra: {
        userId,
        page,
        pageSize: PHOTOS_PER_PAGE,
        returnedCount,
        totalCount,
      },
    });
    return NextResponse.json({ photos, totalCount });
  } catch (error) {
    trace.fail(error, {
      status: 500,
      extra: {
        userId,
        page,
        pageSize: PHOTOS_PER_PAGE,
        returnedCount,
        totalCount,
      },
    });
    console.error("[api/sites/photos] failed", error);
    return NextResponse.json(
      { error: "Could not retrieve photos" },
      { status: 500 },
    );
  }
}
