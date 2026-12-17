import { render, screen, within } from "@testing-library/react";
import { getWorkspaceAccess } from "@/components/projects/workspace-access";
import { getSbStommeOwnerProjects } from "@/flows/sbstomme-construction/owner-data";
import ProjectOwnerPage from "./page";

jest.mock("next/navigation", () => ({
  notFound: () => {
    throw new Error("not found");
  },
}));
jest.mock("@/components/projects/workspace-access", () => ({
  getWorkspaceAccess: jest.fn(),
}));
jest.mock("@/flows/sbstomme-construction/owner-data", () => ({
  getSbStommeOwnerProjects: jest.fn(),
}));

const workspace = {
  siteId: "pilot",
  organizationId: "myorg",
  userId: "owner",
  name: "Pilotprojekts",
  flowModuleKey: "sbstomme-construction",
  sbStommeRole: "project_manager",
} as const;
const params = Promise.resolve({ siteId: workspace.siteId });

beforeEach(() => {
  jest.clearAllMocks();
  jest.mocked(getWorkspaceAccess).mockResolvedValue(workspace);
  jest.mocked(getSbStommeOwnerProjects).mockResolvedValue(null);
});

it("renders the organization summary at the selected project's owner route", async () => {
  jest.mocked(getSbStommeOwnerProjects).mockResolvedValue([
    {
      id: "pilot",
      name: "Ražošanas ēka",
      latestEntryDate: "2026-12-15",
      entryCount: 12,
      approvedMinutes: 165,
      pendingCount: 3,
      plannedPositions: 8,
      finishedPositions: 2,
      startedPositions: 1,
    },
    {
      id: "warehouse",
      name: "Noliktava",
      latestEntryDate: null,
      entryCount: 0,
      approvedMinutes: null,
      pendingCount: 0,
      plannedPositions: 0,
      finishedPositions: 0,
      startedPositions: 0,
    },
  ]);

  render(await ProjectOwnerPage({ params }));
  expect(getWorkspaceAccess).toHaveBeenCalledWith("pilot");
  expect(getSbStommeOwnerProjects).toHaveBeenCalledWith("owner", "myorg");
  expect(screen.getByRole("heading", { name: "Kopsavilkums" })).toBeVisible();
  const projects = within(
    screen.getByRole("list", { name: "SB Stomme projekti" }),
  );
  expect(projects.getByText("2 no 8 pabeigtas")).toBeInTheDocument();
  expect(projects.getByText("Nav plānoto Forma 2 apjomu")).toBeInTheDocument();
  expect(projects.getByText("2 h 45 min")).toBeInTheDocument();
  expect(
    projects.getByRole("link", { name: /Paveiktie darbi.*Ražošanas ēka/ }),
  ).toHaveAttribute("href", "/dashboard/sites/pilot/siteDiary");
  expect(
    projects.getByRole("link", { name: /Atskaites.*Noliktava/ }),
  ).toHaveAttribute("href", "/dashboard/sites/warehouse/analytics");
});

it("requires owner access even when the user can open the selected project", async () => {
  jest
    .mocked(getWorkspaceAccess)
    .mockResolvedValue({ ...workspace, sbStommeRole: "foreman" });
  await expect(ProjectOwnerPage({ params })).rejects.toThrow("not found");
});

it("denies opening the owner route in a different project flow", async () => {
  jest
    .mocked(getWorkspaceAccess)
    .mockResolvedValue({ ...workspace, flowModuleKey: "default-construction" });
  await expect(ProjectOwnerPage({ params })).rejects.toThrow("not found");
  expect(getSbStommeOwnerProjects).not.toHaveBeenCalled();
});
