import {
	fireEvent,
	render,
	screen,
	waitFor,
	within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ComponentProps } from "react";
import { WorkspaceNavigationContext } from "@/components/projects/WorkspaceNavigation";
import { createWorkspaceStore } from "@/components/projects/workspace-store";
import { ProjectProvider } from "@/components/providers/ProjectProvider";
import { LIMENI_ORGANIZATION_ID } from "@/flows/default-construction/lib/diary-photos";
import { ProjectSidebarFrame } from "./ProjectSidebarFrame";

let mockPath = "/dashboard/sites/limeni-1/dashboard";
const mockPrepare = jest.fn();
const mockNavigate = jest.fn((_href: string) => true);
const mockPrefetch = jest.fn();
jest.mock("next/navigation", () => ({
	usePathname: () => mockPath,
	useSearchParams: () => new URLSearchParams(),
	useRouter: () => ({ prefetch: mockPrefetch }),
}));
jest.mock("next/link", () => ({
	__esModule: true,
	default: ({
		onNavigate,
		href,
		onClick,
		prefetch: _prefetch,
		...props
	}: ComponentProps<typeof import("next/link").default>) => (
		<a
			{...props}
			href={String(href)}
			onClick={(e) => {
				e.preventDefault();
				onClick?.(e);
				onNavigate?.({ preventDefault: () => {} });
			}}
		/>
	),
}));
jest.mock("@/lib/production-flow/runtime-server", () => ({
	getProjectNavigationRuntimeForSite: async () => ({
		flowModuleKey: "default-construction",
		productionConfig: null,
		visualEnabled: true,
	}),
}));
jest.mock("@/components/providers/ProjectLoadingProgressProvider", () => ({
	useProjectCacheScope: () => "navigation-test",
}));
jest.mock("@/flows/default-construction/visual/project-sync-client", () => ({
	prefetchConstructionProjectBootstrap: (...args: unknown[]) =>
		mockPrepare(...args),
}));
const projects = [
	{ id: "limeni-1", name: "Šmerļa iela 3" },
	{ id: "limeni-2", name: "Hipokrātu iela 2" },
	{ id: "limeni-3", name: "Raudas iela" },
];
const options = {
	projectIds: projects.map((p) => p.id),
	availableProjects: projects,
	organizationLanguage: "lv",
	canAccessSbStommeOwner: false,
	canAccessFlowConfigAdmin: false,
	canAccessAiEvals: false,
};
const store = createWorkspaceStore("user-1", LIMENI_ORGANIZATION_ID);
function frame() {
	return (
		<ProjectProvider userId="navigation-test">
			<WorkspaceNavigationContext.Provider
				value={{ store, navigate: mockNavigate }}
			>
				<ProjectSidebarFrame
					suite="limeni"
					options={options}
					defaultHeader={<header>Global navigation</header>}
					controls={<button type="button">Profils</button>}
				>
					<main>
						<input aria-label="Draft" />
					</main>
				</ProjectSidebarFrame>
			</WorkspaceNavigationContext.Provider>
		</ProjectProvider>
	);
}
beforeEach(() => {
	jest.clearAllMocks();
	mockPath = "/dashboard/sites/limeni-1/dashboard";
	window.ResizeObserver = jest.fn().mockImplementation(() => ({
		observe: jest.fn(),
		unobserve: jest.fn(),
		disconnect: jest.fn(),
	}));
});
afterEach(() => {
	localStorage.clear();
	sessionStorage.clear();
});
test("Līmeni retains the current view and provides only its project and organization actions", async () => {
	const user = userEvent.setup();
	const { rerender } = render(frame());
	const list = within(screen.getByRole("complementary"));
	expect(await list.findByRole("link", { name: "Forma 2" })).toHaveAttribute(
		"href",
		"/dashboard/sites/limeni-1/analytics",
	);
	for (const name of [
		"Izpildshēmas",
		"Izmaksu dinamika",
		"Noliktava",
		"Projekta iestatījumi",
		"Grafiks",
		"Projektu salīdzinājums",
		"Materiālu patēriņš",
	])
		expect(list.getByRole("link", { name })).toBeVisible();
	for (const name of [
		"Budget",
		"Instrumenti",
		"Atskaites",
		"Flow configs",
		"Kopsavilkums",
	])
		expect(list.queryByRole("link", { name })).toBeNull();
	const diary = list.getByRole("link", { name: "Būvdarbu žurnāls" });
	expect(diary).toHaveAttribute("aria-current", "page");
	expect(screen.getByRole("button", { name: "Profils" })).toBeVisible();
	fireEvent.change(screen.getByLabelText("Draft"), {
		target: { value: "Edited" },
	});
	await user.click(list.getByRole("button", { name: "Sakļaut izvēlni" }));
	expect(localStorage.getItem("limeni:sidebar-collapsed")).toBe("true");
	expect(localStorage.getItem("sb-stomme:sidebar-collapsed")).toBeNull();
	expect(
		list.getByRole("link", { name: "Būvdarbu žurnāls" }),
	).toHaveTextContent("");
	await user.click(list.getByRole("link", { name: "Grafiks" }));
	expect(
		mockNavigate.mock.calls.some((call) => call[0] === "/dashboard/grafiks"),
	).toBe(true);
	for (const path of [
		"/dashboard/grafiks",
		"/dashboard/sites/other/dashboard",
		"/dashboard",
	]) {
		mockPath = path;
		rerender(frame());
		expect(screen.queryByRole("complementary")).toBeNull();
		expect(screen.getByText("Global navigation")).toBeVisible();
		expect(screen.getByLabelText("Draft")).toHaveValue("Edited");
	}
});
test("the project picker preserves the section, recent order, accent-insensitive search and scoped preloading", async () => {
	const user = userEvent.setup();
	localStorage.setItem(
		"project-switcher:recent:navigation-test",
		JSON.stringify(["limeni-3"]),
	);
	mockPath = "/dashboard/sites/limeni-1/izpildshemas";
	render(frame());
	expect(
		await screen.findByRole("link", { name: "Izpildshēmas" }),
	).toHaveAttribute("aria-current", "page");
	await user.click(screen.getByRole("button", { name: "Mainīt projektu" }));
	const items = await screen.findAllByRole("menuitem");
	expect(items.map((i) => i.textContent)).toEqual([
		"Šmerļa iela 3",
		"Raudas iela",
		"Hipokrātu iela 2",
	]);
	const input = screen.getByRole("textbox", { name: "Meklēt projektu" });
	await user.type(input, "hipokratu");
	const next = screen.getByRole("menuitem", { name: "Hipokrātu iela 2" });
	expect(next).toHaveAttribute(
		"href",
		"/dashboard/sites/limeni-2/izpildshemas",
	);
	await user.click(next);
	expect(mockPrepare).toHaveBeenCalledWith("limeni-2", "navigation-test");
});
test("the mobile drawer closes after selecting a section", async () => {
	const user = userEvent.setup();
	render(frame());
	await screen.findByRole("link", { name: "Forma 2" });
	await user.click(
		screen.getByRole("button", { name: "Atvērt projekta izvēlni" }),
	);
	const drawer = await screen.findByRole("dialog", {
		name: "Projekta sadaļas",
	});
	expect(drawer).toHaveClass("limeni-suite");
	await user.click(within(drawer).getByRole("link", { name: "Forma 2" }));
	await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
	expect(
		mockNavigate.mock.calls.some(
			(call) => call[0] === "/dashboard/sites/limeni-1/analytics",
		),
	).toBe(true);
});
