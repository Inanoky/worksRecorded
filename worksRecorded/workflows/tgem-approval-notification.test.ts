const mockProcess = jest.fn();
const mockSleep = jest.fn();
const mockConflict = jest.fn();
jest.mock("@/lib/tgem-invoice-approval/approval-notifications", () => ({
	processTgemApprovalNotification: (...args: unknown[]) => mockProcess(...args),
}));
jest.mock("workflow", () => ({
	createHook: () => ({
		getConflict: mockConflict,
		[Symbol.dispose]: jest.fn(),
	}),
	sleep: (...args: unknown[]) => mockSleep(...args),
}));

import { sendTgemApprovalNotificationWorkflow } from "./tgem-approval-notification";

describe("event-triggered TGEM approval email workflow", () => {
	beforeEach(() => {
		jest.resetAllMocks();
		mockConflict.mockResolvedValue(null);
	});
	it("runs immediately and finishes after provider acceptance", async () => {
		mockProcess.mockResolvedValue({ status: "done", outcome: "sent" });
		expect(
			await sendTgemApprovalNotificationWorkflow("notification-1"),
		).toEqual({ status: "done", outcome: "sent" });
		expect(mockProcess).toHaveBeenCalledWith("notification-1");
		expect(mockSleep).not.toHaveBeenCalled();
	});
	it("uses a durable wake-up date for quiet hours and retries, without scanning invoices", async () => {
		mockProcess
			.mockResolvedValueOnce({
				status: "waiting",
				outcome: "deferred",
				wakeAt: "2026-12-01T07:00:00.000Z",
			})
			.mockResolvedValueOnce({
				status: "waiting",
				outcome: "failed",
				wakeAt: "2026-12-01T07:05:00.000Z",
			})
			.mockResolvedValueOnce({ status: "done", outcome: "sent" });
		expect(
			await sendTgemApprovalNotificationWorkflow("notification-1"),
		).toMatchObject({ outcome: "sent" });
		expect(mockSleep.mock.calls).toEqual([
			[new Date("2026-12-01T07:00:00.000Z")],
			[new Date("2026-12-01T07:05:00.000Z")],
		]);
		expect(mockProcess).toHaveBeenCalledTimes(3);
	});
	it("stops when an administrator pauses sending", async () => {
		mockProcess.mockResolvedValue({ status: "paused", outcome: "disabled" });
		expect(
			await sendTgemApprovalNotificationWorkflow("notification-1"),
		).toMatchObject({ status: "paused" });
		expect(mockSleep).not.toHaveBeenCalled();
	});
	it("does not create another sender when the workflow is already active", async () => {
		mockConflict.mockResolvedValue({ runId: "owner-run" });
		expect(
			await sendTgemApprovalNotificationWorkflow("notification-1"),
		).toEqual({ status: "duplicate", ownerRunId: "owner-run" });
		expect(mockProcess).not.toHaveBeenCalled();
	});
});
