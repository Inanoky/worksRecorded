ALTER TABLE "SbStommeTool"
  ADD COLUMN "responsiblePersonKey" TEXT,
  ADD COLUMN "writtenOffAt" TIMESTAMP(3),
  ADD COLUMN "writtenOffByUserId" TEXT,
  ADD COLUMN "writtenOffByName" TEXT,
  ADD COLUMN "writeOffReason" TEXT;

CREATE TABLE "SbStommeToolAssignment" (
  "id" TEXT NOT NULL,
  "toolId" TEXT NOT NULL,
  "actorId" TEXT NOT NULL,
  "actorName" TEXT NOT NULL,
  "fromPersonKey" TEXT,
  "fromPersonName" TEXT,
  "toPersonKey" TEXT,
  "toPersonName" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "SbStommeToolAssignment_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "SbStommeToolAssignment_toolId_fkey" FOREIGN KEY ("toolId") REFERENCES "SbStommeTool"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX "SbStommeTool_organizationId_responsiblePersonKey_idx" ON "SbStommeTool"("organizationId", "responsiblePersonKey");
CREATE INDEX "SbStommeTool_organizationId_writtenOffAt_idx" ON "SbStommeTool"("organizationId", "writtenOffAt");
CREATE INDEX "SbStommeToolAssignment_toolId_createdAt_idx" ON "SbStommeToolAssignment"("toolId", "createdAt");
