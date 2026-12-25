const mockDb = {
	site: { findMany: jest.fn(), findFirst: jest.fn() },
	flowAssignment: { findUnique: jest.fn() },
	workers: {
		findMany: jest.fn(),
		create: jest.fn(),
		updateMany: jest.fn(),
	},
};

jest.mock("@/lib/utils/db", () => ({ prisma: mockDb }));
jest.mock("@/lib/utils/requireUser", () => ({
	requireUser: async () => ({ id: "manager" }),
}));
jest.mock("@/server/actions/shared-actions", () => ({
	getOrganizationIdByUserId: jest.fn(),
	orgCheck: jest.fn(),
}));
jest.mock("@/lib/whatsapp-reminders/engine", () => ({
	sendManualWhatsappReminder: jest.fn(),
}));
jest.mock("@/lib/production-flow/runtime-server", () => ({
	isZtcProductionFlowRuntime: jest.fn(),
}));
jest.mock("resend", () => ({ Resend: jest.fn(() => ({})) }));

import { getOrganizationIdByUserId } from "@/server/actions/shared-actions";
import {
	createOrganizationWorker,
	getOrganizationWorkers,
	updateWorkerOrganizationSettings,
} from "./settings-actions";

const organizationId = "myorg";
const workerScope = {
	OR: [{ organizationId }, { organizationId: null, Site: { organizationId } }],
};

beforeEach(() => {
	jest.clearAllMocks();
	jest.mocked(getOrganizationIdByUserId).mockResolvedValue(organizationId);
	mockDb.flowAssignment.findUnique.mockResolvedValue(null);
	mockDb.site.findMany.mockResolvedValue([]);
	mockDb.site.findFirst.mockResolvedValue({ id: "project" });
	mockDb.workers.findMany.mockResolvedValue([]);
	mockDb.workers.create.mockResolvedValue({ id: "worker" });
	mockDb.workers.updateMany.mockResolvedValue({ count: 1 });
});

it("creates and edits SB Stomme workers without retaining a default project assignment", async () => {
	mockDb.flowAssignment.findUnique.mockResolvedValue({
		organizationId,
		flowModuleKey: "sbstomme-construction",
		enabled: true,
	});
	await expect(createOrganizationWorker({
		organizationId,
		name: "Jānis",
		siteId: "stale-project",
	})).resolves.toMatchObject({ ok: true });
	expect(mockDb.workers.create).toHaveBeenCalledWith(expect.objectContaining({
		data: expect.objectContaining({ organizationId, siteId: null }),
	}));
	await expect(updateWorkerOrganizationSettings("worker", { whatsappLanguage: "en" }))
		.resolves.toEqual({ ok: true });
	expect(mockDb.workers.updateMany).toHaveBeenCalledWith({
		where: { id: "worker", ...workerScope },
		data: expect.objectContaining({ organizationId, siteId: null, whatsappLanguage: "en" }),
	});
	expect(mockDb.site.findFirst).not.toHaveBeenCalled();
});

it("keeps validating and storing project assignments for other organizations", async () => {
	mockDb.site.findFirst.mockResolvedValueOnce(null);
	await expect(updateWorkerOrganizationSettings("worker", { siteId: "foreign-project" }))
		.resolves.toEqual({ ok: false });
	expect(mockDb.workers.updateMany).not.toHaveBeenCalled();
	await expect(updateWorkerOrganizationSettings("worker", { siteId: "project" }))
		.resolves.toEqual({ ok: true });
	expect(mockDb.workers.updateMany).toHaveBeenCalledWith({
		where: { id: "worker", ...workerScope },
		data: expect.objectContaining({ siteId: "project" }),
	});
});

it("creates a worker with their communication language before any project is assigned", async () => {
	await expect(
		createOrganizationWorker({
			organizationId,
			name: "Jānis",
			surname: "Bērziņš",
			whatsappLanguage: "ru",
		}),
	).resolves.toMatchObject({ ok: true, id: "worker" });
	expect(mockDb.workers.create).toHaveBeenCalledWith(
		expect.objectContaining({
			data: expect.objectContaining({
				organizationId,
				siteId: null,
				whatsappLanguage: "ru",
			}),
		}),
	);
});

it("reads and updates the language on the worker record within the authenticated organization", async () => {
	const worker = {
		id: "worker",
		name: "Jānis",
		whatsappLanguage: "ru",
		role: null,
	};
	mockDb.workers.findMany.mockResolvedValue([worker]);
	await expect(getOrganizationWorkers(organizationId)).resolves.toMatchObject({
		workers: [worker],
	});
	expect(mockDb.workers.findMany).toHaveBeenCalledWith(
		expect.objectContaining({
			where: workerScope,
			select: expect.objectContaining({ whatsappLanguage: true }),
		}),
	);

	await expect(
		updateWorkerOrganizationSettings("worker", { whatsappLanguage: "en" }),
	).resolves.toEqual({ ok: true });
	expect(mockDb.workers.updateMany).toHaveBeenCalledWith({
		where: { id: "worker", ...workerScope },
		data: expect.objectContaining({ whatsappLanguage: "en" }),
	});
	await updateWorkerOrganizationSettings("worker", { name: "Jānis" });
	expect(mockDb.workers.updateMany).toHaveBeenLastCalledWith({
		where: { id: "worker", ...workerScope },
		data: expect.objectContaining({ name: "Jānis" }),
	});
	expect(
		mockDb.workers.updateMany.mock.calls.at(-1)?.[0].data,
	).not.toHaveProperty("whatsappLanguage");
});

it("rejects an invalid language, a different organization and a worker outside the organization", async () => {
	await expect(
		createOrganizationWorker({
			organizationId,
			name: "Jānis",
			whatsappLanguage: "invalid" as never,
		}),
	).resolves.toMatchObject({ ok: false });
	await expect(
		createOrganizationWorker({
			organizationId: "foreign",
			name: "Jānis",
			whatsappLanguage: "ru",
		}),
	).resolves.toMatchObject({ ok: false });
	expect(mockDb.workers.create).not.toHaveBeenCalled();

	await expect(
		updateWorkerOrganizationSettings("worker", {
			whatsappLanguage: "invalid" as never,
		}),
	).resolves.toMatchObject({ ok: false });
	expect(mockDb.workers.updateMany).not.toHaveBeenCalled();
	mockDb.workers.updateMany.mockResolvedValueOnce({ count: 0 });
	await expect(
		updateWorkerOrganizationSettings("foreign-worker", {
			whatsappLanguage: "ru",
		}),
	).resolves.toMatchObject({ ok: false });
	expect(mockDb.workers.updateMany).toHaveBeenCalledWith({
		where: { id: "foreign-worker", ...workerScope },
		data: expect.objectContaining({ whatsappLanguage: "ru" }),
	});
	await expect(getOrganizationWorkers("foreign")).rejects.toThrow();
});
