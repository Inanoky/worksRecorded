ALTER TABLE "Site"
ADD COLUMN "sbStommeDeviationAddress" TEXT,
ADD COLUMN "sbStommeDeviationCurrency" TEXT;

CREATE TABLE "SbStommeDeviation" (
  "id" UUID NOT NULL,
  "number" SERIAL NOT NULL,
  "siteId" TEXT NOT NULL,
  "organizationId" TEXT NOT NULL,
  "workerId" TEXT NOT NULL,
  "projectName" TEXT NOT NULL,
  "projectAddress" TEXT,
  "reportedBy" TEXT NOT NULL,
  "description" TEXT NOT NULL,
  "proposedFix" TEXT NOT NULL,
  "estimatedCost" DECIMAL(12,2),
  "currency" TEXT NOT NULL,
  "photos" TEXT[] DEFAULT ARRAY[]::TEXT[],
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "resolvedAt" TIMESTAMP(3),
  "resolvedBy" TEXT,
  CONSTRAINT "SbStommeDeviation_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "SbStommeDeviation_siteId_fkey" FOREIGN KEY ("siteId") REFERENCES "Site" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "SbStommeDeviation_number_key" ON "SbStommeDeviation" ("number");
CREATE INDEX "SbStommeDeviation_organizationId_siteId_createdAt_number_idx" ON "SbStommeDeviation" ("organizationId", "siteId", "createdAt", "number");
