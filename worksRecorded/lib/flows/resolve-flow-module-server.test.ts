const mockLoadResolutionData = jest.fn();
const mockResolveProductionConfig = jest.fn();

jest.mock("@/lib/production-flow/config-server", () => ({
	loadProductionFlowResolutionData: (...args: unknown[]) =>
		mockLoadResolutionData(...args),
	resolveProductionFlowConfigForRuntime: (...args: unknown[]) =>
		mockResolveProductionConfig(...args),
}));

import {
	DEIVIDS_ORGANIZATION_ID,
	TGEM_ORGANIZATION_ID,
} from "@/lib/client-flows/constants";
import {
	resolveFlowModuleKeyForRuntime,
	resolveProjectUiFlow,
} from "./resolve-flow-module-server";

beforeEach(() => {
	jest.clearAllMocks();
	mockLoadResolutionData.mockResolvedValue({
		assignment: null,
		configs: [],
	});
	mockResolveProductionConfig.mockResolvedValue(null);
});

it("keeps the TGEM flow override without resolving a production configuration", async () => {
	await expect(
		resolveFlowModuleKeyForRuntime({
			organizationId: TGEM_ORGANIZATION_ID,
			siteId: "site",
		}),
	).resolves.toBe("tgem-invoice-approval");

	expect(mockLoadResolutionData).toHaveBeenCalledWith(TGEM_ORGANIZATION_ID);
	expect(mockResolveProductionConfig).not.toHaveBeenCalled();
});

it("uses an enabled assignment from the single resolution-data load", async () => {
	mockLoadResolutionData.mockResolvedValue({
		assignment: {
			organizationId: "org",
			flowModuleKey: "fima",
			enabled: true,
			createdAt: new Date(),
			updatedAt: new Date(),
		},
		configs: [],
	});

	await expect(
		resolveFlowModuleKeyForRuntime({ organizationId: "org", siteId: "site" }),
	).resolves.toBe("fima");

	expect(mockLoadResolutionData).toHaveBeenCalledTimes(1);
	expect(mockLoadResolutionData).toHaveBeenCalledWith("org");
	expect(mockResolveProductionConfig).not.toHaveBeenCalled();
});

it("reuses loaded assignment and overrides for production fallback resolution", async () => {
	const resolutionData = {
		assignment: null,
		configs: [{ key: "custom-production" }],
	};
	mockLoadResolutionData.mockResolvedValue(resolutionData);
	mockResolveProductionConfig.mockResolvedValue({
		flowModuleKey: "ztc-production",
	});
	const args = { organizationId: "org", siteId: "site" };

	await expect(resolveFlowModuleKeyForRuntime(args)).resolves.toBe(
		"ztc-production",
	);

	expect(mockLoadResolutionData).toHaveBeenCalledTimes(1);
	expect(mockResolveProductionConfig).toHaveBeenCalledWith(
		args,
		resolutionData,
	);
});

it("keeps default construction as the final fallback", async () => {
	await expect(
		resolveFlowModuleKeyForRuntime({ organizationId: "org", siteId: "site" }),
	).resolves.toBe("default-construction");
});

describe("SB Stomme assignment", () => {
	const assignment = {
		enabled: true,
		organizationId: DEIVIDS_ORGANIZATION_ID,
		flowModuleKey: "sbstomme-construction",
	};

	it("uses an active assignment even without a selected project", async () => {
		mockLoadResolutionData.mockResolvedValue({ assignment, configs: [] });
		await expect(
			resolveFlowModuleKeyForRuntime({
				organizationId: DEIVIDS_ORGANIZATION_ID,
			}),
		).resolves.toBe("sbstomme-construction");
		expect(mockResolveProductionConfig).not.toHaveBeenCalled();
	});

	it.each([
		[{ ...assignment, enabled: false }, DEIVIDS_ORGANIZATION_ID],
		[assignment, "other-organization"],
		[null, DEIVIDS_ORGANIZATION_ID],
	])(
		"requires an active matching organization assignment",
		async (row, organizationId) => {
			mockLoadResolutionData.mockResolvedValue({
				assignment: row,
				configs: [],
			});
			await expect(
				resolveProjectUiFlow({
					organizationId,
					siteId: "site",
				}),
			).resolves.toEqual({ flowModuleKey: "default-construction" });
		},
	);

	it("does not enable SB Stomme through a production override", async () => {
		mockResolveProductionConfig.mockResolvedValue({
			flowModuleKey: "sbstomme-construction",
		});
		await expect(
			resolveFlowModuleKeyForRuntime({
				organizationId: DEIVIDS_ORGANIZATION_ID,
				siteId: "site",
			}),
		).resolves.toBe("default-construction");
	});
});

it.each([null, "auto:old-pilot", "default:old-pilot"])(
	"uses the SB Stomme assignment in every project of an assigned organization (%s)",
	async (defaultConstructionProfile) => {
		mockLoadResolutionData.mockResolvedValue({
			assignment: {
				organizationId: "new-organization",
				flowModuleKey: "sbstomme-construction",
				enabled: true,
				defaultConstructionProfile,
			},
			configs: [],
		});
		const context = {
			organizationId: "new-organization",
			siteId: "new-project",
		};
		await expect(resolveFlowModuleKeyForRuntime(context)).resolves.toBe(
			"sbstomme-construction",
		);
		await expect(resolveProjectUiFlow(context)).resolves.toMatchObject({
			flowModuleKey: "sbstomme-construction",
		});
	},
);
