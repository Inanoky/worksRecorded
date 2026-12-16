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

it("keeps the TGEM flow override without loading production configuration", async () => {
	await expect(
		resolveFlowModuleKeyForRuntime({
			organizationId: TGEM_ORGANIZATION_ID,
			siteId: "site",
		}),
	).resolves.toBe("tgem-invoice-approval");

	expect(mockLoadResolutionData).not.toHaveBeenCalled();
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

describe("SB Stomme pilot", () => {
	const pilot = {
		enabled: true,
		organizationId: DEIVIDS_ORGANIZATION_ID,
		flowModuleKey: "sbstomme-construction",
		defaultConstructionProfile: "auto:pilot",
	};

	it.each([
		[DEIVIDS_ORGANIZATION_ID, "pilot", "sbstomme-construction"],
		[DEIVIDS_ORGANIZATION_ID, "other", "default-construction"],
		["other", "pilot", "default-construction"],
		[DEIVIDS_ORGANIZATION_ID, undefined, "default-construction"],
	])("scopes %s / %s to %s", async (organizationId, siteId, flow) => {
		mockLoadResolutionData.mockResolvedValue({
			assignment: pilot,
			configs: [],
		});
		await expect(
			resolveFlowModuleKeyForRuntime({ organizationId, siteId }),
		).resolves.toBe(flow);
	});

	it.each([
		["auto:pilot", "pilot", true],
		["auto:pilot", "another-project", false],
		["auto:pilot,pilot-b", "pilot-b", true],
		["auto:pilot,pilot-b", "another-project", false],
		["default:pilot", "new-project", false],
		["auto:", "another-project", false],
		["default:", "another-project", false],
	])(
		"shows the organization diary for %s / %s",
		async (profile, siteId, sbStommePilot) => {
			mockLoadResolutionData.mockResolvedValue({
				assignment: { ...pilot, defaultConstructionProfile: profile },
				configs: [],
			});
			await expect(
				resolveProjectUiFlow({
					organizationId: DEIVIDS_ORGANIZATION_ID,
					siteId,
				}),
			).resolves.toEqual({
				flowModuleKey: "sbstomme-construction",
				sbStommePilot,
			});
			expect(mockResolveProductionConfig).not.toHaveBeenCalled();
		},
	);

	it.each([
		[{ ...pilot, enabled: false }, DEIVIDS_ORGANIZATION_ID],
		[pilot, "other-organization"],
		[null, DEIVIDS_ORGANIZATION_ID],
	])(
		"keeps the normal project UI without an enabled matching assignment",
		async (assignment, organizationId) => {
			mockLoadResolutionData.mockResolvedValue({ assignment, configs: [] });
			await expect(
				resolveProjectUiFlow({
					organizationId,
					siteId: "another-project",
				}),
			).resolves.toEqual({
				flowModuleKey: "default-construction",
				sbStommePilot: false,
			});
		},
	);

	it.each([
		{ enabled: false },
		{ defaultConstructionProfile: null },
		{ defaultConstructionProfile: "auto:" },
		{ defaultConstructionProfile: "default:" },
		{ defaultConstructionProfile: "all" },
	])("requires an explicit enabled scope", async (override) => {
		mockLoadResolutionData.mockResolvedValue({
			assignment: { ...pilot, ...override },
			configs: [],
		});
		await expect(
			resolveFlowModuleKeyForRuntime({
				organizationId: DEIVIDS_ORGANIZATION_ID,
				siteId: "pilot",
			}),
		).resolves.toBe("default-construction");
	});

	it("preserves previous automatic production resolution on sibling projects", async () => {
		mockLoadResolutionData.mockResolvedValue({
			assignment: {
				...pilot,
				defaultConstructionProfile: "auto:pilot,pilot-b",
			},
			configs: [],
		});
		mockResolveProductionConfig.mockResolvedValue({
			flowModuleKey: "ztc-production",
		});
		await expect(
			resolveFlowModuleKeyForRuntime({
				organizationId: DEIVIDS_ORGANIZATION_ID,
				siteId: "pilot-b",
			}),
		).resolves.toBe("sbstomme-construction");
		await expect(
			resolveFlowModuleKeyForRuntime({
				organizationId: DEIVIDS_ORGANIZATION_ID,
				siteId: "sibling",
			}),
		).resolves.toBe("ztc-production");
		mockLoadResolutionData.mockResolvedValue({
			assignment: { ...pilot, defaultConstructionProfile: "default:pilot" },
			configs: [],
		});
		await expect(
			resolveFlowModuleKeyForRuntime({
				organizationId: DEIVIDS_ORGANIZATION_ID,
				siteId: "sibling",
			}),
		).resolves.toBe("default-construction");
	});

	it("does not activate the pilot through a production override", async () => {
		mockResolveProductionConfig.mockResolvedValue({
			flowModuleKey: "sbstomme-construction",
		});
		await expect(
			resolveFlowModuleKeyForRuntime({
				organizationId: DEIVIDS_ORGANIZATION_ID,
				siteId: "pilot",
			}),
		).resolves.toBe("default-construction");
	});
});

it("ignores an otherwise valid SB Stomme assignment stored for another organization", async () => {
	mockLoadResolutionData.mockResolvedValue({
		assignment: {
			organizationId: "other",
			enabled: true,
			flowModuleKey: "sbstomme-construction",
			defaultConstructionProfile: "auto:pilot",
		},
		configs: [],
	});
	await expect(
		resolveFlowModuleKeyForRuntime({
			organizationId: "other",
			siteId: "pilot",
		}),
	).resolves.toBe("default-construction");
});
