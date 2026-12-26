const mockDb = {
  user: { findUnique: jest.fn(), findMany: jest.fn() },
  workers: { findMany: jest.fn() },
  site: { findMany: jest.fn() },
  whatsappReminderLog: { findMany: jest.fn() },
};

jest.mock("@/lib/utils/db", () => ({ prisma: mockDb }));
jest.mock("@/lib/utils/requireUser", () => ({
  requireUser: async () => ({ id: "manager" }),
}));
jest.mock("@/server/actions/shared-actions", () => ({}));
jest.mock("@/lib/whatsapp-reminders/engine", () => ({}));
jest.mock("@/lib/production-flow/runtime-server", () => ({}));
jest.mock("resend", () => ({ Resend: jest.fn(() => ({})) }));

import { getWhatsappReminderLogs } from "./settings-actions";

const createdAt = new Date("2026-12-24T09:00:00.000Z");
function records(count: number) {
  return Array.from({ length: count }, (_, index) => ({
    id: `log-${String(count - index).padStart(2, "0")}`,
    targetType: "worker",
    targetId: `worker-${index}`,
    siteId: null,
    status: "sent",
    createdAt,
  }));
}

beforeEach(() => {
  jest.clearAllMocks();
  mockDb.user.findUnique.mockResolvedValue({ organizationId: "myorg" });
  mockDb.workers.findMany.mockResolvedValue([]);
});

it("returns the newest 20 records and a cursor when an older record exists", async () => {
  const rows = records(21);
  mockDb.whatsappReminderLog.findMany.mockResolvedValue(rows);

  const page = await getWhatsappReminderLogs("myorg");

  expect(mockDb.whatsappReminderLog.findMany).toHaveBeenCalledWith({
    where: { organizationId: "myorg" },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: 21,
  });
  expect(page.logs.map(({ id }) => id)).toEqual(
    rows.slice(0, 20).map(({ id }) => id),
  );
  expect(page.nextCursor).toEqual({
    id: "log-02",
    createdAt: createdAt.toISOString(),
  });
  expect(mockDb.workers.findMany).toHaveBeenCalledWith(
    expect.objectContaining({
      where: { id: { in: rows.slice(0, 20).map(({ targetId }) => targetId) } },
    }),
  );
});

it("pages within the organization and filters, using the ID to break timestamp ties", async () => {
  mockDb.whatsappReminderLog.findMany.mockResolvedValue(records(20));
  const page = await getWhatsappReminderLogs("myorg", {
    status: "sent",
    targetType: "worker",
    cursor: { id: "log-21", createdAt: createdAt.toISOString() },
  });

  expect(mockDb.whatsappReminderLog.findMany).toHaveBeenCalledWith({
    where: {
      organizationId: "myorg",
      status: "sent",
      targetType: "worker",
      OR: [
        { createdAt: { lt: createdAt } },
        { createdAt, id: { lt: "log-21" } },
      ],
    },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: 21,
  });
  expect(page.logs).toHaveLength(20);
  expect(page.nextCursor).toBeNull();
});

it("denies paged requests for another organization before reading logs", async () => {
  await expect(
    getWhatsappReminderLogs("another-org", {
      cursor: { id: "log-02", createdAt: createdAt.toISOString() },
    }),
  ).rejects.toThrow("Unauthorized");
  expect(mockDb.whatsappReminderLog.findMany).not.toHaveBeenCalled();
});
