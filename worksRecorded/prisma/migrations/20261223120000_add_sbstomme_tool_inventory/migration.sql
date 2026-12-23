CREATE TYPE "SbStommeToolLocation" AS ENUM ('unknown', 'project', 'warehouse', 'repair', 'unmapped');

CREATE TABLE "SbStommeTool" (
  "id" TEXT NOT NULL,
  "organizationId" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "model" TEXT,
  "manufacturer" TEXT,
  "serialNumber" TEXT,
  "owner" TEXT,
  "purchaseDate" TEXT,
  "warrantyUntil" TEXT,
  "responsiblePerson" TEXT,
  "locationKind" "SbStommeToolLocation" NOT NULL DEFAULT 'unknown',
  "locationSiteId" TEXT,
  "locationName" TEXT,
  "sourceKey" TEXT,
  "sourceSheet" TEXT,
  "sourceRow" INTEGER,
  "revision" INTEGER NOT NULL DEFAULT 1,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "SbStommeTool_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "SbStommeTool_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "SbStommeTool_locationSiteId_fkey" FOREIGN KEY ("locationSiteId") REFERENCES "Site"("id") ON DELETE SET NULL ON UPDATE CASCADE
);

CREATE TABLE "SbStommeToolMovement" (
  "id" TEXT NOT NULL,
  "toolId" TEXT NOT NULL,
  "actorId" TEXT NOT NULL,
  "actorName" TEXT NOT NULL,
  "fromLocation" TEXT,
  "toLocation" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "SbStommeToolMovement_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "SbStommeToolMovement_toolId_fkey" FOREIGN KEY ("toolId") REFERENCES "SbStommeTool"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "SbStommeTool_organizationId_sourceKey_key" ON "SbStommeTool"("organizationId", "sourceKey");
CREATE INDEX "SbStommeTool_organizationId_locationKind_locationSiteId_idx" ON "SbStommeTool"("organizationId", "locationKind", "locationSiteId");
CREATE INDEX "SbStommeTool_organizationId_serialNumber_idx" ON "SbStommeTool"("organizationId", "serialNumber");
CREATE INDEX "SbStommeToolMovement_toolId_createdAt_idx" ON "SbStommeToolMovement"("toolId", "createdAt");
