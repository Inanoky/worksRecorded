import { DEFAULT_CONSTRUCTION_SYSTEM_WORKS } from "@/flows/default-construction/lib/site-diary-productivity-settings";
import { approvedActor } from "@/flows/sbstomme-construction/access";
import { isZtcProductionFlowRuntime } from "@/lib/production-flow/runtime-server";
import { prisma } from "@/lib/utils/db";
import { requireUser } from "@/lib/utils/requireUser";
import { orgCheck } from "@/server/actions/shared-actions";
import {
	getDefaultConstructionSiteDiaryOptions,
	saveDefaultConstructionSiteDiaryOptions,
} from "./site-diary-options-actions";

jest.mock("next/cache", () => ({ revalidatePath: jest.fn() }));
jest.mock("@/lib/utils/db", () => ({
	prisma: { site: { findUnique: jest.fn(), update: jest.fn() } },
}));
jest.mock("@/lib/utils/requireUser", () => ({ requireUser: jest.fn() }));
jest.mock("@/server/actions/shared-actions", () => ({ orgCheck: jest.fn() }));
jest.mock("@/flows/sbstomme-construction/access", () => ({ approvedActor: jest.fn() }));
jest.mock("@/lib/production-flow/runtime-server", () => ({
	isZtcProductionFlowRuntime: jest.fn(),
}));

const originalClone = global.structuredClone;
beforeAll(() => {
	global.structuredClone = (value) => JSON.parse(JSON.stringify(value));
});
afterAll(() => {
	global.structuredClone = originalClone;
});

beforeEach(() => {
	jest.resetAllMocks();
	jest.mocked(requireUser).mockResolvedValue({ id: "user" } as never);
	jest.mocked(orgCheck).mockResolvedValue({ organizationId: "org" } as never);
});

it("refuses production settings without reading or writing construction configuration", async () => {
	jest.mocked(isZtcProductionFlowRuntime).mockResolvedValue(true);
	await expect(
		getDefaultConstructionSiteDiaryOptions("ztc-site"),
	).rejects.toThrow("Production settings");
	await expect(
		saveDefaultConstructionSiteDiaryOptions({
			siteId: "ztc-site",
			locations: [],
			works: [],
		}),
	).rejects.toThrow("Production settings");
	expect(prisma.site.findUnique).not.toHaveBeenCalled();
	expect(prisma.site.update).not.toHaveBeenCalled();
});

it("preserves construction settings access", async () => {
	jest.mocked(isZtcProductionFlowRuntime).mockResolvedValue(false);
	jest
		.mocked(prisma.site.findUnique)
		.mockResolvedValue({ siteDiaryRecordsMap: null } as never);
	await expect(
		getDefaultConstructionSiteDiaryOptions("limeni-site"),
	).resolves.toBeDefined();
	expect(prisma.site.findUnique).toHaveBeenCalledWith({
		where: { id: "limeni-site" },
		select: { siteDiaryRecordsMap: true },
	});
});

it("rejects denied project access before flow resolution", async () => {
	jest.mocked(orgCheck).mockResolvedValue(false as never);
	await expect(getDefaultConstructionSiteDiaryOptions("site")).rejects.toThrow(
		"Project access denied",
	);
	expect(isZtcProductionFlowRuntime).not.toHaveBeenCalled();
});

it("keeps SB Stomme planning blank until it is saved and separate from the work's existing cost rate", async () => {
	const siteId = "myorg-project";
	jest.mocked(approvedActor).mockResolvedValue({
		organizationId: "org",
		actor: { role: "foreman", siteId, userId: "user" },
	});
	jest.mocked(prisma.site.findUnique).mockResolvedValue({ siteDiaryRecordsMap: null } as never);
	const authorizedOptions = { sbStommePlanning: true };
	await expect(getDefaultConstructionSiteDiaryOptions(siteId, authorizedOptions)).resolves.toMatchObject({ sbStommeWorkPlans: {} });
	const plan = { laborNormHoursPerUnit: 0.75, hourlyCost: 21.5 };
	const baseWork = { work: "1 Betonēšana", unit: "m3", laborNormHoursPerUnit: null, hourlyCost: 18 };
	const result = await saveDefaultConstructionSiteDiaryOptions({
		siteId,
		locations: ["1. stāvs"],
		works: [
			{ ...baseWork, sbStommePlan: plan },
			...DEFAULT_CONSTRUCTION_SYSTEM_WORKS.map((work) => ({ work, unit: "", laborNormHoursPerUnit: null })),
		],
		...authorizedOptions,
	});
	expect(result.sbStommeWorkPlans).toEqual({ "1 betonēšana": plan });
	expect(result.productivity.works).toContainEqual(expect.objectContaining(baseWork));
	const saved = jest.mocked(prisma.site.update).mock.calls[0][0].data.siteDiaryRecordsMap;
	jest.mocked(prisma.site.findUnique).mockResolvedValue({ siteDiaryRecordsMap: saved } as never);
	await expect(getDefaultConstructionSiteDiaryOptions(siteId, authorizedOptions)).resolves.toMatchObject({ sbStommeWorkPlans: { "1 betonēšana": plan } });
	await expect(getDefaultConstructionSiteDiaryOptions(siteId)).resolves.not.toHaveProperty("sbStommeWorkPlans");
});

it("denies SB Stomme planning writes without an approved project role", async () => {
	jest.mocked(approvedActor).mockResolvedValue(null);
	await expect(saveDefaultConstructionSiteDiaryOptions({
		siteId: "ordinary-project",
		locations: [],
		works: [],
		sbStommePlanning: true,
	})).rejects.toThrow("Nav piekļuves projektam.");
	expect(prisma.site.update).not.toHaveBeenCalled();
});
