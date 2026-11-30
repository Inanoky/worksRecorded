"use server";

import type { Prisma } from "@prisma/client";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { resolveFlowModuleKeyForRuntime } from "@/lib/flows/resolve-flow-module-server";
import { loadTgemAccessScope } from "@/lib/tgem-invoice-approval/access";
import { resumeTgemOrganizationApprovalNotifications } from "@/lib/tgem-invoice-approval/approval-notification-dispatch";
import { lockTgemNotificationSettings } from "@/lib/tgem-invoice-approval/approval-notification-events";
import {
	DEFAULT_TGEM_NOTIFICATION_SETTINGS,
	type TgemNotificationSettingsData,
	tgemNotificationRecipientsSchema,
	tgemNotificationSettingsSchema,
} from "@/lib/tgem-invoice-approval/notification-settings";
import { TGEM_ADMINISTRATOR_PERMISSIONS } from "@/lib/tgem-invoice-approval/permissions";
import { prisma } from "@/lib/utils/db";
import { requireUser } from "@/lib/utils/requireUser";

const inputSchema = z
	.object({
		expectedOrganizationId: z.string().trim().min(1),
		settings: tgemNotificationSettingsSchema,
		expectedRevision: z.number().int().min(0),
		recipients: tgemNotificationRecipientsSchema.optional(),
	})
	.strict();

async function getContext() {
	const user = await requireUser();
	const dbUser = await prisma.user.findFirst({
		where: { id: user.id, status: "active" },
		select: { organizationId: true },
	});
	if (!dbUser?.organizationId)
		throw new Error("notification_settings_access_denied");
	const organizationId = dbUser.organizationId;
	if (
		(await resolveFlowModuleKeyForRuntime({ organizationId })) !==
		"tgem-invoice-approval"
	)
		throw new Error("notification_settings_access_denied");
	return { userId: user.id, organizationId };
}

async function canManage(
	tx: Prisma.TransactionClient,
	context: { userId: string; organizationId: string },
) {
	const access = await loadTgemAccessScope(tx, context);
	return Boolean(
		access &&
			TGEM_ADMINISTRATOR_PERMISSIONS.every((permission) =>
				access.organizationPermissions.has(permission),
			),
	);
}

export async function getTgemNotificationSettings(): Promise<TgemNotificationSettingsData> {
	const context = await getContext();
	const [stored, canEdit] = await Promise.all([
		prisma.tgemApprovalNotificationSettings.findUnique({
			where: { organizationId: context.organizationId },
		}),
		canManage(prisma, context),
	]);
	const users = canEdit
		? await prisma.user.findMany({
				where: { organizationId: context.organizationId, status: "active" },
				select: {
					id: true,
					firstName: true,
					lastName: true,
					email: true,
					tgemNotificationRecipientSettings: {
						where: { organizationId: context.organizationId },
						select: { enabled: true, email: true },
					},
				},
				orderBy: [{ firstName: "asc" }, { lastName: "asc" }, { id: "asc" }],
			})
		: [];
	const availableRecipients = users.map((user) => ({
		userId: user.id,
		name: `${user.firstName} ${user.lastName}`.trim() || user.email,
		accountEmail: user.email,
		enabled: user.tgemNotificationRecipientSettings[0]?.enabled ?? false,
		email: user.tgemNotificationRecipientSettings[0]?.email ?? user.email,
	}));
	return {
		organizationId: context.organizationId,
		settings: stored
			? tgemNotificationSettingsSchema.parse(stored)
			: {
					...DEFAULT_TGEM_NOTIFICATION_SETTINGS,
					weekdays: [...DEFAULT_TGEM_NOTIFICATION_SETTINGS.weekdays],
				},
		revision: stored?.revision ?? 0,
		canManage: canEdit,
		deliveryConfigured: Boolean(process.env.RESEND_API_KEY),
		recipients: availableRecipients.filter((recipient) => recipient.enabled),
		availableRecipients,
	};
}

export async function saveTgemNotificationSettings(
	input: z.input<typeof inputSchema>,
) {
	const parsed = inputSchema.safeParse(input);
	if (!parsed.success) return { ok: false, error: "invalid_input" } as const;
	try {
		const context = await getContext();
		if (parsed.data.expectedOrganizationId !== context.organizationId)
			return { ok: false, error: "access_denied" } as const;
		const result = await prisma.$transaction(
			async (tx) => {
				if (!(await canManage(tx, context)))
					return { ok: false, error: "access_denied" } as const;
				await lockTgemNotificationSettings(tx, context.organizationId);
				const previous = await tx.tgemApprovalNotificationSettings.findUnique({
					where: { organizationId: context.organizationId },
				});
				if ((previous?.revision ?? 0) !== parsed.data.expectedRevision)
					return { ok: false, error: "conflict" } as const;
				const recipients = parsed.data.recipients ?? [];
				const userIds = recipients.map((recipient) => recipient.userId);
				const validUsers = userIds.length
					? await tx.user.findMany({
							where: {
								id: { in: userIds },
								organizationId: context.organizationId,
								status: "active",
							},
							select: { id: true },
						})
					: [];
				if (validUsers.length !== userIds.length)
					return { ok: false, error: "invalid_recipient" } as const;
				const previousRecipients =
					parsed.data.recipients !== undefined
						? await tx.tgemApprovalNotificationRecipientSettings.findMany({
								where: {
									organizationId: context.organizationId,
									OR: [{ enabled: true }, { userId: { in: userIds } }],
								},
								select: { userId: true, enabled: true, email: true },
							})
						: [];
				const previousByUserId = new Map(
					previousRecipients.map((recipient) => [recipient.userId, recipient]),
				);
				const changes = {
					...parsed.data.settings,
					updatedByUserId: context.userId,
				};
				if (previous) {
					const updated = await tx.tgemApprovalNotificationSettings.updateMany({
						where: {
							organizationId: context.organizationId,
							revision: parsed.data.expectedRevision,
						},
						data: { ...changes, revision: { increment: 1 } },
					});
					if (updated.count !== 1)
						return { ok: false, error: "conflict" } as const;
				} else {
					await tx.tgemApprovalNotificationSettings.create({
						data: {
							...changes,
							organizationId: context.organizationId,
							revision: 1,
						},
					});
				}
				const newRecipients = recipients.filter(
					(recipient) => !previousByUserId.has(recipient.userId),
				);
				if (newRecipients.length)
					await tx.tgemApprovalNotificationRecipientSettings.createMany({
						data: newRecipients.map((recipient) => ({
							...recipient,
							organizationId: context.organizationId,
						})),
					});
				await Promise.all(
					recipients
						.filter((recipient) => {
							const before = previousByUserId.get(recipient.userId);
							return (
								before &&
								(before.enabled !== recipient.enabled ||
									before.email !== recipient.email)
							);
						})
						.map((recipient) =>
							tx.tgemApprovalNotificationRecipientSettings.update({
								where: {
									organizationId_userId: {
										organizationId: context.organizationId,
										userId: recipient.userId,
									},
								},
								data: { enabled: recipient.enabled, email: recipient.email },
							}),
						),
				);
				if (parsed.data.recipients !== undefined)
					await tx.tgemApprovalNotificationRecipientSettings.updateMany({
						where: {
							organizationId: context.organizationId,
							enabled: true,
							userId: { notIn: userIds },
						},
						data: { enabled: false },
					});
				await tx.tgemApprovalNotification.updateMany({
					where: { organizationId: context.organizationId, status: "pending" },
					data: { nextAttemptAt: new Date() },
				});
				await tx.tgemAccessAuditEvent.create({
					data: {
						organizationId: context.organizationId,
						actorUserId: context.userId,
						eventType: "approval_notification_settings_updated",
						payload: {
							previous: previous
								? tgemNotificationSettingsSchema.parse(previous)
								: DEFAULT_TGEM_NOTIFICATION_SETTINGS,
							next: parsed.data.settings,
							...(parsed.data.recipients !== undefined
								? { previousRecipients, nextRecipients: recipients }
								: {}),
							revision: parsed.data.expectedRevision + 1,
						},
					},
				});
				return {
					ok: true,
					settings: parsed.data.settings,
					revision: parsed.data.expectedRevision + 1,
				} as const;
			},
			{ timeout: 15_000 },
		);
		if (result.ok) {
			revalidatePath("/dashboard/settings");
			if (result.settings.enabled) {
				const dispatch = await resumeTgemOrganizationApprovalNotifications(
					context.organizationId,
				).catch(() => ({ started: 0, failed: 1 }));
				return { ...result, dispatch };
			}
		}
		return result;
	} catch (error) {
		if (
			error instanceof Error &&
			error.message === "notification_settings_access_denied"
		)
			return { ok: false, error: "access_denied" } as const;
		if (
			typeof error === "object" &&
			error &&
			"code" in error &&
			error.code === "P2002"
		)
			return { ok: false, error: "conflict" } as const;
		throw error;
	}
}

export async function retryTgemApprovalNotifications(
	expectedOrganizationId: string,
) {
	const context = await getContext();
	if (
		expectedOrganizationId !== context.organizationId ||
		!(await canManage(prisma, context))
	)
		return { ok: false, error: "access_denied" } as const;
	const dispatch = await resumeTgemOrganizationApprovalNotifications(
		context.organizationId,
	);
	return { ok: true, ...dispatch } as const;
}
