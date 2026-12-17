import { listApprovedSbStommeWorkerProjects } from "@/flows/sbstomme-construction/access";
import { DEIVIDS_ORGANIZATION_ID } from "@/lib/client-flows/constants";

const mockDb = {
  $transaction: jest.fn(),
  site: { findUnique: jest.fn(), findFirst: jest.fn() },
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
  setSbStommeWorkerLanguage,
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
  mockDb.workers.findFirst.mockResolvedValue({ id: "w", phone: "123" });
  mockDb.workers.findMany.mockResolvedValue([]);
});

it("checks active project membership and records who approved the worker", async () => {
  await setSbStommeMember("site", worker);
  expect(mockDb.sbStommeProjectMember.findFirst).toHaveBeenCalledWith(
    expect.objectContaining({
      select: { role: true, approvedAt: true, approvedByUserId: true },
      where: {
        userId: "actor",
        workerId: null,
        user: { organizationId: DEIVIDS_ORGANIZATION_ID, status: "active" },
        siteId: "site",
        site: { organizationId: DEIVIDS_ORGANIZATION_ID },
      },
    }),
  );
  expect(mockDb.workers.findFirst).toHaveBeenCalledWith(
    expect.objectContaining({
      where: {
        id: "w",
        organizationId: DEIVIDS_ORGANIZATION_ID,
        OR: [
          { siteId: "site" },
          {
            sbStommeProjectMemberships: {
              some: { siteId: "site", role: "worker", userId: null },
            },
          },
        ],
      },
    }),
  );
  expect(mockDb.sbStommeProjectMember.upsert).toHaveBeenCalledWith(
    expect.objectContaining({
      create: {
        siteId: "site",
        workerId: "w",
        userId: null,
        role: "worker",
        approvedAt: expect.any(Date),
        approvedByUserId: "actor",
      },
    }),
  );
});

it("revokes without deleting the worker or unrelated project access", async () => {
  await setSbStommeMember("site", { ...worker, role: null });
  expect(mockDb.sbStommeProjectMember.updateMany).toHaveBeenCalledWith({
    where: { siteId: "site", workerId: "w", userId: null },
    data: { approvedAt: null, approvedByUserId: null },
  });
});

it("lets a project manager approve the same organization worker outside the old pilot", async () => {
  mockDb.flowAssignment.findUnique.mockResolvedValue({
    organizationId: DEIVIDS_ORGANIZATION_ID,
    enabled: true,
    flowModuleKey: "sbstomme-construction",
    defaultConstructionProfile: "auto:site",
  });
  mockDb.sbStommeProjectMember.findFirst.mockResolvedValue({
    role: "project_manager",
    ...approval,
  });
  mockDb.workers.findFirst.mockResolvedValue({
    id: "w",
    siteId: "site",
    phone: "123",
  });
  await setSbStommeMember("second", worker);
  expect(mockDb.workers.findFirst).toHaveBeenCalledWith(
    expect.objectContaining({
      where: { id: "w", organizationId: DEIVIDS_ORGANIZATION_ID },
    }),
  );
  expect(mockDb.sbStommeProjectMember.upsert).toHaveBeenCalledWith(
    expect.objectContaining({
      where: { siteId_workerId: { siteId: "second", workerId: "w" } },
      create: expect.objectContaining({
        approvedByUserId: "actor",
        approvedAt: expect.any(Date),
      }),
    }),
  );
});

it("lists approved worker memberships in the assigned organization regardless of the previous pilot", async () => {
  mockDb.flowAssignment.findUnique.mockResolvedValue({
    organizationId: DEIVIDS_ORGANIZATION_ID,
    enabled: true,
    flowModuleKey: "sbstomme-construction",
    defaultConstructionProfile: "auto:site,second",
  });
  const db = mockDb as unknown as Parameters<
    typeof listApprovedSbStommeWorkerProjects
  >[0];
  await expect(
    listApprovedSbStommeWorkerProjects(db, "another-org", "w"),
  ).resolves.toEqual([]);
  expect(mockDb.sbStommeProjectMember.findMany).not.toHaveBeenCalled();
  mockDb.sbStommeProjectMember.findMany.mockResolvedValue([
    {
      siteId: "second",
      site: { name: "Otrais projekts" },
      whatsappLanguage: "en",
    },
  ]);
  await expect(
    listApprovedSbStommeWorkerProjects(db, DEIVIDS_ORGANIZATION_ID, "w"),
  ).resolves.toEqual([
    { id: "second", name: "Otrais projekts", language: "en" },
  ]);
  expect(mockDb.sbStommeProjectMember.findMany).toHaveBeenCalledWith(
    expect.objectContaining({
      where: {
        workerId: "w",
        userId: null,
        role: "worker",
        worker: { organizationId: DEIVIDS_ORGANIZATION_ID },
        site: { organizationId: DEIVIDS_ORGANIZATION_ID },
        approvedAt: { not: null },
        approvedByUserId: { not: null },
      },
    }),
  );
});

it("persists a worker language without granting or revoking access", async () => {
  await setSbStommeWorkerLanguage("site", "w", "en");
  expect(mockDb.sbStommeProjectMember.upsert).toHaveBeenCalledWith({
    where: { siteId_workerId: { siteId: "site", workerId: "w" } },
    create: {
      siteId: "site",
      workerId: "w",
      role: "worker",
      whatsappLanguage: "en",
    },
    update: { whatsappLanguage: "en" },
  });
  await expect(setSbStommeWorkerLanguage("other", "w", "ru")).rejects.toThrow();
  mockDb.workers.findFirst.mockResolvedValue(null);
  await expect(
    setSbStommeWorkerLanguage("site", "foreign", "ru"),
  ).rejects.toThrow();
  expect(mockDb.sbStommeProjectMember.upsert).toHaveBeenCalledTimes(1);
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
  await expect(setSbStommeMember("site", worker)).rejects.toThrow();
  mockDb.flowAssignment.findUnique.mockResolvedValue(null);
  await expect(setSbStommeMember("site", worker)).rejects.toThrow();
  expect(mockDb.sbStommeProjectMember.upsert).not.toHaveBeenCalled();
  expect(mockDb.workers.findMany).not.toHaveBeenCalled();
});

it("rejects foreign workers and forged roles before writing", async () => {
  mockDb.workers.findFirst.mockResolvedValue(null);
  await expect(setSbStommeMember("site", worker)).rejects.toThrow();
  await expect(
    setSbStommeMember("site", { ...worker, role: "project_manager" } as never),
  ).rejects.toThrow();
  expect(mockDb.sbStommeProjectMember.upsert).not.toHaveBeenCalled();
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
