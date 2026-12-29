import {
	act,
	fireEvent,
	render,
	screen,
	waitFor,
} from "@testing-library/react";
import { getWorkspaceAccess } from "@/components/projects/workspace-access";
import { prisma } from "@/lib/utils/db";
import { readReportPeople } from "./internal-report-data";
import type { ReportPerson } from "./internal-report-query";
import { SbStommeInternalReportBuilder } from "./SbStommeInternalReportBuilder";
import { SbStommeProjectCacheProvider } from "./SbStommeProjectCache";

jest.mock("next/navigation", () => ({
	notFound: () => {
		throw new Error("not found");
	},
}));
jest.mock("@/components/projects/workspace-access", () => ({
	getWorkspaceAccess: jest.fn(),
}));
jest.mock("./internal-report-data", () => ({
	readReportPeople: jest.fn(),
}));
jest.mock("@/lib/utils/db", () => ({ prisma: {} }));

const manager = {
	siteId: "project",
	organizationId: "org",
	userId: "manager",
	name: "Projekts",
	flowModuleKey: "sbstomme-construction" as const,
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

it.each(["foreman", "project_manager"] as const)(
	"keeps the form visible while loading authorized project participants for a %s",
	async (role) => {
		jest
			.mocked(getWorkspaceAccess)
			.mockResolvedValue({ ...manager, sbStommeRole: role });
		const pending = Promise.withResolvers<ReportPerson[]>();
		jest.mocked(readReportPeople).mockReturnValueOnce(pending.promise);
		render(
			<SbStommeInternalReportBuilder siteId="project" managerRole={role} />,
		);
		expect(screen.getByLabelText("Pārskata mēnesis")).toBeVisible();
		expect(
			screen.getByRole("status", { name: "Ielādē darbiniekus…" }),
		).toBeInTheDocument();
		expect(
			screen.getByRole("button", { name: "Eksportēt Excel" }),
		).toBeDisabled();
		await act(async () => pending.resolve(people));
		expect(
			await screen.findByRole("checkbox", { name: "Anna Testa" }),
		).toBeChecked();
		expect(
			screen.getByRole("button", { name: "Eksportēt Excel" }),
		).toBeEnabled();
		expect(readReportPeople).toHaveBeenCalledWith(prisma, "project", "org");
	},
);

it("uses cached participants on reopen and refreshes stale data in the background", async () => {
	const at = Date.now();
	jest.spyOn(Date, "now").mockReturnValue(at);
	const page = (
		<SbStommeInternalReportBuilder
			siteId="project"
			managerRole="project_manager"
		/>
	);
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
	const first = (
		<SbStommeInternalReportBuilder
			key="project"
			siteId="project"
			managerRole="project_manager"
		/>
	);
	const second = (
		<SbStommeInternalReportBuilder
			key="another"
			siteId="another"
			managerRole="project_manager"
		/>
	);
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
	const page = (
		<SbStommeInternalReportBuilder
			siteId="project"
			managerRole="project_manager"
		/>
	);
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
	render(
		<SbStommeInternalReportBuilder
			siteId="project"
			managerRole="project_manager"
		/>,
	);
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
