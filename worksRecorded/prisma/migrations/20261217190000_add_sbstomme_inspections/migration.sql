ALTER TABLE "SbStommeProjectMember" ADD COLUMN "canSubmitInspection" BOOLEAN NOT NULL DEFAULT false;

CREATE TABLE "SbStommeInspection" (
  "id" UUID NOT NULL,
  "number" SERIAL NOT NULL,
  "siteId" TEXT NOT NULL,
  "organizationId" TEXT NOT NULL,
  "submittedById" TEXT NOT NULL,
  "submittedByKind" TEXT NOT NULL,
  "submittedBy" TEXT NOT NULL,
  "supplier" TEXT NOT NULL,
  "inspectionDate" DATE NOT NULL,
  "problems" TEXT[] NOT NULL,
  "description" TEXT NOT NULL,
  "photos" TEXT[] DEFAULT ARRAY[]::TEXT[],
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  "approvedAt" TIMESTAMP(3),
  "approvedBy" TEXT,
  CONSTRAINT "SbStommeInspection_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "SbStommeInspection_siteId_fkey" FOREIGN KEY ("siteId") REFERENCES "Site" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "SbStommeInspection_defects_require_photo" CHECK (cardinality("problems") = 0 OR COALESCE(cardinality("photos"), 0) > 0)
);

CREATE UNIQUE INDEX "SbStommeInspection_number_key" ON "SbStommeInspection" ("number");
CREATE INDEX "sb_inspections_project_date_idx" ON "SbStommeInspection" ("organizationId", "siteId", "inspectionDate", "number");
