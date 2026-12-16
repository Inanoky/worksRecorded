import { redirect } from "next/navigation";
import { getWorkspaceAccess } from "@/components/projects/workspace-access";
import { getSbStommeOwnerAccess } from "@/flows/sbstomme-construction/owner-access";
import ProjectOwnerPage from "./page";

jest.mock("next/navigation", () => ({
  notFound: () => {
    throw new Error("not found");
  },
  redirect: jest.fn((path: string) => {
    throw new Error(`redirect ${path}`);
  }),
}));
jest.mock("@/components/projects/workspace-access", () => ({
  getWorkspaceAccess: jest.fn(),
}));
jest.mock("@/flows/sbstomme-construction/owner-access", () => ({
  getSbStommeOwnerAccess: jest.fn(),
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
  jest.mocked(getSbStommeOwnerAccess).mockResolvedValue(null);
});

it("redirects an approved project manager to the organization summary", async () => {
  jest
    .mocked(getSbStommeOwnerAccess)
    .mockResolvedValue({ organizationId: "myorg" });
  await expect(ProjectOwnerPage({ params })).rejects.toThrow(
    "redirect /dashboard/owner",
  );
  expect(redirect).toHaveBeenCalledWith("/dashboard/owner");
  expect(getWorkspaceAccess).toHaveBeenCalledWith("pilot");
  expect(getSbStommeOwnerAccess).toHaveBeenCalledWith("owner", "myorg");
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
  expect(getSbStommeOwnerAccess).not.toHaveBeenCalled();
});
