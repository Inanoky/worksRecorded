/** @jest-environment node */
import { getWorkspaceRouteContext } from "@/components/projects/workspace-access";
import { requireForma2FlowAccess } from "@/flows/default-construction/backend/forma2-access";
import { readAuthorizedForma2Results } from "@/flows/default-construction/backend/forma2-data-read";
import { readApprovedProjectActor } from "@/flows/sbstomme-construction/access";
import { GET } from "./route";

jest.mock("@/components/projects/workspace-access", () => ({
  getWorkspaceRouteContext: jest.fn(),
}));
jest.mock("@/flows/default-construction/backend/forma2-access", () => ({
  requireForma2FlowAccess: jest.fn(),
}));
jest.mock("@/flows/default-construction/backend/forma2-data-read", () => ({
  readAuthorizedForma2Results: jest.fn(),
}));
jest.mock("@/flows/sbstomme-construction/access", () => ({
  readApprovedProjectActor: jest.fn(),
}));
jest.mock("@/lib/utils/db", () => ({ prisma: {} }));

const access = {
  descriptor: {
    siteId: "pilot",
    organizationId: "myorg",
    userId: "manager",
    name: "Pilotprojekts",
    flowModuleKey: "sbstomme-construction",
    sbStommeRole: "foreman",
  },
  organizationLanguage: "lv",
  bisCaseId: null,
  bisCaseNumber: null,
  siteDiaryRecordsMap: { Work: {} },
} as const;
const results = {
  siteName: "Pilotprojekts",
  document: null,
  resultRows: [],
  clientCosts: { positions: [], sources: [], allocations: [] },
};

function read() {
  return GET(new Request("http://localhost/api/sites/pilot/sbstomme/forma2"), {
    params: Promise.resolve({ siteId: "pilot" }),
  });
}

beforeEach(() => {
  jest.resetAllMocks();
  jest.mocked(getWorkspaceRouteContext).mockResolvedValue(access);
  jest.mocked(readAuthorizedForma2Results).mockResolvedValue(results);
  jest.mocked(readApprovedProjectActor).mockResolvedValue(null);
});

it("reuses the project grant and passes its organization into the scoped result reader", async () => {
  const response = await read();
  expect(response.status).toBe(200);
  expect(response.headers.get("cache-control")).toBe("private, no-store");
  await expect(response.json()).resolves.toEqual({
    data: results,
    organizationLanguage: "lv",
    readOnly: true,
    canDeleteImport: false,
    canManageNonconformities: true,
  });
  expect(getWorkspaceRouteContext).toHaveBeenCalledWith("pilot");
  expect(requireForma2FlowAccess).not.toHaveBeenCalled();
  expect(readApprovedProjectActor).not.toHaveBeenCalled();
  expect(readAuthorizedForma2Results).toHaveBeenCalledWith(
    "pilot",
    {
      siteName: "Pilotprojekts",
      siteDiaryRecordsMap: { Work: {} },
      bisCaseId: null,
      sbStommeOrganizationId: "myorg",
    },
    expect.anything(),
  );
});

it("denies missing access before reading any Forma 2 data", async () => {
  jest
    .mocked(getWorkspaceRouteContext)
    .mockRejectedValue(new Error("not found"));
  expect((await read()).status).toBe(403);
  expect(readAuthorizedForma2Results).not.toHaveBeenCalled();
});

it.each([
  ["project_manager", false],
  [undefined, true],
] as const)(
  "uses the workspace's verified read and edit rules (%s)",
  async (sbStommeRole, readOnly) => {
    jest.mocked(getWorkspaceRouteContext).mockResolvedValue({
      ...access,
      descriptor: { ...access.descriptor, sbStommeRole },
    });
    const response = await read();
    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toMatchObject({
      readOnly,
      canDeleteImport: !readOnly,
      canManageNonconformities: sbStommeRole === "project_manager",
    });
    expect(readAuthorizedForma2Results).toHaveBeenCalledWith(
      "pilot",
      expect.objectContaining({ sbStommeOrganizationId: "myorg" }),
      expect.anything(),
    );
    expect(requireForma2FlowAccess).not.toHaveBeenCalled();
    expect(readApprovedProjectActor).not.toHaveBeenCalled();
  },
);
