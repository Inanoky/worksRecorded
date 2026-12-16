CREATE TYPE "SbStommeProjectRole" AS ENUM ('worker', 'foreman', 'project_manager');

ALTER TABLE "FlowAssignment" ADD COLUMN "defaultConstructionProfile" TEXT;

ALTER TABLE "sitediaryrecords"
  ADD COLUMN "sbStommeApprovedAt" TIMESTAMP(3),
  ADD COLUMN "sbStommeApprovedByUserId" TEXT;

ALTER TABLE "timelog"
  ADD COLUMN "sbStommeApprovedAt" TIMESTAMP(3),
  ADD COLUMN "sbStommeApprovedByUserId" TEXT;

CREATE TABLE "SbStommeProjectMember" (
  "id" TEXT NOT NULL,
  "siteId" TEXT NOT NULL,
  "userId" TEXT,
  "workerId" TEXT,
  "role" "SbStommeProjectRole" NOT NULL,
  "approvedAt" TIMESTAMP(3),
  "approvedByUserId" TEXT,
  CONSTRAINT "SbStommeProjectMember_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "SbStommeProjectMember_principal_check" CHECK (
    ("role" = 'worker' AND "workerId" IS NOT NULL)
    OR ("role" <> 'worker' AND "workerId" IS NULL AND "userId" IS NOT NULL)
  ),
  CONSTRAINT "SbStommeProjectMember_siteId_fkey" FOREIGN KEY ("siteId") REFERENCES "Site"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "SbStommeProjectMember_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "SbStommeProjectMember_workerId_fkey" FOREIGN KEY ("workerId") REFERENCES "workers"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "SbStommeProjectMember_siteId_userId_key" ON "SbStommeProjectMember"("siteId", "userId");
CREATE UNIQUE INDEX "SbStommeProjectMember_siteId_workerId_key" ON "SbStommeProjectMember"("siteId", "workerId");
CREATE INDEX "SbStommeProjectMember_userId_idx" ON "SbStommeProjectMember"("userId");
CREATE INDEX "SbStommeProjectMember_workerId_idx" ON "SbStommeProjectMember"("workerId");

ALTER TABLE "SbStommeProjectMember" ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE "SbStommeProjectMember" FROM anon, authenticated;
