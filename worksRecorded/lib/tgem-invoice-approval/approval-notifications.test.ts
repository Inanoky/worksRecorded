import { deserialize, serialize } from "node:v8";
import { Prisma } from "@prisma/client";

jest.mock("@react-email/render", () => ({
	render: async (element: unknown) =>
		jest.requireActual("react-dom/server").renderToStaticMarkup(element),
}));

const mockDb = {
	flowAssignment: { findMany: jest.fn(), findUnique: jest.fn() },
	tgemApprovalNotificationSettings: {
		findMany: jest.fn(),
		findUnique: jest.fn(),
	},
	tgemApprovalNotificationRecipientSettings: { findUnique: jest.fn() },
	tgemInvoiceApprovalStep: { findMany: jest.fn() },
	tgemApprovalNotification: {
		createMany: jest.fn(),
		findMany: jest.fn(),
		findUnique: jest.fn(),
		update: jest.fn(),
		updateMany: jest.fn(),
	},
	tgemInvoiceAuditEvent: { count: jest.fn(), create: jest.fn() },
	$queryRaw: jest.fn(),
	$transaction: jest.fn(),
};
const mockAccess = jest.fn();
const mockCan = jest.fn();
jest.mock("@/lib/utils/db", () => ({ prisma: mockDb }));
jest.mock("@/lib/tgem-invoice-approval/access", () => ({
	loadTgemAccessScope: (...args: unknown[]) => mockAccess(...args),
	canTgem: (...args: unknown[]) => mockCan(...args),
}));

import { TGEM_ORGANIZATION_ID } from "@/lib/client-flows/constants";
import { processTgemApprovalNotification } from "./approval-notifications";
import { DEFAULT_TGEM_NOTIFICATION_SETTINGS } from "./notification-settings";

function makeJob() {
	return {
		id: "notification-1",
		organizationId: TGEM_ORGANIZATION_ID,
		invoiceCaseId: "case-1",
		approvalStepId: "step-1",
		recipientUserId: "user-2",
		channel: "email",
		status: "pending",
		attemptCount: 0,
		nextAttemptAt: new Date("2026-11-30T07:00:00Z"),
		expiresAt: new Date("2026-12-07T07:00:00Z"),
		firstAttemptAt: null as Date | null,
		leaseExpiresAt: null as Date | null,
		leaseToken: null as string | null,
		payload: null as unknown,
		invoiceCase: {
			id: "case-1",
			organizationId: TGEM_ORGANIZATION_ID,
			siteId: "site-1" as string | null,
			status: "in_approval",
			archivedAt: null as Date | null,
			approvalRound: 1,
		},
		approvalStep: {
			invoiceCaseId: "case-1",
			approvalRound: 1,
			status: "current",
			approverUserId: "user-2",
		},
		recipient: {
			id: "user-2",
			status: "active",
			organizationId: TGEM_ORGANIZATION_ID,
			email: "approver@example.com",
		},
	};
}

describe("TGEM approval email dispatcher", () => {
	let job: ReturnType<typeof makeJob>;
	let now: Date;
	let settings: typeof DEFAULT_TGEM_NOTIFICATION_SETTINGS;
	let recipientSettings: {
		userId: string;
		enabled: boolean;
		email: string;
	} | null;
	let inTransaction = false;
	const originalEnv = { ...process.env };
	const send = jest.fn();
	const run = async () => {
		const result = await processTgemApprovalNotification(job.id, {
			clock: () => now,
			send,
		});
		return {
			status: result.outcome,
			sent: result.outcome === "sent" ? 1 : 0,
			failed: result.outcome === "failed" ? 1 : 0,
			skipped: result.outcome === "skipped" ? 1 : 0,
			deferred:
				result.status === "waiting" || result.status === "paused" ? 1 : 0,
		};
	};
	beforeEach(() => {
		jest.resetAllMocks();
		process.env.RESEND_API_KEY = "test-key";
		settings = {
			...DEFAULT_TGEM_NOTIFICATION_SETTINGS,
			weekdays: [...DEFAULT_TGEM_NOTIFICATION_SETTINGS.weekdays],
			enabled: true,
		};
		job = makeJob();
		recipientSettings = {
			userId: job.recipientUserId,
			enabled: true,
			email: "approver@example.com",
		};
		now = new Date("2026-11-30T08:00:00Z");
		inTransaction = false;
		mockDb.$transaction.mockImplementation(async (callback) => {
			inTransaction = true;
			try {
				return await callback(mockDb);
			} finally {
				inTransaction = false;
			}
		});
		mockDb.$queryRaw.mockResolvedValue([{ locked: true }]);
		mockDb.flowAssignment.findMany.mockResolvedValue([]);
		mockDb.tgemApprovalNotificationSettings.findMany.mockImplementation(
			async () => [{ organizationId: job.organizationId, ...settings }],
		);
		mockDb.tgemApprovalNotificationSettings.findUnique.mockImplementation(
			async () => ({ organizationId: job.organizationId, ...settings }),
		);
		mockDb.tgemApprovalNotificationRecipientSettings.findUnique.mockImplementation(
			async () => (recipientSettings ? { ...recipientSettings } : null),
		);
		mockDb.flowAssignment.findUnique.mockResolvedValue({
			enabled: true,
			flowModuleKey: "tgem-invoice-approval",
		});
		mockDb.tgemInvoiceApprovalStep.findMany.mockResolvedValue([
			{
				id: "step-1",
				invoiceCaseId: "case-1",
				approverUserId: "user-2",
				invoiceCase: { organizationId: TGEM_ORGANIZATION_ID },
			},
		]);
		mockDb.tgemApprovalNotification.createMany.mockResolvedValue({ count: 1 });
		mockDb.tgemApprovalNotification.findMany.mockResolvedValue([
			{ id: job.id },
		]);
		mockDb.tgemApprovalNotification.findUnique.mockImplementation(async () =>
			deserialize(serialize(job)),
		);
		mockDb.tgemApprovalNotification.update.mockImplementation(
			async ({ data }) => {
				const { attemptCount, ...rest } = data;
				Object.assign(job, rest);
				if (attemptCount) job.attemptCount += attemptCount.increment;
				return deserialize(serialize(job));
			},
		);
		mockDb.tgemApprovalNotification.updateMany.mockImplementation(
			async ({ where, data }) => {
				if (job.status !== where.status || job.leaseToken !== where.leaseToken)
					return { count: 0 };
				Object.assign(job, data);
				if (data.payload === Prisma.DbNull) job.payload = null;
				return { count: 1 };
			},
		);
		mockDb.tgemInvoiceAuditEvent.count.mockResolvedValue(0);
		mockAccess.mockResolvedValue({});
		mockCan.mockReturnValue(true);
		send.mockImplementation(async () => {
			expect(inTransaction).toBe(false);
			return "resend-1";
		});
	});
	afterEach(() => {
		for (const name of ["RESEND_API_KEY"]) {
			if (originalEnv[name] === undefined) delete process.env[name];
			else process.env[name] = originalEnv[name];
		}
	});
	it("sends a committed approval turn once, outside its claim transaction", async () => {
		expect(await run()).toMatchObject({ sent: 1 });
		expect(send).toHaveBeenCalledWith(
			expect.objectContaining({ to: "approver@example.com" }),
			"tgem-approval-email/notification-1",
		);
		expect(job.status).toBe("sent");
		await run();
		expect(send).toHaveBeenCalledTimes(1);
		expect(mockDb.tgemInvoiceAuditEvent.create).toHaveBeenCalledWith(
			expect.objectContaining({
				data: expect.objectContaining({
					eventType: "invoice_approval_notification_sent",
				}),
			}),
		);
	});
	it.each(["missing", "disabled", "invalid address"])(
		"does not send when recipient settings are %s",
		async (reason) => {
			if (reason === "missing") recipientSettings = null;
			else if (recipientSettings) {
				if (reason === "disabled") recipientSettings.enabled = false;
				else recipientSettings.email = "invalid";
			}
			expect(
				await processTgemApprovalNotification(job.id, {
					clock: () => now,
					send,
				}),
			).toEqual({ status: "paused", outcome: "recipient_disabled" });
			expect(send).not.toHaveBeenCalled();
			expect(job.attemptCount).toBe(0);
		},
	);
	it("uses the configured delivery address even when it differs from the account email", async () => {
		if (recipientSettings) recipientSettings.email = "approvals@example.com";
		expect((await run()).sent).toBe(1);
		expect(send).toHaveBeenCalledWith(
			expect.objectContaining({ to: "approvals@example.com" }),
			expect.any(String),
		);
	});
	it("rechecks the user's switch before sending and can resume after re-enabling", async () => {
		mockDb.tgemApprovalNotificationRecipientSettings.findUnique
			.mockResolvedValueOnce({ ...recipientSettings })
			.mockResolvedValueOnce({ ...recipientSettings, enabled: false });
		expect(
			await processTgemApprovalNotification(job.id, { clock: () => now, send }),
		).toEqual({ status: "paused", outcome: "recipient_disabled" });
		expect(send).not.toHaveBeenCalled();
		expect(job.attemptCount).toBe(0);
		expect(job.firstAttemptAt).toBeNull();
		now = job.nextAttemptAt;
		expect((await run()).sent).toBe(1);
	});
	it("picks up an address changed before its first outbound request without sending to the old one", async () => {
		mockDb.tgemApprovalNotificationRecipientSettings.findUnique.mockImplementationOnce(
			async () => {
				const previous = { ...recipientSettings };
				if (recipientSettings) recipientSettings.email = "new@example.com";
				return previous;
			},
		);
		expect((await run()).deferred).toBe(1);
		expect(send).not.toHaveBeenCalled();
		now = job.nextAttemptAt;
		expect((await run()).sent).toBe(1);
		expect(send).toHaveBeenCalledWith(
			expect.objectContaining({ to: "new@example.com" }),
			expect.any(String),
		);
	});

	it.each(["disabled", "not_configured", "quiet_hours"])(
		"does no queue or delivery work when %s",
		async (status) => {
			if (status === "disabled") settings.enabled = false;
			if (status === "not_configured") delete process.env.RESEND_API_KEY;
			if (status === "quiet_hours") now = new Date("2026-11-30T16:00:00Z");
			expect((await run()).status).toBe(
				status === "quiet_hours" ? "deferred" : status,
			);
			expect(mockDb.tgemInvoiceApprovalStep.findMany).not.toHaveBeenCalled();
			expect(send).not.toHaveBeenCalled();
		},
	);
	it.each([
		"archived",
		"approved",
		"old round",
		"already decided",
		"reassigned",
		"inactive user",
		"different organization",
		"removed project",
		"expired",
	])("suppresses a stale or unavailable target: %s", async (reason) => {
		if (reason === "archived") job.invoiceCase.archivedAt = now;
		if (reason === "approved") job.invoiceCase.status = "approved";
		if (reason === "old round") job.approvalStep.approvalRound = 0;
		if (reason === "already decided") job.approvalStep.status = "approved";
		if (reason === "reassigned") job.approvalStep.approverUserId = "other-user";
		if (reason === "inactive user") job.recipient.status = "inactive";
		if (reason === "different organization")
			job.recipient.organizationId = "other-org";
		if (reason === "removed project") job.invoiceCase.siteId = null;
		if (reason === "expired") job.expiresAt = now;
		expect((await run()).skipped).toBe(1);
		expect(send).not.toHaveBeenCalled();
		expect(job.status).toBe("skipped");
	});
	it("does not send after project approval permission is revoked", async () => {
		mockCan.mockImplementation(
			(_scope, _site, permission) => permission !== "invoice.approve",
		);
		expect((await run()).skipped).toBe(1);
		expect(send).not.toHaveBeenCalled();
	});
	it("does not send after the organization leaves the TGEM flow", async () => {
		job.organizationId = "other-org";
		mockDb.flowAssignment.findUnique.mockResolvedValue({ enabled: false });
		expect((await run()).skipped).toBe(1);
		expect(send).not.toHaveBeenCalled();
	});
	it("expires a notification even when its next allowed attempt is later", async () => {
		job.expiresAt = now;
		job.nextAttemptAt = new Date(now.getTime() + 86_400_000);
		expect(
			await processTgemApprovalNotification(job.id, { clock: () => now, send }),
		).toEqual({ status: "done", outcome: "skipped" });
		expect(job.status).toBe("skipped");
		expect(send).not.toHaveBeenCalled();
	});
	it("waits for an active sender's lease when queue expiry passes", async () => {
		job.status = "sending";
		job.expiresAt = now;
		job.leaseExpiresAt = new Date(now.getTime() + 60_000);
		expect(
			await processTgemApprovalNotification(job.id, { clock: () => now, send }),
		).toEqual({
			status: "waiting",
			outcome: "deferred",
			wakeAt: job.leaseExpiresAt.toISOString(),
		});
		expect(job.status).toBe("sending");
		expect(send).not.toHaveBeenCalled();
	});
	it.each(["worker contention", "active lease"])(
		"defers %s instead of making a duplicate request",
		async (reason) => {
			if (reason === "worker contention")
				mockDb.$queryRaw.mockResolvedValue([{ locked: false }]);
			else {
				job.status = "sending";
				job.leaseExpiresAt = new Date(now.getTime() + 60_000);
			}
			expect((await run()).deferred).toBe(1);
			expect(send).not.toHaveBeenCalled();
		},
	);
	it.each([
		[3, 0, 0, 0],
		[0, 10, 0, 0],
		[0, 0, 100, 0],
		[0, 0, 0, 200],
	])(
		"defers when an outbound attempt limit is reached: %j",
		async (...counts) => {
			for (const count of counts)
				mockDb.tgemInvoiceAuditEvent.count.mockResolvedValueOnce(count);
			expect((await run()).deferred).toBe(1);
			expect(send).not.toHaveBeenCalled();
			expect(job.attemptCount).toBe(0);
			expect(job.nextAttemptAt.getTime()).toBeGreaterThan(now.getTime());
		},
	);
	it("retries a transient failure with the identical payload and idempotency key", async () => {
		send.mockRejectedValueOnce(new Error("email_provider_http_429"));
		expect((await run()).failed).toBe(1);
		expect(job.status).toBe("pending");
		const firstRequest = send.mock.calls[0];
		settings.startTime = "08:00";
		now = job.nextAttemptAt;
		expect((await run()).sent).toBe(1);
		expect(send.mock.calls[1]).toEqual(firstRequest);
	});
	it("does not retry to an address changed after the first attempt", async () => {
		send.mockRejectedValueOnce(new Error("network_timeout"));
		await run();
		now = job.nextAttemptAt;
		if (recipientSettings) recipientSettings.email = "new@example.com";
		expect((await run()).skipped).toBe(1);
		expect(send).toHaveBeenCalledTimes(1);
	});
	it("checks quiet hours immediately before sending if they start during its database checks", async () => {
		now = new Date("2026-11-30T15:59:59Z");
		mockDb.tgemApprovalNotificationSettings.findUnique.mockImplementationOnce(
			async () => {
				now = new Date("2026-11-30T16:00:00Z");
				return { ...settings, organizationId: job.organizationId };
			},
		);
		expect((await run()).deferred).toBe(1);
		expect(send).not.toHaveBeenCalled();
		expect(job.nextAttemptAt.toISOString()).toBe("2026-12-01T07:00:00.000Z");
	});

	it("does not retry a permanent provider rejection", async () => {
		send.mockRejectedValueOnce(new Error("email_provider_http_403"));
		expect((await run()).failed).toBe(1);
		expect(job.status).toBe("failed");
		await run();
		expect(send).toHaveBeenCalledTimes(1);
	});
	it("uses the organization's hourly limit instead of the original default", async () => {
		settings.recipientHourlyLimit = 5;
		mockDb.tgemInvoiceAuditEvent.count.mockResolvedValueOnce(3);
		expect((await run()).sent).toBe(1);
	});
	it("honors a lower organization daily limit", async () => {
		settings.organizationDailyLimit = 2;
		mockDb.tgemInvoiceAuditEvent.count
			.mockResolvedValueOnce(0)
			.mockResolvedValueOnce(0)
			.mockResolvedValueOnce(2);
		expect((await run()).deferred).toBe(1);
		expect(send).not.toHaveBeenCalled();
	});
	it("pauses an unsent claim if an administrator disables notifications during dispatch", async () => {
		mockDb.tgemApprovalNotificationSettings.findUnique
			.mockResolvedValueOnce({
				...settings,
				organizationId: job.organizationId,
			})
			.mockResolvedValueOnce({
				...settings,
				enabled: false,
				organizationId: job.organizationId,
			});
		expect((await run()).deferred).toBe(1);
		expect(send).not.toHaveBeenCalled();
		expect(job.attemptCount).toBe(0);
		expect(job.firstAttemptAt).toBeNull();
	});
	it("does not consume a delivery attempt when the window closes before the request", async () => {
		now = new Date("2026-11-30T15:59:59Z");
		mockDb.tgemApprovalNotificationSettings.findUnique.mockImplementationOnce(
			async () => {
				now = new Date("2026-11-30T16:00:00Z");
				return { ...settings, organizationId: job.organizationId };
			},
		);
		const result = await processTgemApprovalNotification(job.id, {
			clock: () => now,
			send,
		});
		expect(result.status).toBe("waiting");
		expect(send).not.toHaveBeenCalled();
		expect(job.status).toBe("pending");
		expect(job.attemptCount).toBe(0);
		expect(job.firstAttemptAt).toBeNull();
	});

	it("does not let an old sender overwrite a newer lease", async () => {
		send.mockImplementationOnce(async () => {
			job.leaseToken = "new-owner";
			return "resend-1";
		});
		await run();
		expect(job.status).toBe("sending");
		expect(job.leaseToken).toBe("new-owner");
		expect(mockDb.tgemInvoiceAuditEvent.create).not.toHaveBeenCalledWith(
			expect.objectContaining({
				data: expect.objectContaining({
					eventType: "invoice_approval_notification_sent",
				}),
			}),
		);
	});
	it("recovers an expired lease using the original provider key after an acknowledgement failure", async () => {
		mockDb.tgemApprovalNotification.updateMany.mockRejectedValueOnce(
			new Error("db unavailable"),
		);
		await expect(run()).rejects.toThrow("db unavailable");
		const firstRequest = send.mock.calls[0];
		now = new Date(now.getTime() + 6 * 60_000);
		expect((await run()).sent).toBe(1);
		expect(send.mock.calls[1]).toEqual(firstRequest);
	});
	it.each(["attempt limit", "provider retry window"])(
		"stops ambiguous retries at the %s",
		async (reason) => {
			if (reason === "attempt limit") job.attemptCount = 5;
			else job.firstAttemptAt = new Date(now.getTime() - 23 * 3_600_000);
			expect((await run()).failed).toBe(1);
			expect(send).not.toHaveBeenCalled();
			expect(job.status).toBe("failed");
		},
	);
});
