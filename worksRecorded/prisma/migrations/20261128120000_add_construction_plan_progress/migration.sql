BEGIN;

CREATE TABLE "ConstructionPlanProgress" (
    "id" TEXT NOT NULL,
    "planId" TEXT NOT NULL,
    "date" DATE NOT NULL,
    "percent" INTEGER NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 1,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "updatedBy" TEXT NOT NULL,

    CONSTRAINT "ConstructionPlanProgress_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "ConstructionPlanProgress_percent_check" CHECK ("percent" BETWEEN 0 AND 100),
    CONSTRAINT "ConstructionPlanProgress_planId_fkey" FOREIGN KEY ("planId")
        REFERENCES "ConstructionPlan"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "ConstructionPlanProgress_planId_date_key"
    ON "ConstructionPlanProgress"("planId", "date");

ALTER TABLE "ConstructionPlanProgress" ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE "ConstructionPlanProgress" FROM anon, authenticated, service_role;

COMMIT;
