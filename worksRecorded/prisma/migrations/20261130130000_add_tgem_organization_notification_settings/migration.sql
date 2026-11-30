CREATE TABLE "TgemApprovalNotificationSettings" (
  "organizationId" TEXT NOT NULL,
  "enabled" BOOLEAN NOT NULL DEFAULT false,
  "weekdays" INTEGER[] NOT NULL DEFAULT ARRAY[1, 2, 3, 4, 5]::INTEGER[],
  "startTime" TEXT NOT NULL DEFAULT '09:00',
  "endTime" TEXT NOT NULL DEFAULT '18:00',
  "recipientHourlyLimit" INTEGER NOT NULL DEFAULT 3,
  "recipientDailyLimit" INTEGER NOT NULL DEFAULT 10,
  "organizationDailyLimit" INTEGER NOT NULL DEFAULT 100,
  "revision" INTEGER NOT NULL DEFAULT 1,
  "updatedByUserId" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "TgemApprovalNotificationSettings_pkey" PRIMARY KEY ("organizationId"),
  CONSTRAINT "TgemApprovalNotificationSettings_valid_window" CHECK ("startTime" ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' AND "endTime" ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' AND "startTime" < "endTime"),
  CONSTRAINT "TgemApprovalNotificationSettings_valid_days" CHECK (cardinality("weekdays") BETWEEN 1 AND 7 AND "weekdays" <@ ARRAY[1, 2, 3, 4, 5, 6, 7]::INTEGER[]),
  CONSTRAINT "TgemApprovalNotificationSettings_valid_limits" CHECK ("recipientHourlyLimit" BETWEEN 1 AND 20 AND "recipientDailyLimit" BETWEEN "recipientHourlyLimit" AND 100 AND "organizationDailyLimit" BETWEEN 1 AND 200)
);
ALTER TABLE "TgemApprovalNotificationSettings" ADD CONSTRAINT "TgemApprovalNotificationSettings_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "TgemApprovalNotificationSettings" ADD CONSTRAINT "TgemApprovalNotificationSettings_updatedByUserId_fkey" FOREIGN KEY ("updatedByUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "TgemApprovalNotificationSettings" ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE "TgemApprovalNotificationSettings" FROM PUBLIC, anon, authenticated, service_role;
