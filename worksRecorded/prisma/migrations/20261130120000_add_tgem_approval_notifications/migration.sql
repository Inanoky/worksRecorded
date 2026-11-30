CREATE TABLE "TgemApprovalNotification" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "invoiceCaseId" TEXT NOT NULL,
    "approvalStepId" TEXT NOT NULL,
    "recipientUserId" TEXT NOT NULL,
    "channel" TEXT NOT NULL DEFAULT 'email',
    "status" TEXT NOT NULL DEFAULT 'pending',
    "attemptCount" INTEGER NOT NULL DEFAULT 0,
    "nextAttemptAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "firstAttemptAt" TIMESTAMP(3),
    "leaseExpiresAt" TIMESTAMP(3),
    "leaseToken" TEXT,
    "payload" JSONB,
    "providerMessageId" TEXT,
    "sentAt" TIMESTAMP(3),
    "failureCode" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "TgemApprovalNotification_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "TgemApprovalNotification_status_nextAttemptAt_idx" ON "TgemApprovalNotification"("status", "nextAttemptAt");
CREATE INDEX "TgemApprovalNotification_organizationId_recipientUserId_sta_idx" ON "TgemApprovalNotification"("organizationId", "recipientUserId", "status");
CREATE UNIQUE INDEX "TgemApprovalNotification_approvalStepId_channel_key" ON "TgemApprovalNotification"("approvalStepId", "channel");
CREATE INDEX "TgemInvoiceAuditEvent_eventType_createdAt_idx" ON "TgemInvoiceAuditEvent"("eventType", "createdAt");

ALTER TABLE "TgemApprovalNotification" ADD CONSTRAINT "TgemApprovalNotification_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "TgemApprovalNotification" ADD CONSTRAINT "TgemApprovalNotification_invoiceCaseId_fkey" FOREIGN KEY ("invoiceCaseId") REFERENCES "TgemInvoiceCase"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "TgemApprovalNotification" ADD CONSTRAINT "TgemApprovalNotification_approvalStepId_fkey" FOREIGN KEY ("approvalStepId") REFERENCES "TgemInvoiceApprovalStep"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "TgemApprovalNotification" ADD CONSTRAINT "TgemApprovalNotification_recipientUserId_fkey" FOREIGN KEY ("recipientUserId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "TgemApprovalNotification" ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE "TgemApprovalNotification" FROM PUBLIC, anon, authenticated, service_role;
