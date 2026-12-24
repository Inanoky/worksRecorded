import { render, screen, within } from "@testing-library/react";
import { redirect } from "next/navigation";
import { WorkspaceNavigationContext } from "@/components/projects/WorkspaceNavigation";
import { createWorkspaceStore } from "@/components/projects/workspace-store";
import {
	DEMO_ORGANIZATION_ID,
	DEMO_PROJECT_NAME,
	DEMO_SITE_ID,
} from "@/flows/demo/constants";
import { loadDashboardRequestData } from "@/lib/dashboard/dashboard-request-data";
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
	loadDashboardRequestData: jest.fn(async () => ({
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
	})),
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

it("badges only Buvconsult projects and Ozolu in a mixed project list", async () => {
	const organizationId = "b43abb39-2ab6-4df4-8b1e-6a010b7dec70";
	const baseline = await loadDashboardRequestData("user");
	if (!baseline.account) throw Error("missing user");
	const defaults = {
		imageUrl: null,
		description: "",
		siteDiaryRecordsMap: null,
		bisCaseId: null,
	};
	jest.mocked(requireUser).mockResolvedValue({ id: "user" } as never);
	jest.mocked(loadDashboardRequestData).mockResolvedValueOnce({
		...baseline,
		organizationId,
		account: { ...baseline.account, organizationId },
		sites: [
			{ ...defaults, id: "bu-1", name: "Būvobjekts", organizationId },
			{
				...defaults,
				id: DEMO_SITE_ID,
				name: "Old project name",
				organizationId: DEMO_ORGANIZATION_ID,
			},
			{ ...defaults, id: "other", name: "Other site", organizationId: "other" },
		],
	});
	const content = await DashboardIndexPage({
		searchParams: Promise.resolve({}),
	});
	const store = createWorkspaceStore("user", organizationId);
	render(
		<WorkspaceNavigationContext.Provider
			value={{ store, navigate: () => false }}
		>
			{content}
		</WorkspaceNavigationContext.Provider>,
	);
	render(store.getRoots()[0].content);
	const stage = /^(Tāme|Būvniecība|Garantija)$/;
	expect(screen.getAllByText(stage)).toHaveLength(2);
	for (const name of ["Būvobjekts", DEMO_PROJECT_NAME]) {
		const card = screen.getByText(name).closest('[data-slot="card"]');
		if (!(card instanceof HTMLElement)) throw Error("missing project card");
		expect(within(card).getByText(stage)).toBeVisible();
	}
});
