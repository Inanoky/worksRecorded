CREATE TABLE "SbStommeWeeklyClientReport" (
  "id" UUID NOT NULL,
  "siteId" TEXT NOT NULL,
  "organizationId" TEXT NOT NULL,
  "weekStart" DATE NOT NULL,
  "english" JSONB NOT NULL,
  "swedish" JSONB,
  "photoKeys" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  "revision" INTEGER NOT NULL DEFAULT 1,
  "updatedByUserId" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "SbStommeWeeklyClientReport_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "SbStommeWeeklyClientReport_siteId_fkey" FOREIGN KEY ("siteId") REFERENCES "Site" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "sb_client_weekly_photo_limit" CHECK (cardinality("photoKeys") <= 2)
);

CREATE UNIQUE INDEX "SbStommeWeeklyClientReport_siteId_weekStart_key" ON "SbStommeWeeklyClientReport" ("siteId", "weekStart");
CREATE INDEX "sb_client_weekly_scope_idx" ON "SbStommeWeeklyClientReport" ("organizationId", "siteId", "weekStart");
