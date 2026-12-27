BEGIN;

CREATE TABLE "SbStommeToolPhoto" (
    "toolId" TEXT NOT NULL,
    "thumbnail" BYTEA NOT NULL,
    "preview" BYTEA NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "SbStommeToolPhoto_pkey" PRIMARY KEY ("toolId"),
    CONSTRAINT "SbStommeToolPhoto_toolId_fkey"
        FOREIGN KEY ("toolId") REFERENCES "SbStommeTool"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE TABLE "SbStommeToolChange" (
    "id" TEXT NOT NULL,
    "toolId" TEXT NOT NULL,
    "actorId" TEXT NOT NULL,
    "actorName" TEXT NOT NULL,
    "field" TEXT NOT NULL,
    "fromValue" TEXT,
    "toValue" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "SbStommeToolChange_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "SbStommeToolChange_toolId_fkey"
        FOREIGN KEY ("toolId") REFERENCES "SbStommeTool"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX "SbStommeToolChange_toolId_createdAt_idx" ON "SbStommeToolChange"("toolId", "createdAt");

COMMIT;
