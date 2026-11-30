const mockStart = jest.fn();
const mockHook = jest.fn();
const mockRun = jest.fn();
const mockWake = jest.fn();
const mockQueue = jest.fn();
const mockDb = {
	$transaction: jest.fn(),
	tgemApprovalNotification: {
		findUnique: jest.fn(),
		updateMany: jest.fn(),
		findMany: jest.fn(),
	},
	tgemApprovalNotificationSettings: { findUnique: jest.fn() },
	tgemInvoiceApprovalStep: { findMany: jest.fn() },
	tgemInvoiceAuditEvent: { create: jest.fn() },
};
jest.mock("@/lib/utils/db", () => ({ prisma: mockDb }));
jest.mock("@/lib/tgem-invoice-approval/approval-notification-events", () => ({
	queueTgemApprovalNotification: (...args: unknown[]) => mockQueue(...args),
}));
jest.mock("workflow/api", () => ({
	start: (...args: unknown[]) => mockStart(...args),
	getHookByToken: (...args: unknown[]) => mockHook(...args),
	getRun: (...args: unknown[]) => mockRun(...args),
}));
jest.mock("workflow/internal/errors", () => ({
	HookNotFoundError: {
		is: (error: unknown) =>
			(error as { code?: string })?.code === "hook_missing",
	},
}));
jest.mock("@/workflows/tgem-approval-notification", () => ({
	sendTgemApprovalNotificationWorkflow: jest.fn(),
}));

import {
	dispatchTgemApprovalNotification,
	resumeTgemOrganizationApprovalNotifications,
} from "./approval-notification-dispatch";
import { DEFAULT_TGEM_NOTIFICATION_SETTINGS } from "./notification-settings";

describe("approval email event dispatch", () => {
	beforeEach(() => {
		jest.resetAllMocks();
		mockDb.tgemApprovalNotification.findUnique.mockResolvedValue({
			id: "notification-1",
			status: "pending",
			organizationId: "org-1",
			invoiceCaseId: "case-1",
		});
		mockDb.tgemApprovalNotification.updateMany.mockResolvedValue({ count: 1 });
		mockHook.mockRejectedValue({ code: "hook_missing" });
		mockStart.mockResolvedValue({ runId: "new-run" });
		mockRun.mockReturnValue({
			status: Promise.resolve("running"),
			wakeUp: mockWake,
		});
		mockDb.$transaction.mockImplementation(async (callback) =>
			callback(mockDb),
		);
		mockDb.tgemApprovalNotificationSettings.findUnique.mockResolvedValue({
			...DEFAULT_TGEM_NOTIFICATION_SETTINGS,
			enabled: true,
		});
		mockDb.tgemInvoiceApprovalStep.findMany.mockResolvedValue([]);
		mockDb.tgemApprovalNotification.findMany.mockResolvedValue([]);
		mockQueue.mockResolvedValue("notification-1");
	});
	it("starts a workflow directly for the committed notification", async () => {
		expect(await dispatchTgemApprovalNotification("notification-1")).toEqual({
			status: "started",
			runId: "new-run",
		});
		expect(mockStart).toHaveBeenCalledWith(expect.any(Function), [
			"notification-1",
		]);
	});
	it("wakes an existing workflow after organization settings change", async () => {
		mockHook.mockResolvedValue({ runId: "existing-run" });
		expect(
			await dispatchTgemApprovalNotification("notification-1"),
		).toMatchObject({ status: "started", runId: "existing-run" });
		expect(mockWake).toHaveBeenCalledTimes(1);
		expect(mockStart).not.toHaveBeenCalled();
	});
	it("preserves and audits an event when workflow admission fails", async () => {
		mockStart.mockRejectedValue(new Error("service unavailable"));
		expect(await dispatchTgemApprovalNotification("notification-1")).toEqual({
			status: "failed",
		});
		expect(mockStart).toHaveBeenCalledTimes(3);
		expect(mockDb.tgemApprovalNotification.updateMany).toHaveBeenCalledWith({
			where: { id: "notification-1", status: "pending" },
			data: { failureCode: "workflow_start_failed" },
		});
		expect(mockDb.tgemInvoiceAuditEvent.create).toHaveBeenCalledWith(
			expect.objectContaining({
				data: expect.objectContaining({
					eventType: "invoice_approval_notification_dispatch_failed",
				}),
			}),
		);
	});
	it("does not launch another sender for an already delivered email", async () => {
		mockDb.tgemApprovalNotification.findUnique.mockResolvedValue({
			status: "sent",
		});
		expect(await dispatchTgemApprovalNotification("notification-1")).toEqual({
			status: "unchanged",
		});
		expect(mockStart).not.toHaveBeenCalled();
	});
	it("recovers current unnotified turns and launches only the selected organization's jobs", async () => {
		mockDb.tgemInvoiceApprovalStep.findMany.mockResolvedValue([
			{ id: "step-1", invoiceCaseId: "case-1", approverUserId: "user-1" },
		]);
		mockDb.tgemApprovalNotification.findMany.mockResolvedValue([
			{ id: "notification-1" },
		]);
		expect(await resumeTgemOrganizationApprovalNotifications("org-1")).toEqual({
			started: 1,
			failed: 0,
		});
		expect(mockDb.tgemInvoiceApprovalStep.findMany).toHaveBeenCalledWith(
			expect.objectContaining({
				where: expect.objectContaining({
					status: "current",
					invoiceCase: {
						organizationId: "org-1",
						archivedAt: null,
						status: "in_approval",
					},
					notifications: { none: { channel: "email" } },
				}),
			}),
		);
		expect(mockQueue).toHaveBeenCalledWith(mockDb, {
			organizationId: "org-1",
			invoiceCaseId: "case-1",
			approvalStepId: "step-1",
			recipientUserId: "user-1",
		});
		expect(mockDb.tgemApprovalNotification.findMany).toHaveBeenCalledWith(
			expect.objectContaining({
				where: expect.objectContaining({
					organizationId: "org-1",
					status: { in: ["pending", "sending"] },
					recipient: {
						organizationId: "org-1",
						status: "active",
						tgemNotificationRecipientSettings: {
							some: { organizationId: "org-1", enabled: true },
						},
					},
				}),
			}),
		);
		expect(mockStart).toHaveBeenCalledTimes(1);
	});
	it("leaves queued events paused when the organization's saved switch is disabled", async () => {
		mockDb.tgemApprovalNotificationSettings.findUnique.mockResolvedValue({
			...DEFAULT_TGEM_NOTIFICATION_SETTINGS,
			enabled: false,
		});
		expect(await resumeTgemOrganizationApprovalNotifications("org-1")).toEqual({
			started: 0,
			failed: 0,
		});
		expect(mockDb.tgemInvoiceApprovalStep.findMany).not.toHaveBeenCalled();
		expect(mockStart).not.toHaveBeenCalled();
	});
	it("reports failed recovery launches without discarding the queued event", async () => {
		mockDb.tgemApprovalNotification.findMany.mockResolvedValue([
			{ id: "notification-1" },
		]);
		mockStart.mockRejectedValue(new Error("service unavailable"));
		expect(await resumeTgemOrganizationApprovalNotifications("org-1")).toEqual({
			started: 0,
			failed: 1,
		});
		expect(mockDb.tgemApprovalNotification.updateMany).toHaveBeenCalledWith(
			expect.objectContaining({
				data: { failureCode: "workflow_start_failed" },
			}),
		);
	});
});
