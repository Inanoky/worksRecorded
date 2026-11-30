const mockUser = jest.fn();
const mockFlow = jest.fn();
const mockDbUser = jest.fn();
jest.mock("@/lib/utils/requireUser", () => ({ requireUser: () => mockUser() }));
jest.mock("@/lib/flows/resolve-flow-module-server", () => ({
	resolveFlowModuleKeyForRuntime: () => mockFlow(),
}));
jest.mock("@/lib/utils/db", () => ({
	prisma: { user: { findFirst: () => mockDbUser() } },
}));
jest.mock("@/flows/tgem-invoice-approval/frontend", () => ({
	TgemInvoiceApprovalDashboard: () => null,
}));
jest.mock("next/navigation", () => ({
	notFound: () => {
		throw new Error("not_found");
	},
}));

import Page from "./page";

describe("TGEM approval email landing page", () => {
	beforeEach(() => {
		mockUser.mockResolvedValue({ id: "user-2" });
		mockDbUser.mockResolvedValue({
			organizationId: "org-1",
			organization: { orgLanguage: "lv" },
		});
		mockFlow.mockResolvedValue("tgem-invoice-approval");
	});
	it("keeps the protected invoice and project link when rendering the approval workspace", async () => {
		const result = await Page({
			searchParams: Promise.resolve({
				project: "site-1",
				invoice: "case-2",
				view: "approval",
			}),
		});
		expect(result).toMatchObject({
			props: {
				initialInvoiceId: "case-2",
				initialProjectFilter: "site-1",
				initialView: "approval",
				cacheScope: '["user-2","org-1"]',
			},
		});
	});
	it("does not bypass active-user access or the TGEM flow", async () => {
		mockDbUser.mockResolvedValueOnce(null);
		await expect(
			Page({ searchParams: Promise.resolve({ invoice: "case-2" }) }),
		).rejects.toThrow("not_found");
		mockFlow.mockResolvedValueOnce("default-construction");
		await expect(
			Page({ searchParams: Promise.resolve({ invoice: "case-2" }) }),
		).rejects.toThrow("not_found");
	});
});
