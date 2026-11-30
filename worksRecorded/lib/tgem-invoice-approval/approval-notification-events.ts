import { randomUUID } from "node:crypto";
import type { Prisma } from "@prisma/client";
import { TGEM_APPROVAL_EMAIL_POLICY } from "@/lib/tgem-invoice-approval/notification-policy";
import {
	tgemNotificationRecipientSettingsSchema,
	tgemNotificationSettingsSchema,
} from "@/lib/tgem-invoice-approval/notification-settings";

export async function lockTgemNotificationSettings(
	tx: Prisma.TransactionClient,
	organizationId: string,
) {
	await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('tgem-approval-notification-settings'), hashtext(${organizationId}))`;
}

export async function queueTgemApprovalNotification(
	tx: Prisma.TransactionClient,
	input: {
		organizationId: string;
		invoiceCaseId: string;
		approvalStepId: string;
		recipientUserId: string;
	},
) {
	await lockTgemNotificationSettings(tx, input.organizationId);
	const stored = await tx.tgemApprovalNotificationSettings.findUnique({
		where: { organizationId: input.organizationId },
	});
	const settings = tgemNotificationSettingsSchema.safeParse(stored);
	if (!settings.success || !settings.data.enabled) return null;
	const recipient = tgemNotificationRecipientSettingsSchema.safeParse(
		await tx.tgemApprovalNotificationRecipientSettings.findUnique({
			where: {
				organizationId_userId: {
					organizationId: input.organizationId,
					userId: input.recipientUserId,
				},
			},
		}),
	);
	if (!recipient.success || !recipient.data.enabled) return null;
	const now = new Date();
	const notification = await tx.tgemApprovalNotification.upsert({
		where: {
			approvalStepId_channel: {
				approvalStepId: input.approvalStepId,
				channel: "email",
			},
		},
		create: {
			id: randomUUID(),
			...input,
			channel: "email",
			nextAttemptAt: now,
			expiresAt: new Date(now.getTime() + TGEM_APPROVAL_EMAIL_POLICY.expiryMs),
		},
		update: {},
		select: { id: true },
	});
	return notification.id;
}
