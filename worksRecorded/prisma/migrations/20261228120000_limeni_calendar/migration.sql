BEGIN;

CREATE TABLE "LimeniCalendarConnection" (
    "userId" TEXT PRIMARY KEY REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    "organizationId" TEXT NOT NULL REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    "refreshToken" TEXT,
    "calendarId" TEXT,
    "syncedAt" TIMESTAMP(3),
    "eventCount" INTEGER NOT NULL DEFAULT 0,
    "lastError" TEXT,
    "leaseId" TEXT,
    "leaseUntil" TIMESTAMP(3),
    "updatedAt" TIMESTAMP(3) NOT NULL
);
CREATE INDEX "LimeniCalendarConnection_organizationId_syncedAt_idx"
    ON "LimeniCalendarConnection" ("organizationId", "syncedAt");

ALTER TABLE "LimeniCalendarConnection" ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE "LimeniCalendarConnection" FROM PUBLIC, anon, authenticated, service_role;

COMMIT;
