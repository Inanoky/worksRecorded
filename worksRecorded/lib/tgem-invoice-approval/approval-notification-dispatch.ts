import { getHookByToken, getRun, start } from "workflow/api";
import { HookNotFoundError } from "workflow/internal/errors";
import { queueTgemApprovalNotification } from "@/lib/tgem-invoice-approval/approval-notification-events";
import { tgemNotificationSettingsSchema } from "@/lib/tgem-invoice-approval/notification-settings";
import { prisma } from "@/lib/utils/db";
import { sendTgemApprovalNotificationWorkflow } from "@/workflows/tgem-approval-notification";

export async function dispatchTgemApprovalNotification(notificationId: string) {
	const job = await prisma.tgemApprovalNotification.findUnique({
		where: { id: notificationId },
		select: {
			id: true,
			status: true,
			organizationId: true,
			invoiceCaseId: true,
		},
	});
	if (!job || !["pending", "sending"].includes(job.status))
		return { status: "unchanged" } as const;
	for (let attempt = 0; attempt < 3; attempt += 1) {
		try {
			let hook: Awaited<ReturnType<typeof getHookByToken>> | null = null;
			try {
				hook = await getHookByToken(`tgem-approval-email:${notificationId}`);
			} catch (error) {
				if (!HookNotFoundError.is(error)) throw error;
			}
			if (hook) {
				const run = getRun(hook.runId);
				const status = await run.status;
				if (status === "running" || status === "pending") {
					await run.wakeUp();
					return { status: "started", runId: hook.runId } as const;
				}
			}
			const run = await start(sendTgemApprovalNotificationWorkflow, [
				notificationId,
			]);
			return { status: "started", runId: run.runId } as const;
		} catch {}
	}
	const failed = await prisma.tgemApprovalNotification.updateMany({
		where: { id: notificationId, status: "pending" },
		data: { failureCode: "workflow_start_failed" },
	});
	if (failed.count)
		await prisma.tgemInvoiceAuditEvent.create({
			data: {
				organizationId: job.organizationId,
				invoiceCaseId: job.invoiceCaseId,
				actorType: "system",
				eventType: "invoice_approval_notification_dispatch_failed",
				payload: { notificationId, code: "workflow_start_failed" },
			},
		});
	return { status: "failed" } as const;
}

export async function resumeTgemOrganizationApprovalNotifications(
	organizationId: string,
) {
	const stored = await prisma.tgemApprovalNotificationSettings.findUnique({
		where: { organizationId },
	});
	const settings = tgemNotificationSettingsSchema.safeParse(stored);
	if (!settings.success || !settings.data.enabled)
		return { started: 0, failed: 0 };
	const steps = await prisma.tgemInvoiceApprovalStep.findMany({
		where: {
			status: "current",
			approverUserId: { not: null },
			approver: {
				organizationId,
				status: "active",
				tgemNotificationRecipientSettings: {
					some: { organizationId, enabled: true },
				},
			},
			invoiceCase: { organizationId, archivedAt: null, status: "in_approval" },
			notifications: { none: { channel: "email" } },
		},
		select: { id: true, invoiceCaseId: true, approverUserId: true },
		take: 100,
		orderBy: { createdAt: "asc" },
	});
	for (const step of steps)
		await prisma.$transaction((tx) =>
			queueTgemApprovalNotification(tx, {
				organizationId,
				invoiceCaseId: step.invoiceCaseId,
				approvalStepId: step.id,
				recipientUserId: step.approverUserId as string,
			}),
		);
	const pending = await prisma.tgemApprovalNotification.findMany({
		where: {
			organizationId,
			status: { in: ["pending", "sending"] },
			recipient: {
				organizationId,
				status: "active",
				tgemNotificationRecipientSettings: {
					some: { organizationId, enabled: true },
				},
			},
		},
		select: { id: true },
		orderBy: [{ nextAttemptAt: "asc" }, { createdAt: "asc" }],
		take: 100,
	});
	const report = { started: 0, failed: 0 };
	for (let offset = 0; offset < pending.length; offset += 10) {
		const results = await Promise.allSettled(
			pending
				.slice(offset, offset + 10)
				.map((job) => dispatchTgemApprovalNotification(job.id)),
		);
		for (const result of results) {
			if (result.status === "rejected" || result.value.status === "failed")
				report.failed += 1;
			else if (result.value.status === "started") report.started += 1;
		}
	}
	return report;
}
