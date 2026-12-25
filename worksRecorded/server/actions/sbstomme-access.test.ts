import { approvedActor, listSbStommeWorkerProjects } from "@/flows/sbstomme-construction/access";
import { DEIVIDS_ORGANIZATION_ID } from "@/lib/client-flows/constants";

const mockDb = {
  $transaction: jest.fn(),
  site: { findUnique: jest.fn(), findFirst: jest.fn(), findMany: jest.fn() },
  flowAssignment: { findUnique: jest.fn() },
  sbStommeProjectMember: {
    findFirst: jest.fn(),
    findMany: jest.fn(),
    upsert: jest.fn(),
    updateMany: jest.fn(),
  },
  user: { findFirst: jest.fn(), findMany: jest.fn() },
  workers: { findFirst: jest.fn(), findMany: jest.fn() },
};

jest.mock("@/lib/utils/db", () => ({ prisma: mockDb }));
jest.mock("@/lib/utils/requireUser", () => ({
  requireUser: async () => ({ id: "actor" }),
}));

import {
  getSbStommeTeam,
  setSbStommeMember,
} from "./sbstomme-access";

const approval = { approvedAt: new Date(), approvedByUserId: "manager" };
const worker = { kind: "worker", role: "worker", id: "w" } as const;
const user = { kind: "user", role: "foreman", id: "u" } as const;

beforeEach(() => {
  jest.resetAllMocks();
  mockDb.$transaction.mockImplementation((fn) => fn(mockDb));
  mockDb.site.findUnique.mockImplementation(async ({ where }) => ({
    organizationId:
      where.id === "other" ? "another-org" : DEIVIDS_ORGANIZATION_ID,
  }));
  mockDb.site.findFirst.mockResolvedValue(null);
  mockDb.flowAssignment.findUnique.mockResolvedValue({
    organizationId: DEIVIDS_ORGANIZATION_ID,
    enabled: true,
    flowModuleKey: "sbstomme-construction",
    defaultConstructionProfile: "auto:site",
  });
  mockDb.sbStommeProjectMember.findFirst.mockResolvedValue({
    role: "foreman",
    ...approval,
  });
  mockDb.workers.findFirst.mockResolvedValue({ whatsappLanguage: "ru" });
  mockDb.site.findMany.mockResolvedValue([]);
  mockDb.workers.findMany.mockResolvedValue([]);
});

it("lists every project in the worker's active SB Stomme organization without project grants", async () => {
  const db = mockDb as unknown as Parameters<typeof listSbStommeWorkerProjects>[0];
  const projects = [
    { id: "site", name: "Pirmais projekts" },
    { id: "second", name: "Otrais projekts" },
  ];
  mockDb.site.findMany.mockResolvedValue(projects);
  mockDb.sbStommeProjectMember.findMany.mockResolvedValue([]);
  await expect(listSbStommeWorkerProjects(db, DEIVIDS_ORGANIZATION_ID, "w"))
    .resolves.toEqual(projects.map((project) => ({ ...project, language: "ru" })));
  expect(mockDb.site.findMany).toHaveBeenCalledWith({
    where: { organizationId: DEIVIDS_ORGANIZATION_ID },
    orderBy: [{ name: "asc" }, { id: "asc" }],
    select: { id: true, name: true },
  });
  expect(mockDb.workers.findFirst).toHaveBeenCalledWith({
    where: {
      id: "w",
      OR: [
        { organizationId: DEIVIDS_ORGANIZATION_ID },
        { organizationId: null, Site: { organizationId: DEIVIDS_ORGANIZATION_ID } },
      ],
    },
    select: { whatsappLanguage: true },
  });
  expect(mockDb.sbStommeProjectMember.findMany).not.toHaveBeenCalled();
  await expect(listSbStommeWorkerProjects(db, "another-org", "w")).resolves.toEqual([]);
  mockDb.workers.findFirst.mockResolvedValueOnce(null);
  await expect(listSbStommeWorkerProjects(db, DEIVIDS_ORGANIZATION_ID, "removed"))
    .resolves.toEqual([]);
  mockDb.flowAssignment.findUnique.mockResolvedValueOnce(null);
  await expect(listSbStommeWorkerProjects(db, DEIVIDS_ORGANIZATION_ID, "w"))
    .resolves.toEqual([]);
  expect(mockDb.site.findMany).toHaveBeenCalledTimes(1);
});

it("validates organization membership and the selected project again for worker submissions", async () => {
  const db = mockDb as unknown as Parameters<typeof approvedActor>[0];
  for (const siteId of ["site", "second"]) {
    await expect(approvedActor(db, siteId, worker, DEIVIDS_ORGANIZATION_ID)).resolves.toMatchObject({
      actor: { role: "worker", siteId, workerId: "w" }, language: "ru",
    });
  }
  await expect(approvedActor(db, "other", worker, DEIVIDS_ORGANIZATION_ID)).resolves.toBeNull();
  mockDb.workers.findFirst.mockResolvedValueOnce(null);
  await expect(approvedActor(db, "site", worker, DEIVIDS_ORGANIZATION_ID)).resolves.toBeNull();
  expect(mockDb.sbStommeProjectMember.findFirst).not.toHaveBeenCalled();
});

it("lists the organization roster for a foreman and filters project grants to designated inspectors", async () => {
  mockDb.workers.findMany.mockResolvedValue([
    { id: "w", name: "Jānis", surname: "Testa", phone: "123", whatsappLanguage: "ru", sbStommeProjectMemberships: [] },
    { id: "i", name: "Ieva", surname: "Testa", phone: "456", whatsappLanguage: "lv", sbStommeProjectMemberships: [{ id: "inspection-grant" }] },
  ]);
  await expect(getSbStommeTeam("site")).resolves.toMatchObject({
    workers: [
      { id: "w", whatsappLanguage: "ru", canSubmitInspection: false },
      { id: "i", whatsappLanguage: "lv", canSubmitInspection: true },
    ],
  });
  expect(mockDb.workers.findMany).toHaveBeenCalledWith(expect.objectContaining({
    where: { OR: [
      { organizationId: DEIVIDS_ORGANIZATION_ID },
      { organizationId: null, Site: { organizationId: DEIVIDS_ORGANIZATION_ID } },
    ] },
    select: expect.objectContaining({ sbStommeProjectMemberships: {
      where: {
        siteId: "site", userId: null, role: "worker", canSubmitInspection: true,
        approvedAt: { not: null }, approvedByUserId: { not: null },
      },
      select: { id: true },
    } }),
  }));
});

it("rejects obsolete worker project assignments before any mutation", async () => {
  await expect(setSbStommeMember("site", worker as never)).rejects.toThrow();
  await expect(setSbStommeMember("site", { ...worker, role: null } as never)).rejects.toThrow();
  expect(mockDb.sbStommeProjectMember.upsert).not.toHaveBeenCalled();
  expect(mockDb.sbStommeProjectMember.updateMany).not.toHaveBeenCalled();
});

it("keeps the web roster and role grants away from foremen", async () => {
  expect((await getSbStommeTeam("site")).users).toEqual([]);
  expect(mockDb.user.findMany).not.toHaveBeenCalled();
  await expect(setSbStommeMember("site", user)).rejects.toThrow();
  expect(mockDb.sbStommeProjectMember.upsert).not.toHaveBeenCalled();
});

it("allows managers to grant access to active users of this organization only", async () => {
  mockDb.sbStommeProjectMember.findFirst.mockResolvedValue({
    role: "project_manager",
    ...approval,
  });
  mockDb.user.findFirst
    .mockResolvedValueOnce(null)
    .mockResolvedValueOnce({ id: "u" });
  await expect(setSbStommeMember("site", user)).rejects.toThrow();
  await expect(
    setSbStommeMember("site", { ...user, id: "actor" }),
  ).rejects.toThrow();
  await setSbStommeMember("site", user);
  expect(mockDb.user.findFirst).toHaveBeenCalledWith(
    expect.objectContaining({
      where: {
        id: "u",
        organizationId: DEIVIDS_ORGANIZATION_ID,
        status: "active",
      },
    }),
  );
  expect(mockDb.sbStommeProjectMember.upsert).toHaveBeenCalledTimes(1);
});

it("denies missing, revoked or worker memberships and out-of-scope sites", async () => {
  await expect(getSbStommeTeam("other")).rejects.toThrow();
  mockDb.sbStommeProjectMember.findFirst
    .mockResolvedValueOnce(null)
    .mockResolvedValueOnce({ role: "worker" });
  await expect(getSbStommeTeam("site")).rejects.toThrow();
  await expect(setSbStommeMember("site", user)).rejects.toThrow();
  mockDb.flowAssignment.findUnique.mockResolvedValue(null);
  await expect(setSbStommeMember("site", user)).rejects.toThrow();
  expect(mockDb.sbStommeProjectMember.upsert).not.toHaveBeenCalled();
  expect(mockDb.workers.findMany).not.toHaveBeenCalled();
});

it("lets the active project owner of a newly assigned organization manage Team", async () => {
  mockDb.site.findUnique.mockResolvedValue({ organizationId: "new-org" });
  mockDb.flowAssignment.findUnique.mockResolvedValue({
    organizationId: "new-org",
    enabled: true,
    flowModuleKey: "sbstomme-construction",
  });
  mockDb.sbStommeProjectMember.findFirst.mockResolvedValue(null);
  mockDb.site.findFirst.mockResolvedValue({ id: "site" });
  mockDb.user.findMany.mockResolvedValue([]);
  await expect(getSbStommeTeam("site")).resolves.toMatchObject({
    actor: { role: "project_manager", userId: "actor", siteId: "site" },
  });
  expect(mockDb.site.findFirst).toHaveBeenCalledWith({
    where: {
      id: "site",
      organizationId: "new-org",
      userId: "actor",
      organization: { users: { some: { id: "actor", status: "active" } } },
    },
    select: { id: true },
  });
});

it("keeps an explicit project revocation effective for the project owner", async () => {
  mockDb.site.findFirst.mockResolvedValue({ id: "site" });
  mockDb.user.findMany.mockResolvedValue([]);
  mockDb.sbStommeProjectMember.findFirst.mockResolvedValue({
    role: "project_manager",
    approvedAt: null,
    approvedByUserId: null,
  });
  await expect(getSbStommeTeam("site")).rejects.toThrow(
    "Nav piekļuves projektam.",
  );
  expect(mockDb.site.findFirst).not.toHaveBeenCalled();
});
