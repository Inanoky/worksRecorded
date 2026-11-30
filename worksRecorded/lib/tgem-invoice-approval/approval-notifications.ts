import { randomUUID } from "node:crypto";
import { Prisma } from "@prisma/client";
import { TGEM_ORGANIZATION_ID } from "@/lib/client-flows/constants";
import {
	canTgem,
	loadTgemAccessScope,
} from "@/lib/tgem-invoice-approval/access";
import {
	buildTgemApprovalEmail,
	sendTgemApprovalEmail,
	tgemApprovalEmailPayloadSchema,
} from "@/lib/tgem-invoice-approval/approval-email";
import {
	isTgemApprovalEmailTime,
	nextTgemApprovalEmailTime,
	TGEM_APPROVAL_EMAIL_POLICY as policy,
	tgemApprovalEmailRetryTime,
} from "@/lib/tgem-invoice-approval/notification-policy";
import {
	tgemNotificationRecipientSettingsSchema,
	tgemNotificationSettingsSchema,
} from "@/lib/tgem-invoice-approval/notification-settings";
import { prisma } from "@/lib/utils/db";

const ATTEMPTED = "invoice_approval_notification_attempted";
const SENT = "invoice_approval_notification_sent";
const FAILED = "invoice_approval_notification_failed";
const SKIPPED = "invoice_approval_notification_skipped";

type EmailConfig = { from: string; appUrl: string };
type AuditTarget = {
	id: string;
	invoiceCaseId: string;
	organizationId: string;
	recipientUserId: string;
};

function auditData(job: AuditTarget, eventType: string, code?: string) {
	return {
		invoiceCaseId: job.invoiceCaseId,
		organizationId: job.organizationId,
		actorType: "system",
		eventType,
		payload: {
			notificationId: job.id,
			recipientUserId: job.recipientUserId,
			channel: "email",
			...(code ? { code } : {}),
		},
	};
}

async function stopNotification(
	tx: Prisma.TransactionClient,
	job: AuditTarget,
	code: string,
	status: "skipped" | "failed" = "skipped",
) {
	await tx.tgemApprovalNotification.update({
		where: { id: job.id },
		data: { status, failureCode: code, leaseToken: null, leaseExpiresAt: null },
	});
	await tx.tgemInvoiceAuditEvent.create({
		data: auditData(job, status === "skipped" ? SKIPPED : FAILED, code),
	});
	return { outcome: status } as const;
}

async function claimNotification(id: string, now: Date, config: EmailConfig) {
	return prisma.$transaction(
		async (tx) => {
			const [lock] = await tx.$queryRaw<Array<{ locked: boolean }>>`
				SELECT pg_try_advisory_xact_lock(18475639, 1) AS locked
			`;
			if (!lock?.locked) return { outcome: "deferred" } as const;
			const job = await tx.tgemApprovalNotification.findUnique({
				where: { id },
				include: {
					invoiceCase: {
						select: {
							id: true,
							organizationId: true,
							siteId: true,
							status: true,
							archivedAt: true,
							approvalRound: true,
						},
					},
					approvalStep: {
						select: {
							invoiceCaseId: true,
							approvalRound: true,
							status: true,
							approverUserId: true,
						},
					},
					recipient: {
						select: {
							id: true,
							organizationId: true,
							status: true,
							email: true,
						},
					},
				},
			});
			if (!job || !["pending", "sending"].includes(job.status)) {
				return { outcome: "unchanged" } as const;
			}
			if (
				job.status === "sending" &&
				job.leaseExpiresAt &&
				job.leaseExpiresAt > now
			)
				return { outcome: "deferred" } as const;
			if (job.expiresAt <= now) return stopNotification(tx, job, "expired");
			if (job.nextAttemptAt > now) return { outcome: "deferred" } as const;
			const storedSettings =
				await tx.tgemApprovalNotificationSettings.findUnique({
					where: { organizationId: job.organizationId },
				});
			const parsedSettings =
				tgemNotificationSettingsSchema.safeParse(storedSettings);
			if (!parsedSettings.success || !parsedSettings.data.enabled)
				return { outcome: "paused", reason: "disabled" } as const;
			const settings = parsedSettings.data;
			if (
				job.attemptCount >= policy.maxAttempts ||
				(job.firstAttemptAt &&
					now.getTime() - job.firstAttemptAt.getTime() >= policy.retryWindowMs)
			)
				return stopNotification(tx, job, "retry_window_exhausted", "failed");
			if (job.organizationId !== TGEM_ORGANIZATION_ID) {
				const flow = await tx.flowAssignment.findUnique({
					where: { organizationId: job.organizationId },
				});
				if (!flow?.enabled || flow.flowModuleKey !== "tgem-invoice-approval") {
					return stopNotification(tx, job, "flow_unavailable");
				}
			}
			const invoice = job.invoiceCase;
			const step = job.approvalStep;
			if (
				job.channel !== "email" ||
				invoice.organizationId !== job.organizationId ||
				!invoice.siteId ||
				invoice.archivedAt ||
				invoice.status !== "in_approval" ||
				step.invoiceCaseId !== invoice.id ||
				step.approvalRound !== invoice.approvalRound ||
				step.status !== "current" ||
				step.approverUserId !== job.recipientUserId
			)
				return stopNotification(tx, job, "approval_no_longer_current");
			if (
				job.recipient.status !== "active" ||
				job.recipient.organizationId !== job.organizationId
			) {
				return stopNotification(tx, job, "recipient_unavailable");
			}
			const recipientSettings =
				tgemNotificationRecipientSettingsSchema.safeParse(
					await tx.tgemApprovalNotificationRecipientSettings.findUnique({
						where: {
							organizationId_userId: {
								organizationId: job.organizationId,
								userId: job.recipientUserId,
							},
						},
					}),
				);
			if (!recipientSettings.success || !recipientSettings.data.enabled)
				return { outcome: "paused", reason: "recipient_disabled" } as const;
			const access = await loadTgemAccessScope(tx, {
				userId: job.recipientUserId,
				organizationId: job.organizationId,
			});
			if (
				!access ||
				!canTgem(access, invoice.siteId, "invoice.view") ||
				!canTgem(access, invoice.siteId, "invoice.approve")
			) {
				return stopNotification(tx, job, "approval_access_revoked");
			}
			const recipientEmail = tgemApprovalEmailPayloadSchema.shape.to.safeParse(
				recipientSettings.data.email,
			);
			if (!recipientEmail.success)
				return stopNotification(tx, job, "recipient_email_invalid");
			const stored = job.payload
				? tgemApprovalEmailPayloadSchema.safeParse(job.payload)
				: null;
			if (stored && !stored.success)
				return stopNotification(tx, job, "payload_invalid", "failed");
			const payload = stored?.success
				? stored.data
				: await buildTgemApprovalEmail({
						invoiceCaseId: invoice.id,
						siteId: invoice.siteId,
						to: recipientEmail.data,
						...config,
					});
			if (payload.to !== recipientEmail.data)
				return stopNotification(tx, job, "recipient_email_changed");
			if (!isTgemApprovalEmailTime(now, settings)) {
				await tx.tgemApprovalNotification.update({
					where: { id },
					data: {
						status: "pending",
						nextAttemptAt: nextTgemApprovalEmailTime(now, settings),
						leaseToken: null,
						leaseExpiresAt: null,
					},
				});
				return { outcome: "deferred" } as const;
			}
			const dayAgo = new Date(now.getTime() - 86_400_000);
			const hourAgo = new Date(now.getTime() - 3_600_000);
			const recipientWhere = {
				eventType: ATTEMPTED,
				payload: { path: ["recipientUserId"], equals: job.recipientUserId },
			};
			const [hourly, daily, organizationDaily, globalDaily] = await Promise.all(
				[
					tx.tgemInvoiceAuditEvent.count({
						where: { ...recipientWhere, createdAt: { gte: hourAgo } },
					}),
					tx.tgemInvoiceAuditEvent.count({
						where: { ...recipientWhere, createdAt: { gte: dayAgo } },
					}),
					tx.tgemInvoiceAuditEvent.count({
						where: {
							eventType: ATTEMPTED,
							organizationId: job.organizationId,
							createdAt: { gte: dayAgo },
						},
					}),
					tx.tgemInvoiceAuditEvent.count({
						where: { eventType: ATTEMPTED, createdAt: { gte: dayAgo } },
					}),
				],
			);
			const dailyLimited =
				daily >= settings.recipientDailyLimit ||
				organizationDaily >= settings.organizationDailyLimit ||
				globalDaily >= policy.globalDailyLimit;
			if (hourly >= settings.recipientHourlyLimit || dailyLimited) {
				await tx.tgemApprovalNotification.update({
					where: { id },
					data: {
						status: "pending",
						nextAttemptAt: nextTgemApprovalEmailTime(
							new Date(now.getTime() + (dailyLimited ? 86_400_000 : 3_600_000)),
							settings,
						),
						failureCode: "rate_limited",
						leaseToken: null,
						leaseExpiresAt: null,
					},
				});
				return { outcome: "deferred" } as const;
			}
			const leaseToken = randomUUID();
			await tx.tgemApprovalNotification.update({
				where: { id },
				data: {
					status: "sending",
					payload,
					attemptCount: { increment: 1 },
					firstAttemptAt: job.firstAttemptAt ?? now,
					leaseToken,
					leaseExpiresAt: new Date(now.getTime() + policy.leaseMs),
					failureCode: null,
				},
			});
			await tx.tgemInvoiceAuditEvent.create({
				data: auditData(job, ATTEMPTED),
			});
			return {
				outcome: "claimed",
				job,
				payload,
				leaseToken,
				settings,
			} as const;
		},
		{ timeout: 15_000 },
	);
}

export type TgemApprovalNotificationResult =
	| { status: "done"; outcome: string }
	| { status: "paused"; outcome: string }
	| { status: "waiting"; outcome: string; wakeAt: string };

async function waitForNotification(
	id: string,
	now: Date,
	outcome: string,
): Promise<TgemApprovalNotificationResult> {
	const job = await prisma.tgemApprovalNotification.findUnique({
		where: { id },
		select: {
			status: true,
			nextAttemptAt: true,
			leaseExpiresAt: true,
			expiresAt: true,
		},
	});
	if (!job || !["pending", "sending"].includes(job.status))
		return { status: "done", outcome: job?.status ?? "unchanged" };
	const due =
		job.status === "sending"
			? (job.leaseExpiresAt ?? job.nextAttemptAt)
			: job.nextAttemptAt;
	const wakeAt = Math.max(
		now.getTime() + 15_000,
		job.status === "sending" && job.leaseExpiresAt
			? due.getTime()
			: Math.min(job.expiresAt.getTime(), due.getTime()),
	);
	return { status: "waiting", outcome, wakeAt: new Date(wakeAt).toISOString() };
}

export async function processTgemApprovalNotification(
	id: string,
	options: { clock?: () => Date; send?: typeof sendTgemApprovalEmail } = {},
): Promise<TgemApprovalNotificationResult> {
	if (!process.env.RESEND_API_KEY)
		return { status: "paused", outcome: "not_configured" };
	const config = {
		from: "TGEM <noreply@updates.worksrecorded.com>",
		appUrl: "https://www.worksrecorded.com",
	};
	const clock = options.clock ?? (() => new Date());
	const claim = await claimNotification(id, clock(), config);
	if (claim.outcome === "paused")
		return { status: "paused", outcome: claim.reason };
	if (claim.outcome === "deferred")
		return waitForNotification(id, clock(), "deferred");
	if (claim.outcome !== "claimed")
		return { status: "done", outcome: claim.outcome };
	const [storedSettings, storedRecipient] = await Promise.all([
		prisma.tgemApprovalNotificationSettings.findUnique({
			where: { organizationId: claim.job.organizationId },
		}),
		prisma.tgemApprovalNotificationRecipientSettings.findUnique({
			where: {
				organizationId_userId: {
					organizationId: claim.job.organizationId,
					userId: claim.job.recipientUserId,
				},
			},
		}),
	]);
	const latestSettings =
		tgemNotificationSettingsSchema.safeParse(storedSettings);
	const latestRecipient =
		tgemNotificationRecipientSettingsSchema.safeParse(storedRecipient);
	const sendSettings = latestSettings.success
		? latestSettings.data
		: claim.settings;
	const sendAt = clock();
	if (
		!latestSettings.success ||
		!sendSettings.enabled ||
		!latestRecipient.success ||
		!latestRecipient.data.enabled ||
		latestRecipient.data.email !== claim.payload.to ||
		!isTgemApprovalEmailTime(sendAt, sendSettings)
	) {
		await prisma.tgemApprovalNotification.updateMany({
			where: {
				id: claim.job.id,
				status: "sending",
				leaseToken: claim.leaseToken,
			},
			data: {
				status: "pending",
				attemptCount: claim.job.attemptCount,
				firstAttemptAt: claim.job.firstAttemptAt,
				...(claim.job.attemptCount === 0 ? { payload: Prisma.DbNull } : {}),
				nextAttemptAt:
					latestSettings.success && sendSettings.enabled
						? nextTgemApprovalEmailTime(sendAt, sendSettings)
						: new Date(sendAt.getTime() + 300_000),
				leaseToken: null,
				leaseExpiresAt: null,
			},
		});
		if (!latestSettings.success || !sendSettings.enabled)
			return { status: "paused", outcome: "disabled" };
		if (!latestRecipient.success || !latestRecipient.data.enabled)
			return { status: "paused", outcome: "recipient_disabled" };
		return waitForNotification(
			id,
			sendAt,
			latestRecipient.data.email !== claim.payload.to
				? "recipient_changed"
				: "quiet_hours",
		);
	}
	let providerMessageId: string | null = null;
	let failureCode: string | null = null;
	try {
		providerMessageId = await (options.send ?? sendTgemApprovalEmail)(
			claim.payload,
			`tgem-approval-email/${claim.job.id}`,
		);
	} catch (error) {
		failureCode =
			error instanceof Error &&
			/^email_provider_(http_\d{3}|response_invalid)$/.test(error.message)
				? error.message
				: "email_delivery_failed";
	}
	const finishedAt = clock();
	const permanent =
		failureCode &&
		/^email_provider_http_4\d{2}$/.test(failureCode) &&
		!["email_provider_http_408", "email_provider_http_429"].includes(
			failureCode,
		);
	const exhausted = claim.job.attemptCount + 1 >= policy.maxAttempts;
	const status = providerMessageId
		? "sent"
		: permanent || exhausted
			? "failed"
			: "pending";
	await prisma.$transaction(async (tx) => {
		const updated = await tx.tgemApprovalNotification.updateMany({
			where: {
				id: claim.job.id,
				status: "sending",
				leaseToken: claim.leaseToken,
			},
			data: {
				status,
				providerMessageId,
				sentAt: providerMessageId ? finishedAt : null,
				failureCode,
				leaseToken: null,
				leaseExpiresAt: null,
				nextAttemptAt: providerMessageId
					? finishedAt
					: tgemApprovalEmailRetryTime(
							finishedAt,
							claim.job.attemptCount + 1,
							sendSettings,
						),
			},
		});
		if (updated.count)
			await tx.tgemInvoiceAuditEvent.create({
				data: auditData(
					claim.job,
					providerMessageId ? SENT : FAILED,
					failureCode ?? undefined,
				),
			});
	});
	if (providerMessageId || status === "failed")
		return {
			status: "done",
			outcome: providerMessageId ? "sent" : "failed",
		} as const;
	return waitForNotification(id, finishedAt, "failed");
}
