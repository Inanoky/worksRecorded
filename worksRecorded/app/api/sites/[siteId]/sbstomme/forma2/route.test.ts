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

it("keeps the existing Forma 2 read rules on MyOrg projects outside the pilot", async () => {
  jest.mocked(getWorkspaceRouteContext).mockResolvedValue({
    ...access,
    descriptor: { ...access.descriptor, sbStommeRole: undefined },
  });
  jest.mocked(requireForma2FlowAccess).mockResolvedValue({ sbStomme: false });
  const response = await read();
  expect(response.status).toBe(200);
  await expect(response.json()).resolves.toMatchObject({
    canDeleteImport: false,
  });
  expect(requireForma2FlowAccess).toHaveBeenCalledWith(
    "manager",
    "pilot",
    "myorg",
    "read",
  );
  expect(readAuthorizedForma2Results).toHaveBeenCalledWith(
    "pilot",
    expect.objectContaining({ sbStommeOrganizationId: null }),
    expect.anything(),
  );
  jest.mocked(requireForma2FlowAccess).mockRejectedValue(new Error("denied"));
  expect((await read()).status).toBe(403);
  expect(readAuthorizedForma2Results).toHaveBeenCalledTimes(1);
});

it.each(["project_manager", undefined] as const)(
  "shows delete permissions for an approved project manager (%s)",
  async (sbStommeRole) => {
    jest.mocked(getWorkspaceRouteContext).mockResolvedValue({
      ...access,
      descriptor: { ...access.descriptor, sbStommeRole },
    });
    jest.mocked(readApprovedProjectActor).mockResolvedValue({
      organizationId: "myorg",
      actor: { role: "project_manager", siteId: "pilot", userId: "manager" },
    });

    const response = await read();
    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toMatchObject({
      readOnly: false,
      canDeleteImport: true,
    });
    expect(requireForma2FlowAccess).not.toHaveBeenCalled();
  },
);
