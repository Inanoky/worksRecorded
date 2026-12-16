import { render, screen } from "@testing-library/react";
import { redirect } from "next/navigation";
import { WorkspaceNavigationContext } from "@/components/projects/WorkspaceNavigation";
import { createWorkspaceStore } from "@/components/projects/workspace-store";
import { requireUser } from "@/lib/utils/requireUser";
import DashboardIndexPage from "./page";
import SitesRoute from "./sites/page";

jest.mock("next/navigation", () => ({
	redirect: jest.fn((path: string) => {
		throw new Error(`redirect ${path}`);
	}),
}));
jest.mock("@/components/joyride/TourRunner", () => () => null);
jest.mock("@/components/providers/ButtonClient", () => () => null);
jest.mock("@/lib/utils/requireUser", () => ({
	requireUser: jest.fn(),
}));
jest.mock("@/flows/sbstomme-construction/owner-access", () => ({
	getSbStommeOwnerAccess: async (id: string) =>
		id === "project_manager" ? { organizationId: "owner-org" } : null,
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

it.each(["foreman", "project_manager"])(
	"keeps the canonical project list for %s",
	async (role) => {
		jest.mocked(requireUser).mockResolvedValue({ id: role } as never);
		const content = await DashboardIndexPage({
			searchParams: Promise.resolve({}),
		});
		const store = createWorkspaceStore(role, "owner-org");
		render(
			<WorkspaceNavigationContext.Provider
				value={{ store, navigate: () => false }}
			>
				{content}
			</WorkspaceNavigationContext.Provider>,
		);
		expect(store.hasRoute("/dashboard")).toBe(true);
		render(store.getRoots()[0].content);
		expect(screen.getByRole("heading", { level: 1 })).toBeVisible();
	},
);

it.each(["foreman", "project_manager"])(
	"redirects both old project-list links for %s",
	async (role) => {
		jest.mocked(requireUser).mockResolvedValue({ id: role } as never);
		await expect(SitesRoute()).rejects.toThrow("redirect /dashboard");
		await expect(
			DashboardIndexPage({
				searchParams: Promise.resolve({ view: "projects" }),
			}),
		).rejects.toThrow("redirect /dashboard");
		expect(redirect).toHaveBeenLastCalledWith("/dashboard");
	},
);
