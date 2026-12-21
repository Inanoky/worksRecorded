ALTER TABLE "SbStommeDeviation"
ADD COLUMN "forma2NonconformityId" UUID,
ADD COLUMN "forma2NonconformityDescription" TEXT,
ADD CONSTRAINT "SbStommeDeviation_forma2_nonconformity_pair"
CHECK (("forma2NonconformityId" IS NULL) = ("forma2NonconformityDescription" IS NULL));
