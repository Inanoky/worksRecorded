CREATE TABLE "TgemApprovalNotificationRecipientSettings" (
  "organizationId" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "enabled" BOOLEAN NOT NULL DEFAULT false,
  "email" TEXT NOT NULL DEFAULT '',
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "TgemApprovalNotificationRecipientSettings_pkey" PRIMARY KEY ("organizationId", "userId"),
  CONSTRAINT "TgemApprovalNotificationRecipientSettings_enabled_email" CHECK (NOT "enabled" OR length(trim("email")) > 0)
);
CREATE INDEX "TgemApprovalNotificationRecipientSettings_userId_idx" ON "TgemApprovalNotificationRecipientSettings"("userId");
ALTER TABLE "TgemApprovalNotificationRecipientSettings" ADD CONSTRAINT "TgemApprovalNotificationRecipientSettings_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "TgemApprovalNotificationRecipientSettings" ADD CONSTRAINT "TgemApprovalNotificationRecipientSettings_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "TgemApprovalNotificationRecipientSettings" ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE "TgemApprovalNotificationRecipientSettings" FROM PUBLIC, anon, authenticated, service_role;
