import {
	act,
	fireEvent,
	render,
	screen,
	waitFor,
} from "@testing-library/react";
import { getWorkspaceAccess } from "@/components/projects/workspace-access";
import { readReportPeople } from "@/flows/sbstomme-construction/internal-report-data";
import type { ReportPerson } from "@/flows/sbstomme-construction/internal-report-query";
import { SbStommeProjectCacheProvider } from "@/flows/sbstomme-construction/SbStommeProjectCache";
import { prisma } from "@/lib/utils/db";
import ReportsLoading from "./loading";
import ProjectReportsPage, * as reportsPage from "./page";

jest.mock("next/navigation", () => ({
	usePathname: () => "/dashboard/sites/project/reports",
	notFound: () => {
		throw new Error("not found");
	},
}));
jest.mock("@/components/projects/workspace-access", () => ({
	getWorkspaceAccess: jest.fn(),
}));
jest.mock("@/flows/sbstomme-construction/internal-report-data", () => ({
	readReportPeople: jest.fn(),
}));
jest.mock("@/lib/utils/db", () => ({ prisma: {} }));

const descriptor = {
	siteId: "project",
	organizationId: "org",
	userId: "manager",
	name: "Projekts",
	flowModuleKey: "sbstomme-construction" as const,
};
const params = Promise.resolve({ siteId: "project" });
const manager = {
	...descriptor,
	sbStommeRole: "project_manager" as const,
	fimaActs: false,
	fimaForma2: false,
	visualPreload: false,
	constructionWorkspace: false,
};
const people = [
	{ key: "worker:one", name: "Anna Testa", kind: "worker" as const },
];

beforeEach(() => {
	jest.resetAllMocks();
	jest.mocked(getWorkspaceAccess).mockResolvedValue(manager);
	jest.mocked(readReportPeople).mockResolvedValue(people);
});

afterEach(() => jest.restoreAllMocks());

it("offers both customer Excel periods using the selected date and active project", async () => {
	render(await ProjectReportsPage({ params }));
	fireEvent.mouseDown(screen.getByRole("tab", { name: "Izpilde Excel" }), {
		button: 0,
		ctrlKey: false,
	});
	const date = await screen.findByLabelText("Atskaites datums");
	fireEvent.change(date, { target: { value: "2026-01-05" } });
	expect(screen.getByRole("link", { name: "Dienas Excel" })).toHaveAttribute(
		"href",
		"/api/sites/project/sbstomme/reports/client-progress?mode=day&date=2026-01-05",
	);
	expect(screen.getByRole("link", { name: "Nedēļas Excel" })).toHaveAttribute(
		"href",
		"/api/sites/project/sbstomme/reports/client-progress?mode=week&date=2026-01-05",
	);
	fireEvent.change(date, { target: { value: "" } });
	expect(screen.getByRole("button", { name: "Dienas Excel" })).toBeDisabled();
});

it.each(["foreman", "project_manager"] as const)(
	"shows the report builder to an authorized %s and loads only this project's participants",
	async (role) => {
		jest.mocked(getWorkspaceAccess).mockResolvedValue({
			...descriptor,
			sbStommeRole: role,
			fimaActs: false,
			fimaForma2: false,
			visualPreload: false,
			constructionWorkspace: false,
		});
		render(await ProjectReportsPage({ params }));
		expect(
			screen.getByRole("heading", { name: "Atskaites" }),
		).toBeInTheDocument();
		expect(
			await screen.findByRole("checkbox", { name: "Anna Testa" }),
		).toBeChecked();
		expect(readReportPeople).toHaveBeenCalledWith(prisma, "project", "org");
	},
);

it("keeps the inherited dashboard tab title and shows the report shell during route loading", () => {
	expect(reportsPage).not.toHaveProperty("metadata");
	expect(reportsPage).not.toHaveProperty("generateMetadata");
	render(<ReportsLoading />);
	expect(screen.getByRole("heading", { name: "Atskaites" })).toBeVisible();
	expect(screen.getByRole("tab", { name: "Iekšējās Excel" })).toBeVisible();
	expect(screen.getByLabelText("Pārskata mēnesis")).toBeVisible();
	expect(
		screen.getByRole("status", { name: "Ielādē darbiniekus…" }),
	).toBeVisible();
});

it("renders the authorized report form before loading the project participants", async () => {
	const pending = Promise.withResolvers<ReportPerson[]>();
	jest.mocked(readReportPeople).mockReturnValueOnce(pending.promise);
	const page = ProjectReportsPage({ params });
	await act(async () => {});
	expect(readReportPeople).not.toHaveBeenCalled();
	render(await page);
	expect(screen.getByRole("heading", { name: "Atskaites" })).toBeVisible();
	expect(screen.getByRole("tab", { name: "Klienta PDF" })).toBeVisible();
	expect(screen.getByLabelText("Pārskata mēnesis")).toBeVisible();
	expect(
		screen.getByRole("status", { name: "Ielādē darbiniekus…" }),
	).toBeVisible();
	expect(
		screen.getByRole("button", { name: "Eksportēt Excel" }),
	).toBeDisabled();
	await act(async () => pending.resolve(people));
	expect(
		await screen.findByRole("checkbox", { name: "Anna Testa" }),
	).toBeChecked();
	expect(screen.getByRole("button", { name: "Eksportēt Excel" })).toBeEnabled();
});

it("uses cached participants on reopen and refreshes stale data in the background", async () => {
	const at = Date.now();
	jest.spyOn(Date, "now").mockReturnValue(at);
	const page = await ProjectReportsPage({ params });
	const { rerender } = render(
		<SbStommeProjectCacheProvider>{page}</SbStommeProjectCacheProvider>,
	);
	expect(
		await screen.findByRole("checkbox", { name: "Anna Testa" }),
	).toBeChecked();
	rerender(<SbStommeProjectCacheProvider>{null}</SbStommeProjectCacheProvider>);
	rerender(<SbStommeProjectCacheProvider>{page}</SbStommeProjectCacheProvider>);
	expect(screen.getByRole("checkbox", { name: "Anna Testa" })).toBeChecked();
	await act(async () => {});
	expect(readReportPeople).toHaveBeenCalledTimes(1);
	rerender(<SbStommeProjectCacheProvider>{null}</SbStommeProjectCacheProvider>);
	jest.mocked(Date.now).mockReturnValue(at + 31_000);
	const refreshed = Promise.withResolvers<ReportPerson[]>();
	jest.mocked(readReportPeople).mockReturnValueOnce(refreshed.promise);
	rerender(<SbStommeProjectCacheProvider>{page}</SbStommeProjectCacheProvider>);
	expect(screen.getByRole("checkbox", { name: "Anna Testa" })).toBeChecked();
	await waitFor(() => expect(readReportPeople).toHaveBeenCalledTimes(2));
	await act(async () =>
		refreshed.resolve([
			...people,
			{ key: "worker:two", name: "Jānis Testa", kind: "worker" },
		]),
	);
	expect(
		await screen.findByRole("checkbox", { name: "Jānis Testa" }),
	).toBeChecked();
});

it("keeps cached participants scoped to their project when switching workspaces", async () => {
	jest.mocked(getWorkspaceAccess).mockImplementation(async (siteId) => ({
		...manager,
		siteId,
		name: siteId,
	}));
	jest
		.mocked(readReportPeople)
		.mockImplementation(async (_db, siteId) =>
			siteId === "project"
				? people
				: [{ key: "worker:two", name: "Jānis Testa", kind: "worker" }],
		);
	const first = await ProjectReportsPage({ params });
	const second = await ProjectReportsPage({
		params: Promise.resolve({ siteId: "another" }),
	});
	const { rerender } = render(
		<SbStommeProjectCacheProvider>{first}</SbStommeProjectCacheProvider>,
	);
	expect(
		await screen.findByRole("checkbox", { name: "Anna Testa" }),
	).toBeChecked();
	rerender(
		<SbStommeProjectCacheProvider>{second}</SbStommeProjectCacheProvider>,
	);
	expect(
		screen.queryByRole("checkbox", { name: "Anna Testa" }),
	).not.toBeInTheDocument();
	expect(
		await screen.findByRole("checkbox", { name: "Jānis Testa" }),
	).toBeChecked();
	rerender(
		<SbStommeProjectCacheProvider>{first}</SbStommeProjectCacheProvider>,
	);
	expect(screen.getByRole("checkbox", { name: "Anna Testa" })).toBeChecked();
	expect(
		screen.queryByRole("checkbox", { name: "Jānis Testa" }),
	).not.toBeInTheDocument();
	expect(readReportPeople).toHaveBeenCalledTimes(2);
	expect(readReportPeople).toHaveBeenLastCalledWith(prisma, "another", "org");
});

it("rechecks the project authorization before asynchronously loading participants", async () => {
	const page = await ProjectReportsPage({ params });
	jest
		.mocked(getWorkspaceAccess)
		.mockResolvedValue({ ...manager, flowModuleKey: "default-construction" });
	render(page);
	expect(await screen.findByRole("alert")).toHaveTextContent(
		"Neizdevās ielādēt darbiniekus.",
	);
	expect(readReportPeople).not.toHaveBeenCalled();
	expect(
		screen.getByRole("button", { name: "Eksportēt Excel" }),
	).toBeDisabled();
});

it("handles an unavailable participant list with a retry while keeping the form visible", async () => {
	jest.mocked(readReportPeople).mockRejectedValueOnce(new Error("unavailable"));
	render(await ProjectReportsPage({ params }));
	expect(await screen.findByRole("alert")).toHaveTextContent(
		"Neizdevās ielādēt darbiniekus.",
	);
	expect(screen.getByLabelText("Pārskata mēnesis")).toBeVisible();
	expect(
		screen.getByRole("button", { name: "Eksportēt Excel" }),
	).toBeDisabled();
	fireEvent.click(screen.getByRole("button", { name: "Mēģināt vēlreiz" }));
	expect(
		await screen.findByRole("checkbox", { name: "Anna Testa" }),
	).toBeChecked();
});

it("keeps this route unavailable for other construction flows", async () => {
	jest.mocked(getWorkspaceAccess).mockResolvedValue({
		...descriptor,
		flowModuleKey: "default-construction",
		fimaActs: false,
		fimaForma2: false,
		visualPreload: false,
		constructionWorkspace: false,
	});
	await expect(ProjectReportsPage({ params })).rejects.toThrow("not found");
	expect(readReportPeople).not.toHaveBeenCalled();
});
