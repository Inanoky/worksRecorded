const mockDb = {
	flowAssignment: { findUnique: jest.fn() },
	site: { findMany: jest.fn() },
	sbStommeProjectMember: { findMany: jest.fn() },
	workers: { findFirst: jest.fn() },
};
const mockSend = jest.fn();
const mockMenu = jest.fn();
const mockDarbinieksMenu = jest.fn();

jest.mock("@/lib/utils/db", () => ({ prisma: mockDb }));
jest.mock("@/lib/utils/whatsapp-helpers/shared/projectSelector", () => ({
	handleProjectSelector: jest.fn(),
}));
jest.mock("@/lib/utils/whatsapp-helpers/shared/sender", () => ({
	sendMessage: (...args: unknown[]) => mockSend(...args),
}));
jest.mock("./worker-menu", () => ({
	handleWorkerMenuAction: (...args: unknown[]) => mockMenu(...args),
	sendDarbinieksMenu: (...args: unknown[]) => mockDarbinieksMenu(...args),
	sendWorkerMenu: jest.fn().mockResolvedValue(undefined),
	sendManagerInspectionMenu: jest.fn(),
	sendInspectionForm: jest.fn(),
}));
jest.mock("./inspection-session", () => ({
	getInspectionFormConfig: () => null,
}));

import { handleSbStommeWhatsapp } from "./backend";
import { workerText } from "./whatsapp-language";

const organizationId = "myorg";
const args = {
	principal: { kind: "worker", id: "worker" } as const,
	organizationId,
	recipient: "37120000001",
	workerAction: { kind: "menu" } as const,
};

beforeEach(() => {
	jest.clearAllMocks();
	mockDb.flowAssignment.findUnique.mockResolvedValue({
		organizationId,
		enabled: true,
		flowModuleKey: "sbstomme-construction",
	});
	mockDb.workers.findFirst.mockResolvedValue({ whatsappLanguage: "ru" });
});

it.each([true, false])(
	"uses the worker's communication language with or without a default site (unified menu available: %s)",
	async (unifiedMenuAvailable) => {
		mockDarbinieksMenu.mockResolvedValue(unifiedMenuAvailable);
		mockDb.site.findMany.mockResolvedValue([
			{ id: "first", name: "Pirmais" },
			{ id: "second", name: "Otrais" },
		]);
		for (const siteId of [null, "first", "second"]) {
			await handleSbStommeWhatsapp({ ...args, siteId });
			expect(mockDarbinieksMenu).toHaveBeenLastCalledWith(args.recipient, {
				organizationId,
				workerId: args.principal.id,
				language: "ru",
			});
			if (!unifiedMenuAvailable) {
				expect(mockMenu).toHaveBeenLastCalledWith(
					args.recipient,
					expect.objectContaining({
						language: "ru",
						projects: [
							{ id: "first", name: "Pirmais", language: "ru" },
							{ id: "second", name: "Otrais", language: "ru" },
						],
					}),
					args.workerAction,
				);
			}
		}
		if (unifiedMenuAvailable) expect(mockMenu).not.toHaveBeenCalled();
		expect(mockDarbinieksMenu).toHaveBeenCalledTimes(3);
		expect(mockDb.sbStommeProjectMember.findMany).not.toHaveBeenCalled();
	},
);

it("uses the worker's selected language if their organization has no projects", async () => {
	mockDb.site.findMany.mockResolvedValue([]);
	mockDb.workers.findFirst.mockResolvedValue({ whatsappLanguage: "en" });
	await handleSbStommeWhatsapp({ ...args, siteId: null });
	expect(mockSend).toHaveBeenCalledWith(
		args.recipient,
		workerText("en", "accessRevoked"),
	);
	expect(mockDb.workers.findFirst).toHaveBeenCalledWith({
		where: {
			id: "worker",
			OR: [{ organizationId }, { organizationId: null, Site: { organizationId } }],
		},
		select: { whatsappLanguage: true },
	});
	expect(mockMenu).not.toHaveBeenCalled();
	expect(mockDarbinieksMenu).not.toHaveBeenCalled();
});
