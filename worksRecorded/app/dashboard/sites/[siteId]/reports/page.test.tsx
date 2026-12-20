import { render, screen } from "@testing-library/react";
import { getWorkspaceAccess } from "@/components/projects/workspace-access";
import { readReportPeople } from "@/flows/sbstomme-construction/internal-report-data";
import { prisma } from "@/lib/utils/db";
import ProjectReportsPage from "./page";

jest.mock("next/navigation", () => ({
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

beforeEach(() => {
	jest.resetAllMocks();
	jest
		.mocked(readReportPeople)
		.mockResolvedValue([
			{ key: "worker:one", name: "Anna Testa", kind: "worker" },
		]);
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
		expect(screen.getByRole("checkbox", { name: "Anna Testa" })).toBeChecked();
		expect(readReportPeople).toHaveBeenCalledWith(prisma, "project", "org");
	},
);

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
