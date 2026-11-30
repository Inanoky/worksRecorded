const mockDb = {
	user: { findFirst: jest.fn(), findMany: jest.fn() },
	tgemApprovalNotificationRecipientSettings: {
		findMany: jest.fn(),
		createMany: jest.fn(),
		update: jest.fn(),
		updateMany: jest.fn(),
	},
	tgemApprovalNotificationSettings: {
		findUnique: jest.fn(),
		create: jest.fn(),
		updateMany: jest.fn(),
	},
	tgemApprovalNotification: { updateMany: jest.fn() },
	tgemAccessAuditEvent: { create: jest.fn() },
	$transaction: jest.fn(),
	$executeRaw: jest.fn(),
};
const mockUser = jest.fn();
const mockFlow = jest.fn();
const mockAccess = jest.fn();
const mockRevalidate = jest.fn();
const mockResume = jest.fn();
jest.mock("@/lib/tgem-invoice-approval/approval-notification-dispatch", () => ({
	resumeTgemOrganizationApprovalNotifications: (...args: unknown[]) =>
		mockResume(...args),
}));
jest.mock("@/lib/utils/db", () => ({ prisma: mockDb }));
jest.mock("@/lib/utils/requireUser", () => ({ requireUser: () => mockUser() }));
jest.mock("@/lib/flows/resolve-flow-module-server", () => ({
	resolveFlowModuleKeyForRuntime: (...args: unknown[]) => mockFlow(...args),
}));
jest.mock("@/lib/tgem-invoice-approval/access", () => ({
	loadTgemAccessScope: (...args: unknown[]) => mockAccess(...args),
}));
jest.mock("next/cache", () => ({
	revalidatePath: (...args: unknown[]) => mockRevalidate(...args),
}));

import { DEFAULT_TGEM_NOTIFICATION_SETTINGS } from "@/lib/tgem-invoice-approval/notification-settings";
import { TGEM_ADMINISTRATOR_PERMISSIONS } from "@/lib/tgem-invoice-approval/permissions";
import {
	getTgemNotificationSettings,
	retryTgemApprovalNotifications,
	saveTgemNotificationSettings,
} from "./tgem-notification-settings-actions";

function saveSettings(
	input: Omit<
		Parameters<typeof saveTgemNotificationSettings>[0],
		"expectedOrganizationId"
	>,
) {
	return saveTgemNotificationSettings({
		...input,
		expectedOrganizationId: "org-1",
	});
}

describe("TGEM organization notification settings", () => {
	const settings = { ...DEFAULT_TGEM_NOTIFICATION_SETTINGS, enabled: true };
	beforeEach(() => {
		jest.resetAllMocks();
		mockResume.mockResolvedValue({ started: 0, failed: 0 });
		mockUser.mockResolvedValue({ id: "org-admin" });
		mockDb.user.findFirst.mockResolvedValue({ organizationId: "org-1" });
		mockDb.user.findMany.mockResolvedValue([]);
		mockDb.tgemApprovalNotificationRecipientSettings.findMany.mockResolvedValue(
			[],
		);
		mockFlow.mockResolvedValue("tgem-invoice-approval");
		mockAccess.mockResolvedValue({
			organizationPermissions: new Set(TGEM_ADMINISTRATOR_PERMISSIONS),
			sitePermissions: new Map(),
		});
		mockDb.tgemApprovalNotificationSettings.findUnique.mockResolvedValue(null);
		mockDb.tgemApprovalNotificationSettings.updateMany.mockResolvedValue({
			count: 1,
		});
		mockDb.$transaction.mockImplementation(async (callback) =>
			callback(mockDb),
		);
	});
	it("reads disabled defaults for an unconfigured organization without creating settings", async () => {
		expect(await getTgemNotificationSettings()).toMatchObject({
			organizationId: "org-1",
			revision: 0,
			settings: DEFAULT_TGEM_NOTIFICATION_SETTINGS,
			canManage: true,
		});
		expect(
			mockDb.tgemApprovalNotificationSettings.create,
		).not.toHaveBeenCalled();
	});
	it("creates settings only for the authenticated organization and audits the change", async () => {
		expect(await saveSettings({ settings, expectedRevision: 0 })).toMatchObject(
			{ ok: true, settings, revision: 1 },
		);
		expect(mockDb.tgemApprovalNotificationSettings.create).toHaveBeenCalledWith(
			{
				data: {
					...settings,
					organizationId: "org-1",
					updatedByUserId: "org-admin",
					revision: 1,
				},
			},
		);
		expect(mockDb.tgemAccessAuditEvent.create).toHaveBeenCalledWith(
			expect.objectContaining({
				data: expect.objectContaining({
					organizationId: "org-1",
					actorUserId: "org-admin",
					eventType: "approval_notification_settings_updated",
					payload: expect.objectContaining({
						previous: DEFAULT_TGEM_NOTIFICATION_SETTINGS,
						next: settings,
					}),
				}),
			}),
		);
		expect(mockDb.tgemApprovalNotification.updateMany).toHaveBeenCalledWith(
			expect.objectContaining({
				where: { organizationId: "org-1", status: "pending" },
			}),
		);
		expect(mockRevalidate).toHaveBeenCalledWith("/dashboard/settings");
		expect(mockResume).toHaveBeenCalledWith("org-1");
	});
	it("lists only opted-in recipients and offers other active users separately for adding", async () => {
		mockDb.user.findMany.mockResolvedValue([
			{
				id: "user-1",
				firstName: "Anna",
				lastName: "Ozola",
				email: "anna@example.com",
				tgemNotificationRecipientSettings: [],
			},
			{
				id: "user-2",
				firstName: "Jānis",
				lastName: "Kalns",
				email: "janis@example.com",
				tgemNotificationRecipientSettings: [
					{ enabled: true, email: "invoices@example.com" },
				],
			},
		]);
		const result = await getTgemNotificationSettings();
		expect(result.availableRecipients).toEqual([
			{
				userId: "user-1",
				name: "Anna Ozola",
				accountEmail: "anna@example.com",
				enabled: false,
				email: "anna@example.com",
			},
			{
				userId: "user-2",
				name: "Jānis Kalns",
				accountEmail: "janis@example.com",
				enabled: true,
				email: "invoices@example.com",
			},
		]);
		expect(result.recipients).toEqual([result.availableRecipients[1]]);
		expect(mockDb.user.findMany).toHaveBeenCalledWith(
			expect.objectContaining({
				where: { organizationId: "org-1", status: "active" },
			}),
		);
		expect(
			mockDb.tgemApprovalNotificationRecipientSettings.createMany,
		).not.toHaveBeenCalled();
	});
	it("saves normalized recipient opt-ins in the organization transaction and audits their previous values", async () => {
		mockDb.user.findMany.mockResolvedValue([
			{ id: "user-1" },
			{ id: "user-2" },
		]);
		mockDb.tgemApprovalNotificationRecipientSettings.findMany.mockResolvedValue(
			[{ userId: "user-2", enabled: true, email: "old@example.com" }],
		);
		expect(
			await saveSettings({
				settings,
				expectedRevision: 0,
				recipients: [
					{ userId: "user-1", enabled: true, email: "  Anna@Example.com  " },
					{ userId: "user-2", enabled: false, email: "old@example.com" },
				],
			}),
		).toMatchObject({ ok: true });
		expect(
			mockDb.tgemApprovalNotificationRecipientSettings.createMany,
		).toHaveBeenCalledWith({
			data: [
				{
					organizationId: "org-1",
					userId: "user-1",
					enabled: true,
					email: "anna@example.com",
				},
			],
		});
		expect(
			mockDb.tgemApprovalNotificationRecipientSettings.update,
		).toHaveBeenCalledWith({
			where: {
				organizationId_userId: { organizationId: "org-1", userId: "user-2" },
			},
			data: { enabled: false, email: "old@example.com" },
		});
		expect(mockDb.tgemAccessAuditEvent.create).toHaveBeenCalledWith(
			expect.objectContaining({
				data: expect.objectContaining({
					payload: expect.objectContaining({
						previousRecipients: [
							{ userId: "user-2", enabled: true, email: "old@example.com" },
						],
						nextRecipients: expect.arrayContaining([
							{ userId: "user-1", enabled: true, email: "anna@example.com" },
						]),
					}),
				}),
			}),
		);
	});
	it("rejects recipients outside the active organization before saving any changes", async () => {
		expect(
			await saveSettings({
				settings,
				expectedRevision: 0,
				recipients: [
					{
						userId: "other-org-user",
						enabled: true,
						email: "user@example.com",
					},
				],
			}),
		).toEqual({ ok: false, error: "invalid_recipient" });
		expect(
			mockDb.tgemApprovalNotificationSettings.create,
		).not.toHaveBeenCalled();
		expect(
			mockDb.tgemApprovalNotificationRecipientSettings.createMany,
		).not.toHaveBeenCalled();
	});
	it("disables removed recipients only within the authenticated organization and audits the replaced list", async () => {
		mockDb.user.findMany.mockResolvedValue([{ id: "user-1" }]);
		const previousRecipients = [
			{ userId: "user-1", enabled: true, email: "one@example.com" },
			{ userId: "user-2", enabled: true, email: "two@example.com" },
		];
		mockDb.tgemApprovalNotificationRecipientSettings.findMany.mockResolvedValue(
			previousRecipients,
		);
		expect(
			await saveSettings({
				settings,
				expectedRevision: 0,
				recipients: [previousRecipients[0]],
			}),
		).toMatchObject({ ok: true });
		expect(
			mockDb.tgemApprovalNotificationRecipientSettings.updateMany,
		).toHaveBeenCalledWith({
			where: {
				organizationId: "org-1",
				enabled: true,
				userId: { notIn: ["user-1"] },
			},
			data: { enabled: false },
		});
		expect(mockDb.tgemAccessAuditEvent.create).toHaveBeenCalledWith(
			expect.objectContaining({
				data: expect.objectContaining({
					payload: expect.objectContaining({
						previousRecipients,
						nextRecipients: [previousRecipients[0]],
					}),
				}),
			}),
		);
	});
	it("can remove the final recipient while preserving the saved delivery history", async () => {
		expect(
			await saveSettings({ settings, expectedRevision: 0, recipients: [] }),
		).toMatchObject({ ok: true });
		expect(
			mockDb.tgemApprovalNotificationRecipientSettings.updateMany,
		).toHaveBeenCalledWith({
			where: { organizationId: "org-1", enabled: true, userId: { notIn: [] } },
			data: { enabled: false },
		});
		expect(
			mockDb.tgemApprovalNotificationRecipientSettings.createMany,
		).not.toHaveBeenCalled();
	});
	it("keeps existing recipients when a settings-only save omits the list", async () => {
		expect(await saveSettings({ settings, expectedRevision: 0 })).toMatchObject(
			{ ok: true },
		);
		expect(
			mockDb.tgemApprovalNotificationRecipientSettings.updateMany,
		).not.toHaveBeenCalled();
		expect(
			mockDb.tgemApprovalNotificationRecipientSettings.findMany,
		).not.toHaveBeenCalled();
	});
	it.each([
		{ recipients: [{ userId: "user-1", enabled: true, email: "" }] },
		{ recipients: [{ userId: "user-1", enabled: true, email: "bad-email" }] },
		{
			recipients: [
				{ userId: "user-1", enabled: true, email: "a@example.com" },
				{ userId: "user-1", enabled: false, email: "" },
			],
		},
	])("rejects invalid or duplicate recipients", async ({ recipients }) => {
		expect(
			await saveSettings({ settings, expectedRevision: 0, recipients }),
		).toEqual({ ok: false, error: "invalid_input" });
		expect(mockDb.$transaction).not.toHaveBeenCalled();
	});
	it("allows an organization administrator to restart queued workflows in their own organization", async () => {
		mockResume.mockResolvedValue({ started: 2, failed: 0 });
		expect(await retryTgemApprovalNotifications("org-1")).toEqual({
			ok: true,
			started: 2,
			failed: 0,
		});
		expect(await retryTgemApprovalNotifications("other-org")).toEqual({
			ok: false,
			error: "access_denied",
		});
		expect(mockResume).toHaveBeenCalledTimes(1);
	});
	it.each(["basic member", "project administrator"])(
		"allows %s to read but not edit organization settings",
		async (role) => {
			mockAccess.mockResolvedValue({
				organizationPermissions: new Set(
					role === "basic member" ? ["invoice.view"] : [],
				),
				sitePermissions: new Map([
					["site-1", new Set(TGEM_ADMINISTRATOR_PERMISSIONS)],
				]),
			});
			expect((await getTgemNotificationSettings()).canManage).toBe(false);
			expect(mockDb.user.findMany).not.toHaveBeenCalled();
			expect(await saveSettings({ settings, expectedRevision: 0 })).toEqual({
				ok: false,
				error: "access_denied",
			});
			expect(
				mockDb.tgemApprovalNotificationSettings.create,
			).not.toHaveBeenCalled();
		},
	);
	it("rechecks permissions when an administrator loses access before saving", async () => {
		await getTgemNotificationSettings();
		mockAccess.mockResolvedValue(null);
		expect(await saveSettings({ settings, expectedRevision: 0 })).toEqual({
			ok: false,
			error: "access_denied",
		});
	});
	it.each(["inactive", "other flow"])("rejects %s accounts", async (reason) => {
		if (reason === "inactive") mockDb.user.findFirst.mockResolvedValue(null);
		else mockFlow.mockResolvedValue("default-construction");
		expect(await saveSettings({ settings, expectedRevision: 0 })).toEqual({
			ok: false,
			error: "access_denied",
		});
		expect(
			mockDb.tgemApprovalNotificationSettings.create,
		).not.toHaveBeenCalled();
	});
	it("rejects a client-supplied organization override", async () => {
		expect(
			await saveSettings({
				settings,
				expectedRevision: 0,
				...{ organizationId: "other-org" },
			}),
		).toEqual({ ok: false, error: "invalid_input" });
		expect(mockDb.$transaction).not.toHaveBeenCalled();
	});
	it("rejects a stale form after the user's active organization changes", async () => {
		mockDb.user.findFirst.mockResolvedValue({ organizationId: "org-2" });
		expect(await saveSettings({ settings, expectedRevision: 0 })).toEqual({
			ok: false,
			error: "access_denied",
		});
		expect(mockDb.$transaction).not.toHaveBeenCalled();
	});
	it.each([
		{ weekdays: [] },
		{ weekdays: [0] },
		{ startTime: "18:00", endTime: "09:00" },
		{ startTime: "9:00" },
		{ endTime: "24:00" },
		{ recipientHourlyLimit: 21 },
		{ recipientHourlyLimit: 10, recipientDailyLimit: 5 },
		{ organizationDailyLimit: 201 },
	])("rejects invalid rules: %j", async (invalid) => {
		expect(
			await saveSettings({
				settings: { ...settings, ...invalid },
				expectedRevision: 0,
			}),
		).toEqual({ ok: false, error: "invalid_input" });
		expect(mockDb.$transaction).not.toHaveBeenCalled();
	});
	it("uses an optimistic revision when updating and pauses the existing queue without touching sent jobs", async () => {
		mockDb.tgemApprovalNotificationSettings.findUnique.mockResolvedValue({
			...settings,
			revision: 2,
		});
		const disabled = { ...settings, enabled: false };
		expect(
			await saveSettings({
				settings: disabled,
				expectedRevision: 2,
			}),
		).toMatchObject({ ok: true, revision: 3 });
		expect(
			mockDb.tgemApprovalNotificationSettings.updateMany,
		).toHaveBeenCalledWith(
			expect.objectContaining({
				where: { organizationId: "org-1", revision: 2 },
				data: expect.objectContaining({
					enabled: false,
					revision: { increment: 1 },
				}),
			}),
		);
		expect(
			mockDb.tgemApprovalNotification.updateMany.mock.calls[0][0].where.status,
		).toBe("pending");
	});
	it.each(["stale revision", "concurrent update", "concurrent create"])(
		"does not overwrite a %s",
		async (reason) => {
			if (reason !== "concurrent create")
				mockDb.tgemApprovalNotificationSettings.findUnique.mockResolvedValue({
					...settings,
					revision: reason === "stale revision" ? 2 : 1,
				});
			if (reason === "concurrent update")
				mockDb.tgemApprovalNotificationSettings.updateMany.mockResolvedValue({
					count: 0,
				});
			if (reason === "concurrent create")
				mockDb.tgemApprovalNotificationSettings.create.mockRejectedValue({
					code: "P2002",
				});
			expect(
				await saveSettings({
					settings,
					expectedRevision: reason === "concurrent create" ? 0 : 1,
				}),
			).toEqual({ ok: false, error: "conflict" });
			expect(mockDb.tgemAccessAuditEvent.create).not.toHaveBeenCalled();
			expect(mockDb.tgemApprovalNotification.updateMany).not.toHaveBeenCalled();
		},
	);
});
