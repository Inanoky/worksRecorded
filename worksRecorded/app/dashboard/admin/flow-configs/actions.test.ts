import { DEIVIDS_ORGANIZATION_ID } from "@/lib/client-flows/constants";

const mockEnsureTgemAccessDefaults = jest.fn();
const mockRemoveTgemUserAccessForOrganization = jest.fn();
const mockPrisma = {
	user: { findFirst: jest.fn(), findUnique: jest.fn(), update: jest.fn() },
	organization: { findUnique: jest.fn() },
	flowAssignment: {
		upsert: jest.fn(),
		findUnique: jest.fn(),
		update: jest.fn(),
	},
	site: { findFirst: jest.fn() },
	sbStommeProjectMember: { upsert: jest.fn() },
	$transaction: jest.fn(),
};

jest.mock("next/cache", () => ({ revalidatePath: jest.fn() }));
jest.mock("next/headers", () => ({ headers: jest.fn() }));
jest.mock("next/navigation", () => ({
	notFound: jest.fn(() => {
		throw new Error("NEXT_NOT_FOUND");
	}),
}));
jest.mock("@/lib/flows/resolve-flow-module-server", () => ({
	resolveFlowModuleKeyForRuntime: async () => "default-construction",
}));
jest.mock("@/lib/flows/registry", () => ({ getFlowModuleByKey: jest.fn() }));
jest.mock("@/lib/tgem-invoice-approval/access", () => ({
	ensureTgemAccessDefaults: (...args: unknown[]) =>
		mockEnsureTgemAccessDefaults(...args),
	removeTgemUserAccessForOrganization: (...args: unknown[]) =>
		mockRemoveTgemUserAccessForOrganization(...args),
}));
jest.mock("@/lib/production-flow/config-server", () => ({
	saveProductionFlowConfigOverride: jest.fn(),
}));
jest.mock("@/lib/utils/db", () => ({
	prisma: mockPrisma,
}));
jest.mock("@/lib/utils/requireUser", () => ({ requireUser: jest.fn() }));

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { getFlowModuleByKey } from "@/lib/flows/registry";
import { prisma } from "@/lib/utils/db";
import { requireUser } from "@/lib/utils/requireUser";
import {
	assignFlowToOrganizationAction,
	switchUserOrganizationAction,
} from "./actions";

describe("switchUserOrganizationAction", () => {
	const userId = "kp_2f5c0987b83a4162ac8819f6339534f8";

	function switchForm() {
		const formData = new FormData();
		formData.set("userId", userId);
		formData.set("organizationId", "new-org");
		return formData;
	}

	beforeEach(() => {
		jest.resetAllMocks();
		mockPrisma.$transaction.mockImplementation(
			(callback: (tx: typeof mockPrisma) => unknown) => callback(mockPrisma),
		);
		mockEnsureTgemAccessDefaults.mockResolvedValue(null);
		mockRemoveTgemUserAccessForOrganization.mockResolvedValue({
			organizationMembershipsRemoved: 0,
			siteMembershipsRemoved: 0,
		});
		jest.mocked(notFound).mockImplementation(() => {
			throw new Error("NEXT_NOT_FOUND");
		});
		jest.mocked(headers).mockResolvedValue({
			get: () => "www.worksrecorded.com",
		} as never);
		jest.mocked(requireUser).mockResolvedValue({ id: userId } as never);
		jest.mocked(prisma.user.findUnique).mockResolvedValue({
			id: userId,
			email: "admin@example.com",
			organizationId: "old-org",
			organization: { name: "Old organization" },
		} as never);
		jest.mocked(prisma.organization.findUnique).mockResolvedValue({
			id: "new-org",
			name: "New organization",
		} as never);
	});

	it("refreshes the dashboard when the signed-in admin changes their own organization", async () => {
		await expect(
			switchUserOrganizationAction(null, switchForm()),
		).resolves.toMatchObject({ ok: true });
		expect(prisma.user.update).toHaveBeenCalledWith({
			where: { id: userId },
			data: {
				organizationId: "new-org",
				lastSelectedSiteIdforWhatsapp: null,
				siteManagerSelectIdforWhatsapp: null,
			},
		});
		expect(mockRemoveTgemUserAccessForOrganization).toHaveBeenCalledWith(
			mockPrisma,
			expect.objectContaining({
				organizationId: "old-org",
				userId,
			}),
		);
		expect(mockEnsureTgemAccessDefaults).toHaveBeenCalledWith(
			mockPrisma,
			expect.objectContaining({
				organizationId: "new-org",
				userIds: [userId],
			}),
		);
		expect(revalidatePath).toHaveBeenCalledWith("/dashboard", "layout");
	});

	it("moves another user without invalidating the signed-in admin's project routes", async () => {
		const selectedUserId = "another-user";
		const form = switchForm();
		form.set("userId", selectedUserId);
		jest.mocked(prisma.user.findUnique).mockResolvedValue({
			id: selectedUserId,
			email: "member@example.com",
			organizationId: "old-org",
			organization: { name: "Old organization" },
		} as never);

		await expect(
			switchUserOrganizationAction(null, form),
		).resolves.toMatchObject({
			ok: true,
		});
		expect(prisma.user.update).toHaveBeenCalledWith(
			expect.objectContaining({ where: { id: selectedUserId } }),
		);
		expect(revalidatePath).not.toHaveBeenCalled();
	});

	function pilotForm() {
		jest
			.mocked(getFlowModuleByKey)
			.mockReturnValue({ key: "sbstomme-construction" } as never);
		const formData = new FormData();
		formData.set("organizationId", DEIVIDS_ORGANIZATION_ID);
		formData.set("flowModuleKey", "sbstomme-construction");
		formData.set("pilotSiteId", "pilot");
		return formData;
	}

	it("starts a single project pilot and grants the active admin project access atomically", async () => {
		mockPrisma.site.findFirst.mockResolvedValue({ name: "Test" });
		await expect(
			assignFlowToOrganizationAction(null, pilotForm()),
		).resolves.toMatchObject({ ok: true });
		expect(mockPrisma.site.findFirst).toHaveBeenCalledWith(
			expect.objectContaining({
				where: {
					id: "pilot",
					organizationId: DEIVIDS_ORGANIZATION_ID,
					organization: { users: { some: { id: userId, status: "active" } } },
				},
			}),
		);
		expect(mockPrisma.flowAssignment.upsert).toHaveBeenCalledWith(
			expect.objectContaining({
				create: {
					organizationId: DEIVIDS_ORGANIZATION_ID,
					flowModuleKey: "sbstomme-construction",
					enabled: true,
					defaultConstructionProfile: "auto:pilot",
				},
			}),
		);
		expect(mockPrisma.sbStommeProjectMember.upsert).toHaveBeenCalledWith(
			expect.objectContaining({
				create: {
					siteId: "pilot",
					userId,
					role: "project_manager",
					approvedAt: expect.any(Date),
					approvedByUserId: userId,
				},
			}),
		);
		expect(mockPrisma.$transaction).toHaveBeenCalledTimes(1);
	});

	it("rejects activation for another organization before assigning the pilot", async () => {
		const formData = pilotForm();
		formData.set("organizationId", "new-org");
		await expect(
			assignFlowToOrganizationAction(null, formData),
		).resolves.toMatchObject({ ok: false });
		expect(mockPrisma.$transaction).not.toHaveBeenCalled();
		expect(mockPrisma.flowAssignment.upsert).not.toHaveBeenCalled();
	});

	it("activates only the chosen MyOrg projects and grants the admin access to each", async () => {
		const form = pilotForm();
		form.append("pilotSiteId", "pilot-b");
		mockPrisma.site.findFirst
			.mockResolvedValueOnce({ name: "MyOrg A" })
			.mockResolvedValueOnce({ name: "MyOrg B" });
		await expect(
			assignFlowToOrganizationAction(null, form),
		).resolves.toMatchObject({ ok: true });
		expect(mockPrisma.flowAssignment.upsert).toHaveBeenCalledWith(
			expect.objectContaining({
				update: expect.objectContaining({
					defaultConstructionProfile: "auto:pilot,pilot-b",
				}),
			}),
		);
		expect(mockPrisma.sbStommeProjectMember.upsert).toHaveBeenCalledTimes(2);
		expect(mockPrisma.sbStommeProjectMember.upsert).toHaveBeenCalledWith(
			expect.objectContaining({
				where: { siteId_userId: { siteId: "pilot-b", userId } },
			}),
		);
	});

	it("assigns the organization diary without activating WhatsApp or creating project roles", async () => {
		const empty = pilotForm();
		empty.delete("pilotSiteId");
		mockPrisma.user.findFirst.mockResolvedValue({ id: userId });
		await expect(
			assignFlowToOrganizationAction(null, empty),
		).resolves.toMatchObject({ ok: true });
		expect(mockPrisma.user.findFirst).toHaveBeenCalledWith({
			where: {
				id: userId,
				organizationId: DEIVIDS_ORGANIZATION_ID,
				status: "active",
			},
			select: { id: true },
		});
		expect(mockPrisma.flowAssignment.upsert).toHaveBeenCalledWith(
			expect.objectContaining({
				create: {
					organizationId: DEIVIDS_ORGANIZATION_ID,
					enabled: true,
					flowModuleKey: "sbstomme-construction",
					defaultConstructionProfile: "auto:",
				},
			}),
		);
		expect(mockPrisma.site.findFirst).not.toHaveBeenCalled();
		expect(mockPrisma.sbStommeProjectMember.upsert).not.toHaveBeenCalled();
	});

	it("rejects a user outside the organization, a foreign site, or overwriting another flow", async () => {
		const empty = pilotForm();
		empty.delete("pilotSiteId");
		mockPrisma.user.findFirst.mockResolvedValue(null);
		await expect(
			assignFlowToOrganizationAction(null, empty),
		).resolves.toMatchObject({ ok: false });
		mockPrisma.site.findFirst
			.mockResolvedValueOnce(null)
			.mockResolvedValueOnce({ name: "Test" });
		await expect(
			assignFlowToOrganizationAction(null, pilotForm()),
		).resolves.toMatchObject({ ok: false });
		mockPrisma.flowAssignment.findUnique.mockResolvedValue({
			flowModuleKey: "ztc-production",
			enabled: true,
		});
		await expect(
			assignFlowToOrganizationAction(null, pilotForm()),
		).resolves.toMatchObject({ ok: false });
		expect(mockPrisma.flowAssignment.upsert).not.toHaveBeenCalled();
		expect(mockPrisma.sbStommeProjectMember.upsert).not.toHaveBeenCalled();
	});

	it.each([
		["auto:pilot", false],
		["default:pilot", true],
		["default:", true],
	])("restores the previous assignment for %s", async (profile, enabled) => {
		const form = pilotForm();
		form.set("flowModuleKey", "default-construction");
		jest
			.mocked(getFlowModuleByKey)
			.mockReturnValue({ key: "default-construction" } as never);
		mockPrisma.flowAssignment.findUnique.mockResolvedValue({
			flowModuleKey: "sbstomme-construction",
			enabled: true,
			defaultConstructionProfile: profile,
		});
		await expect(
			assignFlowToOrganizationAction(null, form),
		).resolves.toMatchObject({ ok: true });
		expect(mockPrisma.flowAssignment.update).toHaveBeenCalledWith({
			where: { organizationId: DEIVIDS_ORGANIZATION_ID },
			data: {
				flowModuleKey: "default-construction",
				enabled,
				defaultConstructionProfile: null,
			},
		});
		expect(mockPrisma.sbStommeProjectMember.upsert).not.toHaveBeenCalled();
	});

	it("assigns the TGEM flow and provisions defaults in one transaction", async () => {
		jest.mocked(getFlowModuleByKey).mockReturnValue({
			key: "tgem-invoice-approval",
			name: "TGEM",
			category: "invoice",
		} as never);
		const formData = new FormData();
		formData.set("organizationId", "new-org");
		formData.set("flowModuleKey", "tgem-invoice-approval");

		await expect(
			assignFlowToOrganizationAction(null, formData),
		).resolves.toMatchObject({ ok: true });
		expect(mockPrisma.flowAssignment.upsert).toHaveBeenCalledWith({
			where: { organizationId: "new-org" },
			create: {
				organizationId: "new-org",
				flowModuleKey: "tgem-invoice-approval",
				enabled: true,
			},
			update: { flowModuleKey: "tgem-invoice-approval", enabled: true },
		});
		expect(mockEnsureTgemAccessDefaults).toHaveBeenCalledWith(
			mockPrisma,
			expect.objectContaining({ organizationId: "new-org" }),
		);
	});

	it("does not refresh or update when the destination organization is missing", async () => {
		jest.mocked(prisma.organization.findUnique).mockResolvedValue(null);
		await expect(
			switchUserOrganizationAction(null, switchForm()),
		).resolves.toMatchObject({ ok: false });
		expect(prisma.user.update).not.toHaveBeenCalled();
		expect(revalidatePath).not.toHaveBeenCalled();
	});

	it("keeps the organization move and TGEM provisioning in one transaction", async () => {
		mockEnsureTgemAccessDefaults.mockRejectedValue(
			new Error("provisioning failed"),
		);

		await expect(
			switchUserOrganizationAction(null, switchForm()),
		).resolves.toEqual({ ok: false, message: "provisioning failed" });
		expect(mockPrisma.$transaction).toHaveBeenCalledTimes(1);
		expect(prisma.user.update).toHaveBeenCalled();
		expect(revalidatePath).not.toHaveBeenCalled();
	});

	it("rejects regular users before accessing organization data", async () => {
		jest.mocked(requireUser).mockResolvedValue({ id: "regular-user" } as never);
		await expect(
			switchUserOrganizationAction(null, switchForm()),
		).rejects.toThrow("NEXT_NOT_FOUND");
		expect(prisma.user.findUnique).not.toHaveBeenCalled();
		expect(prisma.user.update).not.toHaveBeenCalled();
		expect(revalidatePath).not.toHaveBeenCalled();
	});
});
