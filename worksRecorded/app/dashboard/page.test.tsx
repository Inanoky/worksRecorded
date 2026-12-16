import { render, screen } from "@testing-library/react";
import { WorkspaceNavigationContext } from "@/components/projects/WorkspaceNavigation";
import { createWorkspaceStore } from "@/components/projects/workspace-store";
import DashboardIndexPage from "./page";

jest.mock("@/components/joyride/TourRunner", () => () => null);
jest.mock("@/components/providers/ButtonClient", () => () => null);
jest.mock("@/lib/utils/requireUser", () => ({
	requireUser: async () => ({ id: "owner-user" }),
}));
jest.mock("@/flows/sbstomme-construction/owner-access", () => ({
	getSbStommeOwnerAccess: async () => ({ organizationId: "owner-org" }),
}));
jest.mock("@/lib/dashboard/dashboard-request-data", () => ({
	loadDashboardRequestData: async () => ({
		account: {
			phone: "+37120000001",
			userTour: { onboardingLanguageSelected: true },
			organizationId: "owner-org",
			organization: { orgLanguage: "lv" },
		},
		organizationId: "owner-org",
		flowModuleKey: "default-construction",
		isSuperUser: false,
		sites: [],
	}),
}));

it("renders the Owner's projects link without hiding it in the canonical dashboard cache", async () => {
	const content = await DashboardIndexPage({
		searchParams: Promise.resolve({ view: "projects" }),
	});
	const store = createWorkspaceStore("owner-user", "owner-org");
	render(
		<WorkspaceNavigationContext.Provider
			value={{ store, navigate: () => false }}
		>
			{content}
		</WorkspaceNavigationContext.Provider>,
	);
	expect(screen.getByRole("heading", { level: 1 })).toBeVisible();
	expect(store.hasRoute("/dashboard")).toBe(false);
});
