import { approvedActor } from "@/flows/sbstomme-construction/access";
import { readSbStommeDiary } from "@/flows/sbstomme-construction/diary-data";
import { DEIVIDS_ORGANIZATION_ID } from "@/lib/client-flows/constants";
import { getAuthorizedProjectSite } from "@/lib/projects/authorized-project-site";
import { getSbStommeDiary } from "./sbstomme-diary";

const mockTx = { flowAssignment: { findUnique: jest.fn() } };

jest.mock("@/lib/utils/db", () => ({
  prisma: {
    $transaction: (read: (tx: typeof mockTx) => unknown) => read(mockTx),
  },
}));
jest.mock("@/lib/utils/requireUser", () => ({
  requireUser: async () => ({ id: "viewer" }),
}));
jest.mock("@/lib/projects/authorized-project-site", () => ({
  getAuthorizedProjectSite: jest.fn(),
}));
jest.mock("@/flows/sbstomme-construction/access", () => ({
  approvedActor: jest.fn(),
}));
jest.mock("@/flows/sbstomme-construction/diary-data", () => ({
  readSbStommeDiary: jest.fn(),
}));

const assignment = {
  organizationId: DEIVIDS_ORGANIZATION_ID,
  flowModuleKey: "sbstomme-construction",
  enabled: true,
  defaultConstructionProfile: "default:pilot",
};
const snapshot = { projectName: "Project", tasks: [], entries: [] };

beforeEach(() => {
  jest.resetAllMocks();
  jest.mocked(getAuthorizedProjectSite).mockResolvedValue({
    id: "project",
    name: "Project",
    organizationId: DEIVIDS_ORGANIZATION_ID,
    organization: null,
    bisCaseId: null,
    bisCaseNumber: null,
    siteDiaryRecordsMap: null,
  });
  mockTx.flowAssignment.findUnique.mockResolvedValue(assignment);
  jest.mocked(readSbStommeDiary).mockResolvedValue(snapshot);
});

it.each(["sibling", "new-project"])(
  "reads %s with its existing organization access",
  async (siteId) => {
    await expect(getSbStommeDiary(siteId)).resolves.toEqual({
      snapshot,
      canManageTeam: false,
    });
    expect(getAuthorizedProjectSite).toHaveBeenCalledWith(
      "viewer",
      siteId,
      mockTx,
    );
    expect(approvedActor).not.toHaveBeenCalled();
    expect(readSbStommeDiary).toHaveBeenCalledWith(
      mockTx,
      siteId,
      DEIVIDS_ORGANIZATION_ID,
    );
  },
);

it("keeps the approved manager requirement for the selected pilot site", async () => {
  jest.mocked(approvedActor).mockResolvedValueOnce(null);
  await expect(getSbStommeDiary("pilot")).rejects.toThrow("Nav piekļuves");
  expect(readSbStommeDiary).not.toHaveBeenCalled();

  jest.mocked(approvedActor).mockResolvedValueOnce({
    organizationId: DEIVIDS_ORGANIZATION_ID,
    actor: { role: "foreman", siteId: "pilot", userId: "viewer" },
  });
  await expect(getSbStommeDiary("pilot")).resolves.toEqual({
    snapshot,
    canManageTeam: true,
  });
});

it("rejects a project outside the user's access or the active assignment", async () => {
  jest.mocked(getAuthorizedProjectSite).mockResolvedValueOnce(null);
  await expect(getSbStommeDiary("foreign")).rejects.toThrow("Nav piekļuves");
  expect(mockTx.flowAssignment.findUnique).not.toHaveBeenCalled();

  mockTx.flowAssignment.findUnique.mockResolvedValueOnce({
    ...assignment,
    enabled: false,
  });
  await expect(getSbStommeDiary("sibling")).rejects.toThrow("Nav piekļuves");
  expect(readSbStommeDiary).not.toHaveBeenCalled();
});
