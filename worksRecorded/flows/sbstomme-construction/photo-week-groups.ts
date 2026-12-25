import "server-only";

import type { Prisma } from "@prisma/client";
import { fromZonedTime } from "date-fns-tz";
import { PHOTO_MEDIA_PURPOSE_SITE_DIARY } from "@/lib/photos/media-purpose";

const galleryTimeZone = "Europe/Stockholm";

export type PhotoWeekGroup = {
  start: string;
  year: number;
  week: number;
  count: number;
};

export function isSbStommePhotoWeekStart(
  value: string | null,
): value is string {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00.000Z`);
  return (
    Number.isFinite(date.getTime()) &&
    date.getUTCDay() === 1 &&
    date.toISOString().slice(0, 10) === value
  );
}

export function readSbStommePhotoWeekGroups(
  tx: Prisma.TransactionClient,
  siteId: string,
  organizationId: string | null,
) {
  return tx.$queryRaw<PhotoWeekGroup[]>`
    SELECT to_char("weekStart", 'YYYY-MM-DD') AS "start",
           EXTRACT(ISOYEAR FROM "weekStart")::integer AS "year",
           EXTRACT(WEEK FROM "weekStart")::integer AS "week",
           COUNT(*)::integer AS "count"
    FROM (
      SELECT date_trunc('week', ("createdAt" AT TIME ZONE 'UTC') AT TIME ZONE ${galleryTimeZone}) AS "weekStart"
      FROM "public"."photos"
      WHERE "siteId" = ${siteId}
        AND ("organizationId" = ${organizationId} OR "organizationId" IS NULL)
        AND "fileUrl" IS NOT NULL AND "fileUrl" <> ''
        AND ("mediaPurpose" IS NULL OR "mediaPurpose" = ${PHOTO_MEDIA_PURPOSE_SITE_DIARY})
    ) AS gallery
    GROUP BY "weekStart"
    ORDER BY "weekStart" DESC
  `;
}

export function sbStommePhotoWeekRange(start: string) {
  const end = new Date(`${start}T00:00:00.000Z`);
  end.setUTCDate(end.getUTCDate() + 7);
  return {
    gte: fromZonedTime(`${start}T00:00:00`, galleryTimeZone),
    lt: fromZonedTime(
      `${end.toISOString().slice(0, 10)}T00:00:00`,
      galleryTimeZone,
    ),
  };
}
