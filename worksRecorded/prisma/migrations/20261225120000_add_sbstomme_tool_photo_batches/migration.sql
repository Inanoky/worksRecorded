BEGIN;

CREATE TABLE "SbStommeToolPhotoBatch" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "workerId" TEXT NOT NULL,
    "captureId" TEXT NOT NULL,
    "fingerprint" TEXT NOT NULL,
    "photoCount" INTEGER NOT NULL,
    "media" JSONB,
    "results" JSONB,
    "mediaExpiresAt" TIMESTAMP(3) NOT NULL,
    "dispatchAfter" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "SbStommeToolPhotoBatch_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "SbStommeToolPhotoBatch_organizationId_fkey"
        FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "sb_tool_photo_intake_key" ON "SbStommeToolPhotoBatch"
    ("organizationId", "workerId", "captureId", "fingerprint");
CREATE INDEX "sb_tool_photo_worker_idx" ON "SbStommeToolPhotoBatch"
    ("organizationId", "workerId", "createdAt");
CREATE INDEX "sb_tool_photo_media_expiry_idx" ON "SbStommeToolPhotoBatch"
    ("organizationId", "mediaExpiresAt");

COMMIT;
