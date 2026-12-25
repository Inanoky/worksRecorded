import { prisma } from "@/lib/utils/db";
import { resolveFlowModuleKeyForRuntime } from "./resolve-flow-module-server";
import { resolveWorkerFlowRuntime } from "./worker-runtime-server";

jest.mock("@/lib/utils/db", () => ({
	prisma: {
		site: { findUnique: jest.fn() },
		flowAssignment: { findUnique: jest.fn() },
	},
}));
jest.mock("@/lib/production-flow/config-server", () => ({
	resolveProductionFlowConfigForRuntime: jest.fn().mockResolvedValue(null),
}));
jest.mock("./registry", () => ({ getFlowModuleByKey: jest.fn() }));
jest.mock("./resolve-flow-module-server", () => ({
	resolveFlowModuleKeyForRuntime: jest.fn(),
}));

const organizationId = "sb-org";

beforeEach(() => {
	jest.clearAllMocks();
	jest.mocked(prisma.site.findUnique).mockResolvedValue({ organizationId } as never);
	jest.mocked(prisma.flowAssignment.findUnique).mockResolvedValue({
		organizationId,
		flowModuleKey: "sbstomme-construction",
		enabled: true,
	} as never);
	jest.mocked(resolveFlowModuleKeyForRuntime).mockResolvedValue("default-construction");
});

it("routes a worker with an organization and no project to SB Stomme", async () => {
	jest.mocked(resolveFlowModuleKeyForRuntime).mockResolvedValueOnce("sbstomme-construction");
	await expect(resolveWorkerFlowRuntime({ organizationId, siteId: null })).resolves.toMatchObject({
		organizationId,
		flowModuleKey: "sbstomme-construction",
		productionConfig: null,
	});
	expect(prisma.site.findUnique).not.toHaveBeenCalled();
});

it("recognizes the organization of a legacy worker stored on a single SB Stomme project", async () => {
	await expect(resolveWorkerFlowRuntime({ organizationId: null, siteId: "old-site" })).resolves.toMatchObject({
		organizationId,
		flowModuleKey: "sbstomme-construction",
		productionConfig: null,
	});
	expect(prisma.site.findUnique).toHaveBeenCalledWith({
		where: { id: "old-site" },
		select: { organizationId: true },
	});
});

it("does not reinterpret project assignments for workers outside SB Stomme", async () => {
	jest.mocked(prisma.flowAssignment.findUnique).mockResolvedValueOnce(null);
	await expect(resolveWorkerFlowRuntime({ organizationId: null, siteId: "other-site" })).resolves.toMatchObject({
		organizationId: null,
		flowModuleKey: "default-construction",
	});
	expect(resolveFlowModuleKeyForRuntime).toHaveBeenCalledWith({ organizationId: null, siteId: "other-site" });
});
