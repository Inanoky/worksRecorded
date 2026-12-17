import { notFound, redirect } from "next/navigation";
import OwnerRoute from "@/app/owner/page";
import { getSbStommeOwnerAccess } from "@/flows/sbstomme-construction/owner-access";
import { loadDashboardRequestData } from "@/lib/dashboard/dashboard-request-data";
import DashboardOwnerRedirect from "./page";

jest.mock("next/navigation", () => ({
	notFound: jest.fn(() => {
		throw new Error("not found");
	}),
	redirect: jest.fn((path: string) => {
		throw new Error(`redirect ${path}`);
	}),
}));
jest.mock("@/lib/utils/requireUser", () => ({
	requireUser: async () => ({ id: "owner-user" }),
}));
jest.mock("@/lib/dashboard/dashboard-request-data", () => ({
	loadDashboardRequestData: jest.fn(),
}));
jest.mock("@/flows/sbstomme-construction/owner-access", () => ({
	getSbStommeOwnerAccess: jest.fn(),
}));

const preferredProject = {
	id: "one",
	name: "Ražošanas ēka",
	organizationId: "owner-org",
	description: "",
	imageUrl: null,
	siteDiaryRecordsMap: null,
	bisCaseId: null,
};
const otherProject = {
	...preferredProject,
	id: "other",
	organizationId: "other-org",
};
const dashboardData = {
	account: {
		email: "owner@example.com",
		phone: null,
		userTour: null,
		organizationId: "owner-org",
		organization: null,
	},
	sites: [otherProject, preferredProject],
	flowModuleKey: null,
	isSuperUser: true,
	organizationId: null,
};

beforeEach(() => {
	jest.clearAllMocks();
	jest.mocked(loadDashboardRequestData).mockResolvedValue(dashboardData);
	jest
		.mocked(getSbStommeOwnerAccess)
		.mockResolvedValue({ organizationId: "owner-org" });
});

it("routes /owner to the authenticated dashboard summary", () => {
	expect(OwnerRoute).toThrow("redirect /dashboard/owner");
	expect(redirect).toHaveBeenCalledWith("/dashboard/owner");
});

it("returns a 404 for users without Owner access", async () => {
	jest.mocked(getSbStommeOwnerAccess).mockResolvedValue(null);
	await expect(DashboardOwnerRedirect()).rejects.toThrow("not found");
	expect(getSbStommeOwnerAccess).toHaveBeenCalledWith(
		"owner-user",
		"owner-org",
	);
	expect(notFound).toHaveBeenCalled();
	expect(redirect).not.toHaveBeenCalled();
});

it("redirects the old dashboard URL to a project in the approved organization", async () => {
	await expect(DashboardOwnerRedirect()).rejects.toThrow(
		"redirect /dashboard/sites/one/owner",
	);
	expect(redirect).toHaveBeenCalledWith("/dashboard/sites/one/owner");
	expect(loadDashboardRequestData).toHaveBeenCalledWith("owner-user");
});

it("returns to the dashboard if the approved organization has no projects", async () => {
	jest
		.mocked(loadDashboardRequestData)
		.mockResolvedValue({ ...dashboardData, sites: [otherProject] });
	await expect(DashboardOwnerRedirect()).rejects.toThrow(
		/^redirect \/dashboard$/,
	);
});
