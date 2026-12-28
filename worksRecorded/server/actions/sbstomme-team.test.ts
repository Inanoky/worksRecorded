import { SB_STOMME_ORGANIZATION_ID as organizationId } from "@/flows/default-construction/sb-stomme-inline-plan/model";
import type {
	Contact,
	Target,
} from "@/flows/sbstomme-construction/organization-team";
import { getOrganizationIdByUserId } from "@/server/actions/shared-actions";
import {
	createOrganizationWorker,
	editUserData,
	getSbTeamProjects,
	runSbTeamAction,
	saveSbTeamContact,
	saveSbTeamReminder,
	updateWorkerOrganizationSettings,
} from "./settings-actions";

const mockProjects = jest.fn();
jest.mock("@/flows/sbstomme-construction/access", () => ({
	listSbStommeManagerProjects: (...args: unknown[]) => mockProjects(...args),
}));
const mockSend = jest.fn();
const mockManual = jest.fn();
const mockDb = {
	user: {
		findFirst: jest.fn(),
		findUnique: jest.fn(),
		findMany: jest.fn(),
		create: jest.fn(),
		update: jest.fn(),
		updateMany: jest.fn(),
		deleteMany: jest.fn(),
		delete: jest.fn(),
	},
	workers: {
		findFirst: jest.fn(),
		findMany: jest.fn(),
		create: jest.fn(),
		update: jest.fn(),
		updateMany: jest.fn(),
	},
	whatsAppIdentity: { updateMany: jest.fn() },
	$transaction: jest.fn(),
};
jest.mock("@/lib/utils/db", () => ({
	get prisma() {
		return mockDb;
	},
}));
jest.mock("@/lib/utils/requireUser", () => ({
	requireUser: async () => ({ id: "viewer" }),
}));
jest.mock("@/server/actions/shared-actions", () => ({
	getOrganizationIdByUserId: jest.fn(),
}));
jest.mock("@/lib/production-flow/runtime-server", () => ({
	isZtcProductionFlowRuntime: jest.fn(),
}));
jest.mock("@/lib/whatsapp-reminders/engine", () => ({
	sendManualWhatsappReminder: (target: Target) => mockManual(target),
}));
jest.mock("resend", () => ({
	Resend: jest.fn(() => ({
		emails: { send: (payload: unknown) => mockSend(payload) },
	})),
}));
jest.mock("@/components/email/InvitationEmail", () => ({
	InvitationEmail: jest.fn(),
}));

const worker: Contact = {
	firstName: "Jānis",
	lastName: "Ozols",
	phone: "2000 0001",
	role: "worker",
	whatsappLanguage: "ru",
};
const manager: Contact = {
	...worker,
	role: "project manager",
	whatsappLanguage: undefined,
};
const employee: Target = { kind: "worker", id: "employee" };
const account: Target = { kind: "user", id: "account" };
const employeeScope = {
	OR: [{ organizationId }, { organizationId: null, Site: { organizationId } }],
};
beforeEach(() => {
	jest.resetAllMocks();
	mockDb.$transaction.mockImplementation(async (fn) => fn(mockDb));
	mockDb.user.findFirst.mockImplementation(async ({ where }) =>
		where.email
			? null
			: { id: where.id, status: "active", phone: "37120000005" },
	);
	mockDb.user.findUnique.mockResolvedValue({ organizationId });
	mockDb.user.findMany.mockResolvedValue([]);
	mockDb.workers.findMany.mockResolvedValue([]);
	mockDb.workers.findFirst.mockResolvedValue({
		id: employee.id,
		phone: "37120000006",
	});
	mockDb.user.create.mockResolvedValue({ id: "pending" });
	mockDb.workers.create.mockResolvedValue({ id: "new" });
	mockDb.workers.updateMany.mockResolvedValue({ count: 1 });
	mockDb.user.updateMany.mockResolvedValue({ count: 1 });
	mockSend.mockResolvedValue({ data: { id: "delivered" }, error: null });
	jest.mocked(getOrganizationIdByUserId).mockResolvedValue(organizationId);
});

it.each(["+371 2000 0001", "00371-2000-0001", "37120000001", "20000001"])(
	"detects existing managers when adding or editing a worker with %s",
	async (phone) => {
		mockDb.user.findMany.mockResolvedValue([{ id: employee.id, phone }]);
		for (const target of [undefined, employee]) {
			await expect(saveSbTeamContact(worker, target)).resolves.toEqual({
				ok: false,
				error: "duplicate",
			});
		}
		expect(mockDb.user.findMany).toHaveBeenCalledWith(
			expect.objectContaining({ where: { organizationId } }),
		);
		expect(mockDb.workers.findMany).toHaveBeenCalledWith(
			expect.objectContaining({ where: employeeScope }),
		);
		expect(mockDb.workers.create).not.toHaveBeenCalled();
		expect(mockDb.workers.update).not.toHaveBeenCalled();
		expect(mockDb.whatsAppIdentity.updateMany).not.toHaveBeenCalled();
	},
);

it("reserves no phone and sends no invite when an employee or another manager already has the number", async () => {
	mockDb.workers.findMany.mockResolvedValue([
		{ id: "other", phone: "37120000001" },
	]);
	await expect(
		saveSbTeamContact(manager, undefined, "test@example.com"),
	).resolves.toMatchObject({ error: "duplicate" });
	await expect(saveSbTeamContact(manager, account)).resolves.toMatchObject({
		error: "duplicate",
	});
	mockDb.workers.findMany.mockResolvedValue([]);
	mockDb.user.findMany.mockResolvedValue([
		{ id: "other", phone: "37120000001" },
	]);
	await expect(saveSbTeamContact(manager, account)).resolves.toMatchObject({
		error: "duplicate",
	});
	expect(mockDb.user.create).not.toHaveBeenCalled();
	expect(mockDb.user.update).not.toHaveBeenCalled();
	expect(mockSend).not.toHaveBeenCalled();
});

it("rechecks a racing submission after a serializable conflict", async () => {
	mockDb.$transaction.mockImplementationOnce(async (fn) => {
		await fn(mockDb);
		mockDb.workers.findMany.mockResolvedValue([
			{ id: "winner", phone: "+37120000001" },
		]);
		throw { code: "P2034" };
	});
	await expect(
		saveSbTeamContact(manager, undefined, "test@example.com"),
	).resolves.toEqual({ ok: false, error: "duplicate" });
	expect(mockDb.$transaction).toHaveBeenCalledTimes(2);
	expect(mockDb.$transaction).toHaveBeenCalledWith(expect.any(Function), {
		isolationLevel: "Serializable",
	});
	expect(mockSend).not.toHaveBeenCalled();
});

it("keeps historical duplicates editable, leaves project assignments alone and releases only changed WhatsApp links", async () => {
	mockDb.workers.findMany.mockResolvedValue([
		{ id: "other", phone: "37120000006" },
	]);
	await expect(
		saveSbTeamContact({ ...worker, phone: "+371 2000 0006" }, employee),
	).resolves.toMatchObject({ ok: true });
	const request = mockDb.workers.update.mock.calls[0][0];
	expect(request.where).toEqual({ id: employee.id, ...employeeScope });
	expect(request.data).toEqual({
		name: "Jānis",
		surname: "Ozols",
		role: null,
		whatsappLanguage: "ru",
	});
	expect(mockDb.whatsAppIdentity.updateMany).not.toHaveBeenCalled();
	await expect(
		saveSbTeamContact({ ...worker, phone: "" }, employee),
	).resolves.toMatchObject({ ok: true });
	expect(mockDb.workers.update.mock.lastCall?.[0].data.phone).toBeNull();
	expect(mockDb.whatsAppIdentity.updateMany).toHaveBeenCalledWith({
		where: { workerId: employee.id },
		data: { workerId: null },
	});
	await expect(saveSbTeamContact(manager, account)).resolves.toMatchObject({
		ok: true,
	});
	expect(mockDb.user.update).toHaveBeenCalledWith({
		where: { id: account.id, organizationId },
		data: {
			firstName: "Jānis",
			lastName: "Ozols",
			phone: "37120000001",
			role: "project manager",
		},
	});
	expect(mockDb.whatsAppIdentity.updateMany).toHaveBeenCalledWith({
		where: { userId: account.id },
		data: { userId: null },
	});
});

it("uses the worker and invitation paths without creating project grants", async () => {
	await expect(saveSbTeamContact(worker)).resolves.toEqual({
		ok: true,
		id: "new",
	});
	expect(mockDb.workers.create.mock.calls[0][0].data).toEqual({
		organizationId,
		siteId: null,
		name: "Jānis",
		surname: "Ozols",
		role: null,
		whatsappLanguage: "ru",
		phone: "37120000001",
		remindersEnabled: false,
		timezone: "Europe/Riga",
	});
	expect(mockSend).not.toHaveBeenCalled();
	await expect(
		saveSbTeamContact(manager, undefined, "New@Example.com"),
	).resolves.toEqual({ ok: true, id: "pending" });
	expect(mockDb.user.create.mock.calls[0][0].data).toMatchObject({
		organizationId,
		email: "new@example.com",
		status: "pending",
		firstName: "Jānis",
		lastName: "Ozols",
		role: "project manager",
		phone: "37120000001",
	});
	expect(mockSend).toHaveBeenCalledTimes(1);
	expect(mockSend).toHaveBeenCalledWith(
		expect.objectContaining({ to: "new@example.com" }),
	);
});

it("releases a failed invitation only while it is still pending", async () => {
	mockSend.mockResolvedValueOnce({ error: { message: "unavailable" } });
	await expect(
		saveSbTeamContact(manager, undefined, "new@example.com"),
	).resolves.toMatchObject({ error: "delivery" });
	expect(mockDb.user.deleteMany).toHaveBeenCalledWith({
		where: {
			id: "pending",
			organizationId,
			email: "new@example.com",
			status: "pending",
		},
	});
});

it("denies inactive viewers, wrong targets and attempts to turn workers into managers", async () => {
	mockDb.user.findFirst.mockResolvedValueOnce(null);
	await expect(saveSbTeamContact(worker)).rejects.toThrow("Nav piekļuves");
	expect(mockDb.user.findFirst).toHaveBeenCalledWith({
		where: { id: "viewer", organizationId, status: "active" },
		select: { id: true },
	});
	await expect(saveSbTeamContact(manager, employee)).resolves.toMatchObject({
		error: "invalid",
	});
	mockDb.workers.findFirst.mockResolvedValue(null);
	await expect(saveSbTeamContact(worker, employee)).resolves.toMatchObject({
		error: "missing",
	});
	await expect(runSbTeamAction(employee, "send")).rejects.toThrow();
	await expect(
		runSbTeamAction({ kind: "user", id: "viewer" }, "remove"),
	).resolves.toEqual({ ok: false });
	expect(mockDb.user.delete).not.toHaveBeenCalled();
	expect(mockManual).not.toHaveBeenCalled();
});

it("stores reminder changes without touching the contact and refuses to send to a duplicate", async () => {
	const input = {
		remindersEnabled: true,
		reminderTime: "17:30",
		reminderText: " Test ",
	};
	await expect(saveSbTeamReminder(employee, input)).resolves.toEqual({
		ok: true,
	});
	expect(mockDb.workers.updateMany).toHaveBeenCalledWith({
		where: { ...employeeScope, id: employee.id },
		data: {
			remindersEnabled: true,
			reminderTime: new Date("1970-01-01T17:30:00Z"),
			reminderText: "Test",
		},
	});
	mockDb.user.findMany.mockResolvedValue([
		{ id: "other", phone: "+371 2000 0006" },
	]);
	await expect(runSbTeamAction(employee, "send")).rejects.toThrow("numuru");
	expect(mockManual).not.toHaveBeenCalled();
});

it("keeps generic settings endpoints from bypassing the SB STOMME phone check", async () => {
	await expect(
		createOrganizationWorker({
			organizationId,
			name: "Jānis",
			phone: worker.phone,
		}),
	).resolves.toMatchObject({ ok: false });
	await expect(
		updateWorkerOrganizationSettings(employee.id, { phone: worker.phone }),
	).resolves.toMatchObject({ ok: false });
	await expect(
		editUserData(account.id, { phone: worker.phone }),
	).rejects.toThrow("komandas");
	expect(mockDb.user.update).not.toHaveBeenCalled();
	expect(mockDb.workers.create).not.toHaveBeenCalled();
	expect(mockDb.workers.updateMany).not.toHaveBeenCalled();
});

it("leaves an unset account role alone when editing contact details", async () => {
	await expect(
		saveSbTeamContact({ ...manager, role: "unassigned" }, account),
	).resolves.toMatchObject({ ok: true });
	expect(mockDb.user.update.mock.calls[0][0].data).not.toHaveProperty("role");
	await expect(
		saveSbTeamContact(
			{ ...manager, role: "unassigned" },
			undefined,
			"new@example.com",
		),
	).resolves.toMatchObject({ error: "invalid" });
	expect(mockSend).not.toHaveBeenCalled();
});

it("shows only the viewer's accessible project list and never grants project access", async () => {
	mockProjects
		.mockResolvedValueOnce([
			{ id: "a", name: "A" },
			{ id: "b", name: "B" },
		])
		.mockResolvedValueOnce([
			{ id: "b", name: "B" },
			{ id: "c", name: "C" },
		]);
	await expect(getSbTeamProjects(account.id)).resolves.toEqual([
		{ id: "a", name: "A", assigned: false },
		{ id: "b", name: "B", assigned: true },
	]);
	expect(mockProjects.mock.calls.map(([, org, id]) => [org, id])).toEqual([
		[organizationId, "viewer"],
		[organizationId, account.id],
	]);
	expect(mockDb.user.update).not.toHaveBeenCalled();
});

it("rejects manual reminders for pending accounts and invalid numbers", async () => {
	mockDb.user.findFirst
		.mockResolvedValueOnce({ id: "viewer" })
		.mockResolvedValueOnce({ phone: manager.phone, status: "pending" });
	await expect(runSbTeamAction(account, "send")).rejects.toThrow("numuru");
	mockDb.workers.findFirst.mockResolvedValueOnce({ phone: "123" });
	await expect(runSbTeamAction(employee, "send")).rejects.toThrow("numuru");
	expect(mockManual).not.toHaveBeenCalled();
});
