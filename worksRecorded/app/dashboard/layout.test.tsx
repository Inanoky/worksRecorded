jest.mock("@/components/dashboard/DashboardSettingsProvider", () => ({
  DashboardSettingsProvider: ({children}: {children: React.ReactNode}) => <>{children}</>,
  DashboardSettingsContent: ({children}: {children: React.ReactNode}) => <>{children}</>,
}));

import { render, screen } from "@testing-library/react";

const mockRequireUser = jest.fn();
const mockIsSuperUserId = jest.fn();
const mockResolveFlowModuleKeyForRuntime = jest.fn();
const mockLoadTgemAccessScope = jest.fn();
const mockVisibleTgemSites = jest.fn();
const mockSiteFindMany = jest.fn();
const mockOrganizationFindUnique = jest.fn();
const mockGetOrganizationIdByUserId = jest.fn();
const mockLoadDashboardAccount = jest.fn();
const mockGetSbStommeOwnerAccess = jest.fn();

function setDashboardAccount(
	organizationId = "org-1",
	organizationName = "Other company",
) {
	mockLoadDashboardAccount.mockResolvedValue({
		email: "user@example.com",
		phone: "+37120000000",
		userTour: {},
		organizationId,
		organization: { name: organizationName, orgLanguage: "lv" },
	});
}

jest.mock("@kinde-oss/kinde-auth-nextjs/components", () => ({
	LogoutLink: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));
jest.mock("next/headers", () => ({
	headers: async () => ({ get: () => "worksrecorded.com" }),
}));
jest.mock("next/navigation", () => ({
	...jest.requireActual("next/navigation"),
	usePathname: () => "/dashboard",
	useRouter: () => ({ prefetch: jest.fn() }),
}));
jest.mock("@/components/dashboard/DashboardItems", () => ({
	getProjectNavigationLabels: () => ({ project: "Projekts" }),
	ProjectSwitcher: () => <div data-testid="project-picker" />,
	DashboardItems: () => null,
	DashboardProjectNavigation: ({
		availableProjects = [],
		canAccessSbStommeOwner,
	}: {
		availableProjects?: Array<{ id: string; name: string }>;
		canAccessSbStommeOwner?: boolean;
	}) => (
		<div
			data-testid="desktop-projects"
			data-summary-allowed={canAccessSbStommeOwner}
		>
			{availableProjects.map(({ name }) => name).join(",")}
		</div>
	),
}));
jest.mock("@/components/dashboard/MobileMenu", () => ({
	MobileMenu: ({
		availableProjects = [],
		canAccessSbStommeOwner,
	}: {
		availableProjects?: Array<{ id: string; name: string }>;
		canAccessSbStommeOwner?: boolean;
	}) => (
		<div
			data-testid="mobile-projects"
			data-summary-allowed={canAccessSbStommeOwner}
		>
			{availableProjects.map(({ name }) => name).join(",")}
		</div>
	),
}));
jest.mock("@/components/dashboard/LanguageFlagSwitcher", () => ({
	LanguageFlagSwitcher: () => <div>Language</div>,
}));
jest.mock("@/components/dashboard/ThemeToggle", () => ({
	ThemeToggle: () => <div>Theme</div>,
}));
jest.mock("@/components/providers/ProjectProvider", () => ({
	useProject: () => ({ projectId: "", projectName: "", setProject: jest.fn() }),
	ProjectProvider: ({ children }: { children: React.ReactNode }) => (
		<>{children}</>
	),
}));
jest.mock("@/components/fima/FimaProjectProvider", () => ({
	FimaProjectProvider: ({ children }: { children: React.ReactNode }) => (
		<>{children}</>
	),
}));
jest.mock("@/flows/default-construction/frontend/CachedLimeniGantt", () => ({
	CachedLimeniGantt: ({ scope }: { scope: string }) => (
		<div data-testid="limeni-grafiks" data-scope={scope} />
	),
}));
jest.mock(
	"@/flows/default-construction/frontend/CachedLimeniProjectComparison",
	() => ({
		CachedLimeniProjectComparison: ({ scope }: { scope: string }) => (
			<div data-testid="limeni-comparison" data-scope={scope} />
		),
	}),
);
jest.mock("@/components/projects/ProjectWorkspaces", () => ({
	ProjectWorkspaceProvider: ({ children }: { children: React.ReactNode }) => (
		<>{children}</>
	),
	ProjectWorkspaceViewport: ({ children }: { children: React.ReactNode }) => (
		<>{children}</>
	),
}));
jest.mock("@/components/projects/WorkspaceCatalogRefresh", () => ({
	WorkspaceCatalogRefresh: () => null,
}));
jest.mock("@/flows/ztc-production/frontend/ZtcNavigation", () => ({
	ZtcNavigationProvider: ({ children }: { children: React.ReactNode }) => (
		<>{children}</>
	),
	ZtcNavigationViewport: ({ children }: { children: React.ReactNode }) => (
		<>{children}</>
	),
}));
jest.mock("@/components/providers/ProjectLoadingProgressProvider", () => ({
	useProjectCacheScope: () => "layout-test",
	ProjectLoadingProgressProvider: ({
		children,
	}: {
		children: React.ReactNode;
	}) => <>{children}</>,
}));
jest.mock("@/components/sitediary/FimaWarehouseProvider", () => ({
	FimaWarehouseProvider: ({ children }: { children: React.ReactNode }) => (
		<>{children}</>
	),
	FimaProjectWarehousePreload: () => null,
}));
jest.mock("@/flows/default-construction/frontend/DiarySaveProvider", () => ({
	DiarySaveProvider: ({ children }: { children: React.ReactNode }) => (
		<>{children}</>
	),
}));
jest.mock("@/components/joyride/user-tour-action", () => ({
	clearUserTourAction: jest.fn(),
}));
jest.mock("@/lib/ai-evals/local-gate", () => ({
	isAiEvalUiEnabled: () => false,
}));
jest.mock("@/flows/sbstomme-construction/owner-access", () => ({
	getSbStommeOwnerAccess: (...args: unknown[]) =>
		mockGetSbStommeOwnerAccess(...args),
}));
jest.mock("@/lib/dashboard-i18n", () => ({
	...jest.requireActual("@/lib/dashboard-i18n"),
	getDashboardMessages: () => ({ logOut: "Log out" }),
}));
jest.mock("@/lib/dashboard/dashboard-request-data", () => ({
	loadDashboardAccount: (...args: unknown[]) =>
		mockLoadDashboardAccount(...args),
	loadDashboardSites: (...args: unknown[]) => mockSiteFindMany(...args),
	loadDashboardRequestData: async (userId: string) => {
		const account = await mockLoadDashboardAccount(userId);
		const isSuperUser = mockIsSuperUserId(userId);
		const organizationId = isSuperUser
			? null
			: (account?.organizationId ?? null);
		return {
			account,
			flowModuleKey: isSuperUser
				? null
				: await mockResolveFlowModuleKeyForRuntime({ organizationId }),
			isSuperUser,
			organizationId,
			sites: await mockSiteFindMany(organizationId, isSuperUser),
		};
	},
	loadDashboardFlowModuleKey: (
		organizationId: string | null,
		isSuperUser: boolean,
	) =>
		isSuperUser
			? Promise.resolve(null)
			: mockResolveFlowModuleKeyForRuntime({ organizationId }),
}));
jest.mock("@/lib/flows/resolve-flow-module-server", () => ({
	resolveFlowModuleKeyForRuntime: (...args: unknown[]) =>
		mockResolveFlowModuleKeyForRuntime(...args),
}));
jest.mock("@/lib/production-flow/config", () => ({
	canAccessFlowConfigAdmin: () => false,
}));
jest.mock("@/lib/tgem-invoice-approval/access", () => ({
	loadTgemAccessScope: (...args: unknown[]) => mockLoadTgemAccessScope(...args),
	visibleTgemSites: (...args: unknown[]) => mockVisibleTgemSites(...args),
}));
jest.mock("@/lib/utils/ai-context-access", () => ({
	hasAiEvalAccess: () => false,
}));
jest.mock("@/lib/utils/db", () => ({
	prisma: {
		site: { findMany: (...args: unknown[]) => mockSiteFindMany(...args) },
		organization: {
			findUnique: (...args: unknown[]) => mockOrganizationFindUnique(...args),
		},
	},
}));
jest.mock("@/lib/utils/super-user", () => ({
	isSuperUserId: (...args: unknown[]) => mockIsSuperUserId(...args),
}));
jest.mock("@/lib/utils/requireUser", () => ({
	requireUser: (...args: unknown[]) => mockRequireUser(...args),
}));
jest.mock("@/server/actions/shared-actions", () => ({
	getUserEmailByUserId: async () => "user@example.com",
	getOrganizationLanguageByUserId: async () => "lv",
	getOrganizationIdByUserId: (...args: unknown[]) =>
		mockGetOrganizationIdByUserId(...args),
}));

import { LIMENI_ORGANIZATION_ID } from "@/flows/default-construction/lib/diary-photos";
import { SB_STOMME_ORGANIZATION_ID } from "@/flows/default-construction/sb-stomme-inline-plan/model";
import DashboardLayout from "./layout";

const projects = [
	{ id: "site-visible", name: "Visible project" },
	{ id: "site-hidden", name: "Hidden project" },
];

describe("DashboardLayout project visibility", () => {
	beforeEach(() => {
		jest.resetAllMocks();
		mockRequireUser.mockResolvedValue({ id: "user-1" });
		mockIsSuperUserId.mockReturnValue(false);
		mockSiteFindMany.mockResolvedValue(projects);
		mockOrganizationFindUnique.mockResolvedValue({ name: "Other company" });
		mockGetOrganizationIdByUserId.mockResolvedValue("org-1");
		setDashboardAccount();
		mockLoadTgemAccessScope.mockResolvedValue({ organizationId: "org-1" });
		mockVisibleTgemSites.mockReturnValue([projects[0]]);
	});

	it("passes only viewable TGEM projects to desktop and mobile navigation", async () => {
		mockResolveFlowModuleKeyForRuntime.mockResolvedValue(
			"tgem-invoice-approval",
		);

		render(await DashboardLayout({ children: <div>Page</div> }));

		for (const testId of ["desktop-projects", "mobile-projects"]) {
			expect(screen.getByTestId(testId)).toHaveTextContent("Visible project");
			expect(screen.getByTestId(testId)).not.toHaveTextContent(
				"Hidden project",
			);
		}
		expect(screen.queryByTestId("limeni-grafiks")).not.toBeInTheDocument();
		expect(screen.queryByTestId("limeni-comparison")).not.toBeInTheDocument();
		expect(
			screen.queryByRole("img", { name: "Līmenī" }),
		).not.toBeInTheDocument();
		expect(document.documentElement.dataset.limeniSuite).toBeUndefined();
		expect(mockVisibleTgemSites).toHaveBeenCalledWith(
			expect.objectContaining({ organizationId: "org-1" }),
			projects.map((project) => ({ ...project, fimaActsEnabled: false })),
		);
	});

	it("preserves all projects for non-TGEM flows", async () => {
		mockResolveFlowModuleKeyForRuntime.mockResolvedValue(
			"default-construction",
		);

		render(await DashboardLayout({ children: <div>Page</div> }));

		expect(screen.getByTestId("desktop-projects")).toHaveTextContent(
			"Visible project,Hidden project",
		);
		expect(mockLoadTgemAccessScope).not.toHaveBeenCalled();
	});

	it.each([true, false])(
		"passes verified Kopsavilkums access to desktop and mobile project navigation (%s)",
		async (allowed) => {
			mockResolveFlowModuleKeyForRuntime.mockResolvedValue("default-construction");
			mockGetSbStommeOwnerAccess.mockResolvedValue(
				allowed ? { organizationId: "org-1" } : null,
			);

			render(await DashboardLayout({ children: <div>Page</div> }));

			expect(mockGetSbStommeOwnerAccess).toHaveBeenCalledWith("user-1", "org-1");
			expect(screen.getByTestId("desktop-projects")).toHaveAttribute(
				"data-summary-allowed",
				String(allowed),
			);
			expect(screen.getByTestId("mobile-projects")).toHaveAttribute(
				"data-summary-allowed",
				String(allowed),
			);
		},
	);

	it("preserves unrestricted project visibility for global superusers", async () => {
		mockIsSuperUserId.mockReturnValue(true);

		render(await DashboardLayout({ children: <div>Page</div> }));

		expect(screen.getByTestId("mobile-projects")).toHaveTextContent(
			"Visible project,Hidden project",
		);
		expect(mockResolveFlowModuleKeyForRuntime).not.toHaveBeenCalled();
		expect(mockLoadDashboardAccount).toHaveBeenCalledWith("user-1");
		expect(
			screen.queryByRole("img", { name: "Līmenī" }),
		).not.toBeInTheDocument();
		expect(document.documentElement.dataset.limeniSuite).toBeUndefined();
	});

	it("uses Limeni's own organization for suite branding, rather than visible projects or the company name", async () => {
		setDashboardAccount(LIMENI_ORGANIZATION_ID, "SIA M.S.AQUA");
		mockResolveFlowModuleKeyForRuntime.mockResolvedValue(
			"default-construction",
		);
		const { container, unmount } = render(
			await DashboardLayout({ children: <div>Page</div> }),
		);
		expect(
			screen.getByRole("link", {
				name: "WorksRecorded — Līmenī business suite",
			}),
		).toBeInTheDocument();
		expect(screen.getByRole("img", { name: "Līmenī" })).toBeInTheDocument();
		expect(screen.getByText("business suite")).toBeInTheDocument();
		expect(screen.getByRole("complementary")).toBeVisible();
		expect(screen.getByRole("link", { name: "Grafiks" })).toHaveAttribute("href", "/dashboard/grafiks");
		expect(screen.queryByTestId("project-picker")).toBeNull();
		expect(screen.queryByTestId("desktop-projects")).toBeNull();
		expect(screen.getByTestId("limeni-grafiks")).toHaveAttribute("data-scope", `user-1:${LIMENI_ORGANIZATION_ID}`);
		expect(screen.getByTestId("limeni-comparison")).toHaveAttribute(
			"data-scope",
			`user-1:${LIMENI_ORGANIZATION_ID}`,
		);
		expect(container.querySelector(".limeni-suite")).not.toBeNull();
		expect(document.documentElement.dataset.limeniSuite).toBe("true");
		expect(document.documentElement.dataset.fimaSuite).toBeUndefined();
		expect(document.documentElement.dataset.prodevSuite).toBeUndefined();
		unmount();
		expect(document.documentElement.dataset.limeniSuite).toBeUndefined();
	});

	it("does not apply Limeni branding to another organization viewing a Limeni project", async () => {
		setDashboardAccount("org-1", "Līmenī");
		mockResolveFlowModuleKeyForRuntime.mockResolvedValue(
			"default-construction",
		);
		mockSiteFindMany.mockResolvedValue([
			{ ...projects[0], organizationId: LIMENI_ORGANIZATION_ID },
		]);
		render(await DashboardLayout({ children: <div>Page</div> }));
		expect(screen.queryByTestId("limeni-comparison")).not.toBeInTheDocument();
		expect(
			screen.queryByRole("img", { name: "Līmenī" }),
		).not.toBeInTheDocument();
		expect(document.documentElement.dataset.limeniSuite).toBeUndefined();
	});

	it("shows ProDev business suite branding only for the signed-in organization", async () => {
		setDashboardAccount("org-1", "ProDev");
		mockResolveFlowModuleKeyForRuntime.mockResolvedValue(
			"default-construction",
		);
		const { container } = render(
			await DashboardLayout({ children: <div>Page</div> }),
		);
		expect(mockLoadDashboardAccount).toHaveBeenCalledWith("user-1");
		expect(screen.getByAltText("PRO DEV")).toBeInTheDocument();
		expect(screen.getByText("business suite")).toBeInTheDocument();
		expect(container.querySelector(".prodev-suite")).not.toBeNull();
		expect(document.documentElement.dataset.prodevSuite).toBe("true");
		expect(screen.queryByAltText("FIMA")).not.toBeInTheDocument();
		expect(document.documentElement.dataset.limeniSuite).toBeUndefined();
	});

	it("keeps FIMA branding separate from ProDev", async () => {
		setDashboardAccount("org-1", "FIMA");
		mockSiteFindMany.mockResolvedValue([
			{
				...projects[0],
				siteDiaryRecordsMap: { otherSettings: { fimaCollaboration: true } },
			},
		]);
		mockResolveFlowModuleKeyForRuntime.mockResolvedValue(
			"default-construction",
		);
		render(await DashboardLayout({ children: <div>Page</div> }));
		expect(screen.getByAltText("FIMA")).toBeInTheDocument();
		expect(screen.queryByAltText("PRO DEV")).not.toBeInTheDocument();
		expect(document.documentElement.dataset.prodevSuite).toBeUndefined();
		expect(document.documentElement.dataset.limeniSuite).toBeUndefined();
	});

	it("brands the dashboard and portals only for the SB STOMME account ID", async () => {
		setDashboardAccount(SB_STOMME_ORGANIZATION_ID, "Renamed company");
		const { container, rerender, unmount } = render(
			await DashboardLayout({ children: <div>Page</div> }),
		);
		const home = screen.getByRole("link", {
			name: "WorksRecorded — SB STOMME business suite",
		});
		const logo = screen.getByAltText("SB STOMME AB");
		expect(home).toContainElement(logo);
		expect(logo.getAttribute("src")).toContain("sb-stomme-logo.png");
		expect(home).toHaveTextContent("business suite");
		expect(screen.getByText("Page").closest(".sb-stomme-suite")).toBeTruthy();
		expect(document.documentElement.dataset.sbStommeSuite).toBe("true");

		setDashboardAccount("org-1", "SB STOMME AB");
		mockSiteFindMany.mockResolvedValue([
			{ ...projects[0], organizationId: SB_STOMME_ORGANIZATION_ID },
		]);
		rerender(await DashboardLayout({ children: <div>Page</div> }));
		expect(screen.queryByAltText("SB STOMME AB")).not.toBeInTheDocument();
		expect(container.querySelector(".sb-stomme-suite")).toBeNull();
		expect(document.documentElement.dataset.sbStommeSuite).toBeUndefined();

		setDashboardAccount(SB_STOMME_ORGANIZATION_ID);
		rerender(await DashboardLayout({ children: <div>Page</div> }));
		expect(document.documentElement.dataset.sbStommeSuite).toBe("true");
		unmount();
		expect(document.documentElement.dataset.sbStommeSuite).toBeUndefined();
	});

	it("keeps the SB STOMME theme when a project uses FIMA diary features", async () => {
		setDashboardAccount(SB_STOMME_ORGANIZATION_ID, "SB STOMME AB");
		mockSiteFindMany.mockResolvedValue([
			{
				...projects[0],
				siteDiaryRecordsMap: { otherSettings: { fimaCollaboration: true } },
			},
		]);
		render(await DashboardLayout({ children: <div>Page</div> }));
		expect(screen.getByAltText("SB STOMME AB")).toBeInTheDocument();
		expect(document.documentElement.dataset.sbStommeSuite).toBe("true");
		expect(document.documentElement.dataset.fimaSuite).toBeUndefined();
	});

	it("leaves global superusers unbranded even with an SB STOMME account", async () => {
		setDashboardAccount(SB_STOMME_ORGANIZATION_ID, "SB STOMME AB");
		mockIsSuperUserId.mockReturnValue(true);
		render(await DashboardLayout({ children: <div>Page</div> }));
		expect(screen.queryByAltText("SB STOMME AB")).not.toBeInTheDocument();
		expect(document.documentElement.dataset.sbStommeSuite).toBeUndefined();
	});

	it("shows the official Ocelt logo for Ocelt members", async () => {
		setDashboardAccount("org-1", "Ocelt");
		const { container, unmount } = render(
			await DashboardLayout({ children: <div>Page</div> }),
		);
		expect(
			screen.getByRole("link", {
				name: "WorksRecorded — Ocelt business suite",
			}),
		).toBeInTheDocument();
		expect(screen.getByAltText("Ošukalns celtniecība")).toHaveAttribute(
			"src",
			"/brands/ocelt.svg",
		);
		expect(screen.getByText("Ocelt business suite")).toBeInTheDocument();
		expect(container.querySelector(".ocelt-suite")).not.toBeNull();
		expect(document.documentElement.dataset.oceltSuite).toBe("true");
		unmount();
		expect(document.documentElement.dataset.oceltSuite).toBeUndefined();
	});

	it("keeps Ocelt branding scoped to the account organization", async () => {
		mockSiteFindMany.mockResolvedValue([
			{ ...projects[0], name: "Testa projekts Ocelt" },
		]);
		render(await DashboardLayout({ children: <div>Page</div> }));
		expect(
			screen.queryByAltText("Ošukalns celtniecība"),
		).not.toBeInTheDocument();
		expect(screen.queryByText("Ocelt business suite")).not.toBeInTheDocument();
		expect(document.documentElement.dataset.oceltSuite).toBeUndefined();
	});

	it("uses Ocelt colours when an Ocelt project has FIMA diary features", async () => {
		setDashboardAccount("org-1", "Ocelt");
		mockSiteFindMany.mockResolvedValue([
			{
				...projects[0],
				siteDiaryRecordsMap: { otherSettings: { fimaCollaboration: true } },
			},
		]);
		const { container } = render(
			await DashboardLayout({ children: <div>Page</div> }),
		);
		expect(container.querySelector(".ocelt-suite")).not.toBeNull();
		expect(document.documentElement.dataset.oceltSuite).toBe("true");
		expect(document.documentElement.dataset.fimaSuite).toBeUndefined();
	});
});
