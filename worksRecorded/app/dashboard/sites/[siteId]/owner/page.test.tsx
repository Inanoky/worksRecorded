import { render, screen } from "@testing-library/react";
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
  jest.resetAllMocks();
  jest.mocked(getWorkspaceAccess).mockResolvedValue(workspace);
});

it("opens the organization owner's overview in the selected project's route", async () => {
  jest.mocked(getSbStommeOwnerProjects).mockResolvedValue([]);
  render(await ProjectOwnerPage({ params }));
  expect(
    screen.getByRole("heading", { name: "Projektu progress" }),
  ).toBeVisible();
  expect(getWorkspaceAccess).toHaveBeenCalledWith("pilot");
  expect(getSbStommeOwnerProjects).toHaveBeenCalledWith("owner", "myorg");
});

it("requires owner access even when the user can open the selected project", async () => {
  jest
    .mocked(getWorkspaceAccess)
    .mockResolvedValue({ ...workspace, sbStommeRole: "foreman" });
  jest.mocked(getSbStommeOwnerProjects).mockResolvedValue(null);
  await expect(ProjectOwnerPage({ params })).rejects.toThrow("not found");
});

it("denies opening the owner route in a different project flow", async () => {
  jest
    .mocked(getWorkspaceAccess)
    .mockResolvedValue({ ...workspace, flowModuleKey: "default-construction" });
  await expect(ProjectOwnerPage({ params })).rejects.toThrow("not found");
  expect(getSbStommeOwnerProjects).not.toHaveBeenCalled();
});
