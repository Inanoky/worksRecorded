import type { Prisma } from "@prisma/client";
import { queueTgemApprovalNotification } from "./approval-notification-events";
import { DEFAULT_TGEM_NOTIFICATION_SETTINGS } from "./notification-settings";

describe("approval activation outbox event", () => {
	const db = {
		$executeRaw: jest.fn(),
		tgemApprovalNotificationSettings: { findUnique: jest.fn() },
		tgemApprovalNotificationRecipientSettings: { findUnique: jest.fn() },
		tgemApprovalNotification: { upsert: jest.fn() },
	};
	const input = {
		organizationId: "org-1",
		invoiceCaseId: "case-1",
		approvalStepId: "step-1",
		recipientUserId: "user-2",
	};
	beforeEach(() => {
		jest.resetAllMocks();
		db.tgemApprovalNotificationSettings.findUnique.mockResolvedValue({
			...DEFAULT_TGEM_NOTIFICATION_SETTINGS,
			enabled: true,
		});
		db.tgemApprovalNotification.upsert.mockResolvedValue({
			id: "notification-1",
		});
		db.tgemApprovalNotificationRecipientSettings.findUnique.mockResolvedValue({
			userId: "user-2",
			enabled: true,
			email: "approver@example.com",
		});
	});
	it("records one event for the activated step in the caller's transaction", async () => {
		expect(
			await queueTgemApprovalNotification(
				db as unknown as Prisma.TransactionClient,
				input,
			),
		).toBe("notification-1");
		expect(db.tgemApprovalNotification.upsert).toHaveBeenCalledWith(
			expect.objectContaining({
				where: {
					approvalStepId_channel: {
						approvalStepId: "step-1",
						channel: "email",
					},
				},
				update: {},
				create: expect.objectContaining(input),
			}),
		);
	});
	it.each([null, DEFAULT_TGEM_NOTIFICATION_SETTINGS])(
		"creates nothing when organization emails are disabled or unconfigured",
		async (settings) => {
			db.tgemApprovalNotificationSettings.findUnique.mockResolvedValue(
				settings,
			);
			expect(
				await queueTgemApprovalNotification(
					db as unknown as Prisma.TransactionClient,
					input,
				),
			).toBeNull();
			expect(db.tgemApprovalNotification.upsert).not.toHaveBeenCalled();
		},
	);
	it.each([
		null,
		{ userId: "user-2", enabled: false, email: "approver@example.com" },
		{ userId: "user-2", enabled: true, email: "" },
	])(
		"does not create an event for a recipient without an enabled delivery address",
		async (settings) => {
			db.tgemApprovalNotificationRecipientSettings.findUnique.mockResolvedValue(
				settings,
			);
			expect(
				await queueTgemApprovalNotification(
					db as unknown as Prisma.TransactionClient,
					input,
				),
			).toBeNull();
			expect(db.tgemApprovalNotification.upsert).not.toHaveBeenCalled();
		},
	);
});
