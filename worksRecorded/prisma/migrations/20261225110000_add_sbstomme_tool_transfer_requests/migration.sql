BEGIN;

CREATE TYPE "SbStommeToolTransferStatus" AS ENUM ('draft', 'pending', 'approved', 'declined');

CREATE TABLE "SbStommeToolTransferRequest" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "siteId" TEXT NOT NULL,
    "workerId" TEXT NOT NULL,
    "workerName" TEXT NOT NULL,
    "sessionNonce" TEXT NOT NULL,
    "status" "SbStommeToolTransferStatus" NOT NULL DEFAULT 'draft',
    "items" JSONB NOT NULL,
    "destinationKind" "SbStommeToolLocation" NOT NULL,
    "destinationName" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "submittedAt" TIMESTAMP(3),
    "decidedAt" TIMESTAMP(3),
    "decidedByUserId" TEXT,
    "decidedByName" TEXT,

    CONSTRAINT "SbStommeToolTransferRequest_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "SbStommeToolTransferRequest_organizationId_fkey"
        FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX "sb_tool_transfer_queue_idx" ON "SbStommeToolTransferRequest"("organizationId", "siteId", "status", "submittedAt");
CREATE INDEX "sb_tool_transfer_worker_idx" ON "SbStommeToolTransferRequest"("organizationId", "siteId", "workerId", "submittedAt");

ALTER TABLE "SbStommeToolMovement" ADD COLUMN "transferRequestId" TEXT;
ALTER TABLE "SbStommeToolMovement" ADD CONSTRAINT "SbStommeToolMovement_transferRequestId_fkey"
    FOREIGN KEY ("transferRequestId") REFERENCES "SbStommeToolTransferRequest"("id") ON DELETE SET NULL ON UPDATE CASCADE;
CREATE INDEX "SbStommeToolMovement_transferRequestId_idx" ON "SbStommeToolMovement"("transferRequestId");

COMMIT;
