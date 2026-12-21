import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { AnchorHTMLAttributes, MouseEvent, ReactNode } from "react";
import { WorkspaceNavigationContext } from "@/components/projects/WorkspaceNavigation";
import { createWorkspaceStore } from "@/components/projects/workspace-store";
import { ProjectLoadingProgressProvider } from "@/components/providers/ProjectLoadingProgressProvider";
import { ProjectProvider } from "@/components/providers/ProjectProvider";
import { FLOW_MODULE_KEYS } from "@/lib/flows/types";
import { DEFAULT_PRODUCTION_FLOW_CONFIG } from "@/lib/production-flow/config";
import { getProjectNavigationRuntimeForSite } from "@/lib/production-flow/runtime-server";
import { DashboardItems, DashboardProjectNavigation } from "./DashboardItems";
import { MobileMenu } from "./MobileMenu";

let mockPathname = "/dashboard";
let mockSearchParams = "";
const mockPrefetch = jest.fn();
const mockProjectBootstrapPrefetch = jest.fn();

jest.mock("next/navigation", () => ({
	usePathname: () => mockPathname,
	useSearchParams: () => new URLSearchParams(mockSearchParams),
	useRouter: () => ({
		prefetch: mockPrefetch,
	}),
}));

type MockLinkProps = AnchorHTMLAttributes<HTMLAnchorElement> & {
	href: string;
	children: ReactNode;
	prefetch?: boolean;
};

jest.mock("next/link", () => ({
	__esModule: true,
	default({
		href,
		onClick,
		children,
		prefetch: _prefetch,
		...props
	}: MockLinkProps) {
		return (
			<a
				href={href}
				onClick={(event: MouseEvent<HTMLAnchorElement>) => {
					event.preventDefault();
					onClick?.(event);
				}}
				{...props}
			>
				{children}
			</a>
		);
	},
}));

jest.mock("@/lib/production-flow/runtime-server", () => ({
	getProjectNavigationRuntimeForSite: jest.fn(),
}));

jest.mock("@/flows/default-construction/visual/project-sync-client", () => ({
	prefetchConstructionProjectBootstrap: (...args: unknown[]) =>
		mockProjectBootstrapPrefetch(...args),
}));

const getProjectNavigationRuntimeForSiteMock =
	getProjectNavigationRuntimeForSite as jest.MockedFunction<
		typeof getProjectNavigationRuntimeForSite
	>;

beforeAll(() => {
	class ResizeObserverMock {
		observe() {}
		unobserve() {}
		disconnect() {}
	}

	window.ResizeObserver = ResizeObserverMock;
});

describe("dashboard navigation", () => {
	beforeEach(() => {
		mockPathname = "/dashboard";
		mockSearchParams = "";
		mockPrefetch.mockClear();
		mockProjectBootstrapPrefetch.mockClear();
		window.sessionStorage.clear();
		getProjectNavigationRuntimeForSiteMock.mockReset();
		getProjectNavigationRuntimeForSiteMock.mockResolvedValue(null);
	});

	it("renders global links according to permissions", () => {
		render(
			<DashboardItems
				organizationLanguage="en"
				canAccessAiEvals
				canAccessFlowConfigAdmin
			/>,
		);

		expect(screen.getByRole("link", { name: "Projects" })).toHaveAttribute(
			"href",
			"/dashboard",
		);
		expect(screen.getByRole("link", { name: "Projects" })).toHaveClass(
			"border-green-300",
			"bg-green-50",
			"text-green-700",
		);
		expect(
			screen.getByRole("link", { name: "Organization settings" }),
		).toHaveAttribute("href", "/dashboard/settings");
		expect(screen.getByRole("link", { name: "AI Evals" })).toHaveAttribute(
			"href",
			"/dev/ai-evals",
		);
		expect(screen.getByRole("link", { name: "Flow configs" })).toHaveAttribute(
			"href",
			"/dashboard/admin/flow-configs",
		);
	});

	it("does not load other project pages on mount and prefetches the requested link on hover", async () => {
		mockPathname = "/dashboard/sites/loading-project/dashboard";
		getProjectNavigationRuntimeForSiteMock.mockResolvedValue({
			flowModuleKey: FLOW_MODULE_KEYS.DEFAULT_CONSTRUCTION,
			productionConfig: null,
			siteName: "Loading project",
		});
		render(
			<ProjectProvider>
				<DashboardProjectNavigation organizationLanguage="en" />
			</ProjectProvider>,
		);
		const diary = await screen.findByRole("link", {
			name: "Construction journal",
		});
		expect(mockPrefetch).not.toHaveBeenCalled();
		await userEvent.hover(diary);
		expect(mockPrefetch).toHaveBeenCalledWith(
			"/dashboard/sites/loading-project/dashboard",
		);
	});

	it("renders cached FIMA project tabs before the navigation request finishes", () => {
		mockPathname = "/dashboard/sites/fima-cold-olaine/dashboard";
		getProjectNavigationRuntimeForSiteMock.mockReturnValue(
			new Promise(() => {}),
		);
		render(
			<ProjectProvider userId="fima-cold">
				<DashboardProjectNavigation
					fimaCollaborationEnabled
					organizationLanguage="lv"
					flowModuleKey={FLOW_MODULE_KEYS.DEFAULT_CONSTRUCTION}
					availableProjects={[
						{
							id: "fima-cold-olaine",
							name: "Olaine stacija",
							fimaActsEnabled: true,
							fimaForma2Enabled: true,
						},
					]}
				/>
			</ProjectProvider>,
		);
		expect(screen.getByText("Olaine stacija")).toBeVisible();
		expect(
			screen.getByRole("link", { name: "Būvdarbu žurnāls" }),
		).toHaveAttribute("aria-current", "page");
		expect(screen.getByRole("link", { name: "Akti" })).toBeVisible();
		expect(screen.getByRole("link", { name: "Forma 2" })).toHaveAttribute(
			"href",
			"/dashboard/sites/fima-cold-olaine/analytics",
		);
	});

	it("hides permission-gated global links without access", () => {
		render(<DashboardItems organizationLanguage="lv" />);

		expect(screen.queryByRole("link", { name: "AI Evals" })).toBeNull();
		expect(screen.queryByRole("link", { name: "Flow configs" })).toBeNull();
		expect(screen.queryByRole("link", { name: "Kopsavilkums" })).toBeNull();
	});

	it("moves TGEM workspace links out of the primary navigation", () => {
		const { rerender } = render(
			<DashboardItems
				organizationLanguage="en"
				flowModuleKey={FLOW_MODULE_KEYS.TGEM_INVOICE_APPROVAL}
			/>,
		);

		expect(screen.queryByRole("link", { name: "Projects" })).toBeNull();
		expect(screen.queryByRole("link", { name: "Invoices" })).toBeNull();

		rerender(
			<DashboardItems
				organizationLanguage="en"
				flowModuleKey={FLOW_MODULE_KEYS.DEFAULT_CONSTRUCTION}
			/>,
		);
		expect(screen.queryByRole("link", { name: "Invoices" })).toBeNull();
		expect(screen.getByRole("link", { name: "Projects" })).toHaveAttribute(
			"href",
			"/dashboard",
		);
	});

	it("shows the TGEM project dropdown and invoice views in the second row", async () => {
		const user = userEvent.setup();
		mockPathname = "/dashboard/invoices";
		mockSearchParams = "view=approval";

		render(
			<ProjectProvider userId="user-tgem-workspace">
				<DashboardProjectNavigation
					availableProjects={[
						{ id: "site-1", name: "Riga office" },
						{ id: "site-2", name: "Jurmala warehouse" },
					]}
					organizationLanguage="en"
					flowModuleKey={FLOW_MODULE_KEYS.TGEM_INVOICE_APPROVAL}
				/>
			</ProjectProvider>,
		);

		expect(screen.getByRole("link", { name: "All invoices" })).toHaveAttribute(
			"href",
			"/dashboard/invoices",
		);
		expect(screen.getByRole("link", { name: "Approval flow" })).toHaveAttribute(
			"href",
			"/dashboard/invoices?view=approval",
		);
		expect(screen.getByRole("link", { name: "Approval flow" })).toHaveAttribute(
			"aria-current",
			"page",
		);
		expect(
			screen.getByRole("link", { name: "Project settings" }),
		).toHaveAttribute("href", "/dashboard/invoices/settings");
		await user.click(
			screen.getByRole("button", { name: "Projects: All projects" }),
		);
		expect(
			screen.getByRole("menuitem", { name: "All projects" }),
		).toHaveAttribute("href", "/dashboard/invoices?view=approval");
		expect(
			screen.getByRole("menuitem", { name: "Unassigned" }),
		).toHaveAttribute(
			"href",
			"/dashboard/invoices?project=unassigned&view=approval",
		);
		expect(
			screen.getByRole("menuitem", { name: "Riga office" }),
		).toHaveAttribute(
			"href",
			"/dashboard/invoices?project=site-1&view=approval",
		);
		expect(
			screen.getByRole("menuitem", { name: "Manage projects" }),
		).toHaveAttribute("href", "/dashboard/sites");
	});

	it("does not render project links outside project routes", async () => {
		mockPathname = "/dashboard/sites";
		seedProject("user-projectless", "site-projectless", "Central site");

		render(
			<ProjectProvider userId="user-projectless">
				<DashboardProjectNavigation organizationLanguage="en" />
			</ProjectProvider>,
		);

		await waitFor(() =>
			expect(getProjectNavigationRuntimeForSiteMock).not.toHaveBeenCalled(),
		);
		expect(
			screen.queryByRole("link", { name: "Construction journal" }),
		).toBeNull();
	});

	it("uses runtime labels, hides configured project paths, and marks journal for Joyride", async () => {
		mockPathname = "/dashboard/sites/site-runtime/dashboard";
		seedProject(
			"user-runtime",
			"site-runtime",
			"Very long Latvian project name with multiple construction stages",
		);
		getProjectNavigationRuntimeForSiteMock.mockResolvedValue({
			flowModuleKey: FLOW_MODULE_KEYS.DEFAULT_CONSTRUCTION,
			productionConfig: {
				...DEFAULT_PRODUCTION_FLOW_CONFIG,
				labels: {
					...DEFAULT_PRODUCTION_FLOW_CONFIG.labels,
					navigationTitle: "Configured journal",
					navigationTitleLv: "Ražošanas žurnāls",
				},
				navigation: {
					hiddenProjectNavPaths: ["BIS"],
				},
			},
			siteName: "Runtime site",
		});

		const { container } = render(
			<ProjectProvider userId="user-runtime">
				<DashboardProjectNavigation organizationLanguage="lv" />
			</ProjectProvider>,
		);

		expect(
			await screen.findByRole("link", { name: "Ražošanas žurnāls" }),
		).toHaveAttribute("href", "/dashboard/sites/site-runtime/dashboard");
		expect(screen.getByRole("link", { name: "Forma 2" })).toBeInTheDocument();
		expect(
			screen.getByRole("link", { name: "Darba laika uzskaites lapas" }),
		).toBeInTheDocument();
		expect(screen.queryByRole("link", { name: "Noliktava" })).toBeNull();
		expect(
			container.querySelector('[data-tour="nav-site-diary"]'),
		).toHaveAttribute("href", "/dashboard/sites/site-runtime/dashboard");
	});

	it("shows Forma 2 next to the SB Stomme diary and exposes project settings", async () => {
		mockPathname = "/dashboard/sites/sb-pilot/dashboard";
		seedProject("sb-user", "sb-pilot", "SB Stomme");
		getProjectNavigationRuntimeForSiteMock.mockResolvedValue({
			flowModuleKey: FLOW_MODULE_KEYS.SBSTOMME_CONSTRUCTION,
			productionConfig: null,
			siteName: "SB Stomme",
		});
		render(
			<ProjectProvider userId="sb-user">
				<DashboardProjectNavigation organizationLanguage="lv" />
			</ProjectProvider>,
		);
		const journal = await screen.findByRole("link", { name: "Darbu žurnāls" });
		const forma2 = screen.getByRole("link", { name: "Forma 2" });
		expect(forma2).toHaveAttribute(
			"href",
			"/dashboard/sites/sb-pilot/analytics",
		);
		expect(
			journal.compareDocumentPosition(forma2) &
				Node.DOCUMENT_POSITION_FOLLOWING,
		).toBeTruthy();
		expect(
			screen.getByRole("link", { name: "Projekta iestatījumi" }),
		).toHaveAttribute("href", "/dashboard/sites/sb-pilot/settings");
	});

	it("uses the TGEM invoice label and description in project navigation", async () => {
		const user = userEvent.setup();
		mockPathname = "/dashboard/sites/site-tgem/dashboard";
		seedProject("user-tgem", "site-tgem", "TGEM project");
		getProjectNavigationRuntimeForSiteMock.mockResolvedValue({
			flowModuleKey: FLOW_MODULE_KEYS.TGEM_INVOICE_APPROVAL,
			productionConfig: null,
			siteName: "TGEM project",
		});

		const { container } = render(
			<ProjectProvider userId="user-tgem">
				<DashboardProjectNavigation organizationLanguage="lv" />
			</ProjectProvider>,
		);

		const invoiceLink = await screen.findByRole("link", { name: "Rēķini" });
		expect(invoiceLink).toHaveAttribute(
			"href",
			"/dashboard/sites/site-tgem/dashboard",
		);
		expect(invoiceLink).toHaveAttribute("aria-current", "page");
		expect(screen.queryByRole("link", { name: "Būvdarbu žurnāls" })).toBeNull();
		expect(
			screen.queryByRole("link", { name: "Darba laika uzskaites lapas" }),
		).toBeNull();
		expect(screen.queryByRole("link", { name: "Noliktava" })).toBeNull();
		expect(container.querySelector('[data-tour="nav-site-diary"]')).toBe(
			invoiceLink,
		);

		await user.hover(invoiceLink);
		expect(
			await screen.findByText(
				"Pārskatiet un apstipriniet šī projekta rēķinus vienuviet.",
			),
		).toBeInTheDocument();
	});

	it("shows the TGEM second-row destinations in the mobile menu", async () => {
		const user = userEvent.setup();
		mockPathname = "/dashboard/invoices";
		mockSearchParams = "view=approval";

		render(
			<ProjectProvider userId="user-tgem-mobile">
				<MobileMenu
					organizationLanguage="en"
					flowModuleKey={FLOW_MODULE_KEYS.TGEM_INVOICE_APPROVAL}
					availableProjects={[{ id: "site-1", name: "Riga office" }]}
				/>
			</ProjectProvider>,
		);

		await user.click(screen.getByRole("button"));

		expect(
			await screen.findByRole("menuitem", { name: "All projects" }),
		).toHaveAttribute("href", "/dashboard/invoices?view=approval");
		expect(
			screen.getByRole("menuitem", { name: "Riga office" }),
		).toHaveAttribute(
			"href",
			"/dashboard/invoices?project=site-1&view=approval",
		);
		expect(
			screen.getByRole("menuitem", { name: "Manage projects" }),
		).toHaveAttribute("href", "/dashboard/sites");
		expect(
			screen.getByRole("menuitem", { name: "All invoices" }),
		).toHaveAttribute("href", "/dashboard/invoices");
		expect(
			screen.getByRole("menuitem", { name: "Approval flow" }),
		).toHaveAttribute("href", "/dashboard/invoices?view=approval");
		expect(
			screen.getByRole("menuitem", { name: "Project settings" }),
		).toHaveAttribute("href", "/dashboard/invoices/settings");
	});

	it("keeps project context in TGEM settings navigation", async () => {
		const user = userEvent.setup();
		mockPathname = "/dashboard/invoices/settings";
		mockSearchParams = "project=site-1";

		render(
			<ProjectProvider userId="user-tgem-settings">
				<DashboardProjectNavigation
					availableProjects={[
						{ id: "site-1", name: "Riga office" },
						{ id: "site-2", name: "Jurmala warehouse" },
					]}
					organizationLanguage="en"
					flowModuleKey={FLOW_MODULE_KEYS.TGEM_INVOICE_APPROVAL}
				/>
			</ProjectProvider>,
		);

		expect(
			screen.getByRole("link", { name: "Project settings" }),
		).toHaveAttribute("aria-current", "page");
		expect(screen.getByRole("link", { name: "Approval flow" })).toHaveAttribute(
			"href",
			"/dashboard/invoices?project=site-1&view=approval",
		);
		await user.click(
			screen.getByRole("button", { name: "Projects: Riga office" }),
		);
		expect(
			screen.getByRole("menuitem", { name: "Jurmala warehouse" }),
		).toHaveAttribute("href", "/dashboard/invoices/settings?project=site-2");
	});

	it("places project utilities in the More menu without AI Context", async () => {
		mockPathname = "/dashboard/sites/site-utility/settings";
		seedProject("user-utility", "site-utility", "Utility site");
		getProjectNavigationRuntimeForSiteMock.mockResolvedValue({
			flowModuleKey: FLOW_MODULE_KEYS.ZTC_PRODUCTION,
			productionConfig: null,
			siteName: "Utility site",
		});

		render(
			<ProjectProvider userId="user-utility">
				<DashboardProjectNavigation organizationLanguage="en" />
			</ProjectProvider>,
		);

		expect(
			await screen.findByRole("button", { name: "More" }),
		).toBeInTheDocument();
		expect(screen.queryByRole("link", { name: "AI Context" })).toBeNull();
		expect(
			screen.getByRole("link", { name: "Project settings" }),
		).toHaveAttribute("href", "/dashboard/sites/site-utility/settings");
		expect(screen.queryByRole("link", { name: "Forma 2" })).toBeNull();
	});

	it("renders project navigation from the URL when project context is not seeded", async () => {
		mockPathname = "/dashboard/sites/site-direct/dashboard";
		getProjectNavigationRuntimeForSiteMock.mockResolvedValue({
			flowModuleKey: FLOW_MODULE_KEYS.DEFAULT_CONSTRUCTION,
			productionConfig: null,
			siteName: "Direct route site",
		});

		render(
			<ProjectProvider userId="user-direct-route">
				<DashboardProjectNavigation organizationLanguage="en" />
			</ProjectProvider>,
		);

		expect(await screen.findByText("Direct route site")).toBeInTheDocument();
		expect(
			screen.getByRole("link", { name: "Construction journal" }),
		).toHaveAttribute("href", "/dashboard/sites/site-direct/dashboard");
	});

	it("lets users switch projects from the project dropdown", async () => {
		const user = userEvent.setup();
		mockPathname = "/dashboard/sites/site-current/timesheets";
		seedProject("user-switcher", "site-current", "Current project");
		getProjectNavigationRuntimeForSiteMock.mockResolvedValue({
			flowModuleKey: FLOW_MODULE_KEYS.DEFAULT_CONSTRUCTION,
			productionConfig: null,
			siteName: "Current project",
		});

		render(
			<ProjectProvider userId="user-switcher">
				<DashboardProjectNavigation
					availableProjects={[
						{ id: "site-current", name: "Current project" },
						{ id: "site-next", name: "Next project" },
					]}
					flowModuleKey={FLOW_MODULE_KEYS.DEFAULT_CONSTRUCTION}
					organizationLanguage="en"
					constructionBootstrapClickOnly
				/>
			</ProjectProvider>,
		);

		const trigger = await screen.findByRole("button", {
			name: "Switch project",
		});
		await user.click(trigger);

		expect(trigger.querySelector("svg:last-child")).toHaveClass("rotate-180");

		const nextProjectLink = await screen.findByRole("menuitem", {
			name: "Next project",
		});
		expect(mockProjectBootstrapPrefetch).not.toHaveBeenCalled();
		expect(nextProjectLink).toHaveAttribute(
			"href",
			"/dashboard/sites/site-next/timesheets",
		);

		await user.hover(nextProjectLink);
		expect(mockProjectBootstrapPrefetch).not.toHaveBeenCalled();
		await user.click(nextProjectLink);
		expect(mockProjectBootstrapPrefetch).not.toHaveBeenCalled();
		expect(mockPrefetch).not.toHaveBeenCalledWith(
			"/dashboard/sites/site-next/timesheets",
		);
		expect(window.sessionStorage.getItem("project:user-switcher")).toBe(
			JSON.stringify({ id: "site-next", name: "Next project" }),
		);
	});

	it("renders a static project label when only one project is available", async () => {
		mockPathname = "/dashboard/sites/site-only/dashboard";
		seedProject("user-single-project", "site-only", "Only project");
		getProjectNavigationRuntimeForSiteMock.mockResolvedValue({
			flowModuleKey: FLOW_MODULE_KEYS.DEFAULT_CONSTRUCTION,
			productionConfig: null,
			siteName: "Only project",
		});

		render(
			<ProjectProvider userId="user-single-project">
				<DashboardProjectNavigation
					availableProjects={[{ id: "site-only", name: "Only project" }]}
					organizationLanguage="en"
				/>
			</ProjectProvider>,
		);

		expect(await screen.findByText("Only project")).toBeInTheDocument();
		expect(screen.queryByRole("button", { name: "Switch project" })).toBeNull();
	});

	it("shows descriptive tooltips for project module buttons", async () => {
		const user = userEvent.setup();
		mockPathname = "/dashboard/sites/site-tooltip/dashboard";
		seedProject("user-tooltip", "site-tooltip", "Tooltip project");
		getProjectNavigationRuntimeForSiteMock.mockResolvedValue({
			flowModuleKey: FLOW_MODULE_KEYS.DEFAULT_CONSTRUCTION,
			productionConfig: null,
			siteName: "Tooltip project",
		});

		render(
			<ProjectProvider userId="user-tooltip">
				<DashboardProjectNavigation
					availableProjects={[{ id: "site-tooltip", name: "Tooltip project" }]}
					organizationLanguage="en"
				/>
			</ProjectProvider>,
		);

		await user.hover(
			await screen.findByRole("link", { name: "Construction journal" }),
		);

		expect(
			await screen.findByText(
				"Review, add, and manage daily construction journal records for this project.",
			),
		).toBeInTheDocument();
	});

	it("applies dark-mode classes to project module button states", async () => {
		mockPathname = "/dashboard/sites/site-dark/timesheets";
		seedProject("user-dark", "site-dark", "Dark mode project");
		getProjectNavigationRuntimeForSiteMock.mockResolvedValue({
			flowModuleKey: FLOW_MODULE_KEYS.DEFAULT_CONSTRUCTION,
			productionConfig: null,
			siteName: "Dark mode project",
		});

		render(
			<ProjectProvider userId="user-dark">
				<DashboardProjectNavigation organizationLanguage="en" />
			</ProjectProvider>,
		);

		expect(
			await screen.findByRole("link", { name: "Construction journal" }),
		).toHaveClass(
			"dark:bg-transparent",
			"dark:border-slate-600",
			"dark:hover:bg-transparent",
		);
		expect(screen.getByRole("link", { name: "Timesheets" })).toHaveClass(
			"dark:bg-emerald-500/12",
			"dark:text-emerald-300",
		);
	});
});

function seedProject(userId: string, id: string, name: string) {
	window.sessionStorage.setItem(
		`project:${userId}`,
		JSON.stringify({ id, name }),
	);
}

it("searches Līmeni projects inside the dropdown and selects a match with the keyboard", async () => {
	mockPathname = "/dashboard/sites/smerla/izpildshemas";
	seedProject("limeni-nav", "smerla", "Šmerļa iela 3");
	const user = userEvent.setup();
	render(
		<ProjectProvider userId="limeni-nav">
			<DashboardProjectNavigation
				searchProjects
				availableProjects={[
					{ id: "smerla", name: "Šmerļa iela 3" },
					{ id: "raudas", name: "Raudas iela, Tukums" },
					{ id: "upb", name: "Hipokrātu iela 2, Rīga (UPB)" },
				]}
				organizationLanguage="lv"
			/>
		</ProjectProvider>,
	);
	await user.click(screen.getByRole("button", { name: "Mainīt projektu" }));
	const input = screen.getByRole("textbox", { name: "Meklēt projektu" });
	await waitFor(() => expect(input).toHaveFocus());
	await user.type(input, "absent");
	expect(screen.getByText("Nav atrasts neviens projekts.")).toBeVisible();
	await user.clear(input);
	await user.type(input, "hipokratu");
	expect(screen.queryByRole("menuitem", { name: /Raudas/ })).not.toBeInTheDocument();
	expect(screen.getByRole("menuitem", { name: /Hipokrātu/ })).toHaveAttribute(
		"href",
		"/dashboard/sites/upb/izpildshemas",
	);
	await user.keyboard("{Enter}");
	expect(screen.queryByRole("menu")).not.toBeInTheDocument();
	expect(window.sessionStorage.getItem("project:limeni-nav")).toContain('"upb"');
});

it("shows opened Līmeni projects ahead of unvisited projects after a reload", async () => {
	const scope = "recent-user:limeni";
	const key = `project-switcher:recent:${scope}`;
	const projects = [
		{ id: "upb", name: "Hipokrātu iela 2" },
		{ id: "raudas", name: "Raudas iela 16" },
		{ id: "smerla", name: "Šmerļa iela 3" },
	];
	window.localStorage.removeItem(key);
	const navigation = (
		<ProjectLoadingProgressProvider enabled={false} cacheScope={scope}>
			<ProjectProvider userId="recent-user">
				<DashboardProjectNavigation
					searchProjects
					availableProjects={projects}
					organizationLanguage="lv"
				/>
			</ProjectProvider>
		</ProjectLoadingProgressProvider>
	);
	mockPathname = "/dashboard/sites/raudas/izpildshemas";
	const firstPage = render(navigation);
	await waitFor(() =>
		expect(window.localStorage.getItem(key)).toBe('["raudas"]'),
	);
	firstPage.unmount();

	mockPathname = "/dashboard/sites/smerla/izpildshemas";
	render(navigation);
	await userEvent
		.setup()
		.click(screen.getByRole("button", { name: "Mainīt projektu" }));
	expect(
		screen.getAllByRole("menuitem").map((item) => item.textContent),
	).toEqual(["Šmerļa iela 3", "Raudas iela 16", "Hipokrātu iela 2"]);
	window.localStorage.removeItem(key);
});

it("opens the selected project's main diary when switching from the standard diary", async () => {
	mockPathname = "/dashboard/sites/sbstomme/legacy-diary";
	seedProject("sb-stomme-nav", "sbstomme", "SB Stomme");
	getProjectNavigationRuntimeForSiteMock.mockResolvedValueOnce({
		productionConfig: null,
		flowModuleKey: FLOW_MODULE_KEYS.SBSTOMME_CONSTRUCTION,
		siteName: "SB Stomme",
	});
	render(
		<ProjectProvider userId="sb-stomme-nav">
			<DashboardProjectNavigation
				availableProjects={[
					{ id: "sbstomme", name: "SB Stomme" },
					{ id: "ordinary", name: "Cits projekts" },
				]}
				organizationLanguage="lv"
			/>
		</ProjectProvider>,
	);

	expect(
		await screen.findByRole("link", { name: "Darbu žurnāls" }),
	).toHaveAttribute("href", "/dashboard/sites/sbstomme/dashboard");
	await userEvent
		.setup()
		.click(screen.getByRole("button", { name: "Mainīt projektu" }));
	expect(screen.getByRole("menuitem", { name: "Cits projekts" })).toHaveAttribute(
		"href",
		"/dashboard/sites/ordinary/dashboard",
	);
});

it.each([
	[FLOW_MODULE_KEYS.SBSTOMME_CONSTRUCTION, true, true],
	[FLOW_MODULE_KEYS.SBSTOMME_CONSTRUCTION, false, false],
	[FLOW_MODULE_KEYS.DEFAULT_CONSTRUCTION, true, false],
] as const)(
	"places the approved organization's summary after Forma 2 in project navigation (%s / %s)",
	async (flowModuleKey, allowed, visible) => {
		const siteId = `summary-${flowModuleKey}-${allowed}`;
		mockPathname = `/dashboard/sites/${siteId}/analytics`;
		getProjectNavigationRuntimeForSiteMock.mockResolvedValue({
			productionConfig: null,
			flowModuleKey,
			siteName: "Projekts",
		});
		const navigationOptions = {
			organizationLanguage: "lv",
			canAccessSbStommeOwner: allowed,
		};
		render(
			<ProjectProvider userId={siteId}>
				<nav aria-label="Galvenā navigācija">
					<DashboardItems organizationLanguage="lv" />
				</nav>
				<nav aria-label="Projekta navigācija">
					<DashboardProjectNavigation {...navigationOptions} />
				</nav>
			</ProjectProvider>,
		);

		const primary = within(
			screen.getByRole("navigation", { name: "Galvenā navigācija" }),
		);
		const project = within(
			screen.getByRole("navigation", { name: "Projekta navigācija" }),
		);
		const forma2 = await project.findByRole("link", { name: "Forma 2" });
		expect(forma2).toHaveAttribute("aria-current", "page");
		expect(primary.queryByRole("link", { name: "Kopsavilkums" })).toBeNull();
		expect(project.queryByRole("link", { name: "Novirzes" })).toBeNull();
		expect(project.queryByRole("link", { name: "Neatbilstības" })).toBeNull();
		const inspections = project.queryByRole("link", { name: "Pieņemšanas kontrole" });
		if (flowModuleKey === FLOW_MODULE_KEYS.SBSTOMME_CONSTRUCTION) {
			expect(inspections).toHaveAttribute("href", `/dashboard/sites/${siteId}/inspections`);
		} else expect(inspections).toBeNull();
		const summary = project.queryByRole("link", { name: "Kopsavilkums" });
		if (visible) {
			expect(summary).toHaveAttribute(
				"href",
				`/dashboard/sites/${siteId}/owner`,
			);
			expect(forma2.nextElementSibling).toBe(summary);
		} else {
			expect(summary).toBeNull();
		}
	},
);

it("keeps the active summary in the selected project and switches to an available project route", async () => {
	mockPathname = "/dashboard/sites/summary-pilot/owner";
	const store = createWorkspaceStore("sb-owner-user", "sb-owner-org");
	render(
		<WorkspaceNavigationContext.Provider
			value={{
				store,
				sbStommeProjectIds: ["summary-pilot", "summary-warehouse"],
				navigate: () => false,
			}}
		>
			<ProjectProvider userId="sb-owner-user">
				<DashboardProjectNavigation
					organizationLanguage="lv"
					canAccessSbStommeOwner
					searchProjects
					availableProjects={[
						{ id: "summary-pilot", name: "Ražošanas ēka" },
						{ id: "summary-warehouse", name: "Noliktava" },
						{ id: "summary-ordinary", name: "Cits projekts" },
					]}
				/>
			</ProjectProvider>
		</WorkspaceNavigationContext.Provider>,
	);

	expect(screen.getByRole("link", { name: "Kopsavilkums" })).toHaveAttribute(
		"aria-current",
		"page",
	);
	expect(screen.getByRole("link", { name: "Forma 2" })).toHaveAttribute(
		"href",
		"/dashboard/sites/summary-pilot/analytics",
	);

	await userEvent
		.setup()
		.click(screen.getByRole("button", { name: "Mainīt projektu" }));
	expect(screen.getByRole("menuitem", { name: "Noliktava" })).toHaveAttribute(
		"href",
		"/dashboard/sites/summary-warehouse/owner",
	);
	expect(
		screen.getByRole("menuitem", { name: "Cits projekts" }),
	).toHaveAttribute("href", "/dashboard/sites/summary-ordinary/dashboard");
});

it.each([
	"/dashboard",
	"/dashboard/sites",
	"/dashboard/settings",
	"/dashboard/owner",
])(
	"hides the organization summary outside project routes (%s)",
	async (pathname) => {
		mockPathname = pathname;
		seedProject("sb-owner-no-project", "summary-pilot", "SB Stomme");
		const navigationOptions = {
			organizationLanguage: "lv",
			canAccessSbStommeOwner: true,
			flowModuleKey: FLOW_MODULE_KEYS.SBSTOMME_CONSTRUCTION,
		};
		render(
			<ProjectProvider userId="sb-owner-no-project">
				<nav aria-label="Projekta navigācija">
					<DashboardProjectNavigation {...navigationOptions} />
				</nav>
				<MobileMenu {...navigationOptions} />
			</ProjectProvider>,
		);
		const desktop = within(
			screen.getByRole("navigation", { name: "Projekta navigācija" }),
		);
		expect(desktop.queryByRole("link", { name: "Kopsavilkums" })).toBeNull();
		expect(desktop.queryByRole("link", { name: "Forma 2" })).toBeNull();
		await userEvent
			.setup()
			.click(screen.getByRole("button", { name: "Darba vide" }));
		expect(screen.queryByRole("menuitem", { name: "Kopsavilkums" })).toBeNull();
		expect(screen.queryByRole("menuitem", { name: "Forma 2" })).toBeNull();
	},
);

it.each([true, false])(
	"places the organization summary after Forma 2 in mobile project navigation for the approved role (%s)",
	async (allowed) => {
		const siteId = `sb-owner-mobile-${allowed}`;
		mockPathname = `/dashboard/sites/${siteId}/dashboard`;
		getProjectNavigationRuntimeForSiteMock.mockResolvedValue({
			productionConfig: null,
			flowModuleKey: FLOW_MODULE_KEYS.SBSTOMME_CONSTRUCTION,
			siteName: "Projekts",
		});
		render(
			<ProjectProvider userId={siteId}>
				<MobileMenu
					organizationLanguage="lv"
					canAccessSbStommeOwner={allowed}
				/>
			</ProjectProvider>,
		);
		await userEvent.setup().click(screen.getByRole("button"));
		const forma2 = await screen.findByRole("menuitem", { name: "Forma 2" });
		const summary = screen.queryByRole("menuitem", { name: "Kopsavilkums" });
		if (allowed) {
			expect(summary).toHaveAttribute(
				"href",
				`/dashboard/sites/${siteId}/owner`,
			);
			expect(forma2.nextElementSibling).toBe(summary);
		} else {
			expect(summary).toBeNull();
		}
	},
);

it("shows Acts for the enabled FIMA project and preserves the Acts route when switching projects", async () => {
  mockPathname = "/dashboard/sites/fima-acts/acts";
  seedProject("acts-nav", "fima-acts", "Olaine");
  render(<ProjectProvider userId="acts-nav"><DashboardProjectNavigation fimaCollaborationEnabled availableProjects={[{id:"fima-acts",name:"Olaine",fimaActsEnabled:true},{id:"fima-main",name:"Main",fimaActsEnabled:true}]} organizationLanguage="lv" /></ProjectProvider>);
  expect(await screen.findByRole("link",{name:"Akti"})).toHaveAttribute("href","/dashboard/sites/fima-acts/acts");
  await userEvent.setup().click(screen.getByRole("button",{name:"Mainīt projektu"}));
  expect(screen.getByRole("menuitem",{name:"Main"})).toHaveAttribute("href","/dashboard/sites/fima-main/acts");
});
it("hides Acts in a non-FIMA project within a FIMA organization",()=>{
  mockPathname = "/dashboard/sites/ordinary/dashboard";
  seedProject("ordinary-nav", "ordinary", "Ordinary");
  render(<ProjectProvider userId="ordinary-nav"><DashboardProjectNavigation fimaCollaborationEnabled availableProjects={[{id:"ordinary",name:"Ordinary",fimaActsEnabled:false}]} organizationLanguage="lv" /></ProjectProvider>);
  expect(screen.queryByRole("link",{name:"Akti"})).not.toBeInTheDocument();
});

it("adds Visi projekti to FIMA's project switcher and preserves the real project selection", async () => {
  mockPathname = "/dashboard/sites/fima-site/dashboard";
  seedProject("fima-nav", "fima-site", "Olaine");
  render(<ProjectProvider userId="fima-nav"><DashboardProjectNavigation fimaCollaborationEnabled availableProjects={[{ id: "fima-site", name: "Olaine" }]} organizationLanguage="lv" /></ProjectProvider>);
  const user = userEvent.setup();
  await user.click(await screen.findByRole("button", { name: "Mainīt projektu" }));
  const link = screen.getByRole("menuitem", { name: "Visi projekti" });
  expect(link).toHaveAttribute("href", "/dashboard/all-projects");
  await user.click(link);
  expect(window.sessionStorage.getItem("project:fima-nav")).toBe(JSON.stringify({ id: "fima-site", name: "Olaine" }));
});
it("shows the FIMA project switcher while viewing the virtual project", async () => {
  mockPathname = "/dashboard/all-projects";
  render(<ProjectProvider userId="fima-virtual"><DashboardProjectNavigation fimaCollaborationEnabled availableProjects={[{ id: "fima-site", name: "Olaine" }]} organizationLanguage="lv" /></ProjectProvider>);
  expect(screen.getByText("Visi projekti")).toBeInTheDocument();
  await userEvent.setup().click(screen.getByRole("button", { name: "Mainīt projektu" }));
  expect(screen.getByRole("menuitem", { name: "Olaine" })).toHaveAttribute("href", "/dashboard/sites/fima-site/dashboard");
});
