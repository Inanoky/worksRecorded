import { DEIVIDS_ORGANIZATION_ID } from "@/lib/client-flows/constants";

const mockDb = {
  $transaction: jest.fn(),
  site: { findUnique: jest.fn() },
  flowAssignment: { findUnique: jest.fn() },
  sbStommeProjectMember: {
    findFirst: jest.fn(),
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

const worker = { kind: "worker", role: "worker", id: "w" } as const;
const user = { kind: "user", role: "foreman", id: "u" } as const;

beforeEach(() => {
  jest.resetAllMocks();
  mockDb.$transaction.mockImplementation((fn) => fn(mockDb));
  mockDb.site.findUnique.mockResolvedValue({
    organizationId: DEIVIDS_ORGANIZATION_ID,
  });
  mockDb.flowAssignment.findUnique.mockResolvedValue({
    enabled: true,
    flowModuleKey: "sbstomme-construction",
    defaultConstructionProfile: "auto:site",
  });
  mockDb.sbStommeProjectMember.findFirst.mockResolvedValue({ role: "foreman" });
  mockDb.workers.findFirst.mockResolvedValue({ id: "w", phone: "123" });
  mockDb.workers.findMany.mockResolvedValue([]);
});

it("checks active project membership and records who approved the worker", async () => {
  await setSbStommeMember("site", worker);
  expect(mockDb.sbStommeProjectMember.findFirst).toHaveBeenCalledWith(
    expect.objectContaining({
      where: {
        userId: "actor",
        workerId: null,
        user: { organizationId: DEIVIDS_ORGANIZATION_ID, status: "active" },
        siteId: "site",
        approvedAt: { not: null },
        approvedByUserId: { not: null },
      },
    }),
  );
  expect(mockDb.workers.findFirst).toHaveBeenCalledWith(
    expect.objectContaining({
      where: {
        id: "w",
        siteId: "site",
        organizationId: DEIVIDS_ORGANIZATION_ID,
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

it("persists a pilot worker language without granting or revoking access", async () => {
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
