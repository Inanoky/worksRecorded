import { approvedActor } from "@/flows/sbstomme-construction/access";
import {
  readSbStommeForma2Nonconformities,
  SB_STOMME_FORMA2_NONCONFORMITIES_KEY,
  sbStommeNonconformityCost,
} from "@/flows/sbstomme-construction/forma2-nonconformities";
import { prisma } from "@/lib/utils/db";
import { saveSbStommeForma2Nonconformity } from "./sbstomme-forma2-nonconformities";

jest.mock("next/cache", () => ({ revalidatePath: jest.fn() }));
jest.mock("@/lib/utils/requireUser", () => ({
  requireUser: jest.fn(async () => ({ id: "manager" })),
}));
jest.mock("@/flows/sbstomme-construction/access", () => ({
  approvedActor: jest.fn(),
}));
jest.mock("@/lib/utils/db", () => ({
  prisma: {
    analytics: { findUnique: jest.fn(), upsert: jest.fn() },
    $transaction: jest.fn(),
  },
}));

const id = "ed55c513-a179-4ac8-930e-73b3e853566b";
const estimate = {
  version: 1,
  document: { id: "estimate", positions: [{ id: "work" }] },
  allocations: [],
  materialRules: [],
};
const input = {
  siteId: "myorg-project",
  id,
  description: "Nepareizi uzstādīti paneļi",
  quantity: 12.5,
  unit: "m2" as const,
  pricing: { kind: "hourly" as const, hours: 3.5, rate: 42 },
};

let roots: Map<string, Record<string, unknown>>;

beforeEach(() => {
  jest.clearAllMocks();
  roots = new Map([
    [
      input.siteId,
      { defaultConstructionForma2: estimate, otherAnalytics: { keep: true } },
    ],
  ]);
  jest
    .mocked(prisma.$transaction)
    .mockImplementation(async (run) => run(prisma));
  jest.mocked(prisma.analytics.findUnique).mockImplementation(
    ({ where }) =>
      Promise.resolve({
        currentWeekProgress: roots.get(String(where.siteId)) ?? null,
      }) as never,
  );
  jest
    .mocked(prisma.analytics.upsert)
    .mockImplementation(({ where, update }) => {
      roots.set(
        String(where.siteId),
        update.currentWeekProgress as Record<string, unknown>,
      );
      return Promise.resolve({}) as never;
    });
  jest.mocked(approvedActor).mockImplementation(async (_db, siteId) => ({
    organizationId: "myorg",
    actor: { role: "foreman", siteId, userId: "manager" },
  }));
});

it.each(["foreman", "project_manager"] as const)(
  "lets an approved %s record the cost without modifying the estimate",
  async (role) => {
    jest.mocked(approvedActor).mockResolvedValueOnce({
      organizationId: "myorg",
      actor: { role, siteId: input.siteId, userId: "manager" },
    });
    const { record } = await saveSbStommeForma2Nonconformity(input);
    expect(record).toMatchObject({
      id,
      revision: 1,
      quantity: 12.5,
      unit: "m2",
      pricing: input.pricing,
      createdBy: "manager",
    });
    expect(sbStommeNonconformityCost(record)).toBe(147);
    expect(approvedActor).toHaveBeenCalledWith(prisma, input.siteId, {
      kind: "user",
      id: "manager",
    });
    expect(prisma.$transaction).toHaveBeenCalledWith(expect.any(Function), {
      isolationLevel: "Serializable",
    });
    expect(roots.get(input.siteId)).toMatchObject({
      defaultConstructionForma2: estimate,
      otherAnalytics: { keep: true },
      [SB_STOMME_FORMA2_NONCONFORMITIES_KEY]: [record],
    });
    expect(roots.has("other-project")).toBe(false);
  },
);

it("deduplicates retries, edits the same record and rejects stale or cross-project changes", async () => {
  const { record } = await saveSbStommeForma2Nonconformity(input);
  expect(await saveSbStommeForma2Nonconformity(input)).toEqual({ record });
  expect(prisma.analytics.upsert).toHaveBeenCalledTimes(1);
  const edit = {
    ...input,
    revision: 1,
    quantity: 10,
    pricing: { kind: "fixed" as const, amount: 115 },
  };
  const { record: edited } = await saveSbStommeForma2Nonconformity(edit);
  expect(edited).toMatchObject({
    id,
    revision: 2,
    quantity: 10,
    createdAt: record.createdAt,
  });
  expect(sbStommeNonconformityCost(edited)).toBe(115);
  expect(
    readSbStommeForma2Nonconformities(roots.get(input.siteId) ?? {}),
  ).toEqual([edited]);
  await expect(saveSbStommeForma2Nonconformity(edit)).rejects.toThrow(/mainīt/);
  await expect(
    saveSbStommeForma2Nonconformity({ ...edit, siteId: "other-project" }),
  ).rejects.toThrow(/atrast/);
  expect(prisma.analytics.upsert).toHaveBeenCalledTimes(2);
});

it("creates records even if a project has no imported estimate and keeps independent project lists", async () => {
  const otherId = "other-project";
  const { record } = await saveSbStommeForma2Nonconformity({
    ...input,
    siteId: otherId,
    pricing: { kind: "fixed", amount: null },
  });
  expect(sbStommeNonconformityCost(record)).toBeNull();
  expect(roots.get(otherId)).toEqual({
    [SB_STOMME_FORMA2_NONCONFORMITIES_KEY]: [record],
  });
  expect(
    readSbStommeForma2Nonconformities(roots.get(input.siteId) ?? {}),
  ).toEqual([]);
});

it("retries a serialization conflict without losing another manager's new record", async () => {
  const { record: other } = await saveSbStommeForma2Nonconformity({
    ...input,
    id: "f9cf3f51-5d01-45e9-aaba-dba499347dd3",
    description: "Otra neatbilstība",
  });
  jest
    .mocked(prisma.$transaction)
    .mockRejectedValueOnce(
      Object.assign(new Error("Concurrent update"), { code: "P2034" }),
    );
  const { record } = await saveSbStommeForma2Nonconformity(input);
  expect(
    readSbStommeForma2Nonconformities(roots.get(input.siteId) ?? {}),
  ).toEqual([other, record]);
  expect(prisma.$transaction).toHaveBeenCalledTimes(3);
});

it.each([null, "worker"] as const)(
  "rejects absent or worker approval (%s) before touching data",
  async (role) => {
    jest.mocked(approvedActor).mockResolvedValueOnce(
      role
        ? {
            organizationId: "myorg",
            actor: { role, siteId: input.siteId, workerId: "worker" },
          }
        : null,
    );
    await expect(saveSbStommeForma2Nonconformity(input)).rejects.toThrow(
      "Nav piekļuves",
    );
    expect(prisma.analytics.findUnique).not.toHaveBeenCalled();
    expect(prisma.analytics.upsert).not.toHaveBeenCalled();
  },
);

it("rejects an invalid unit, negative pricing and a missing description", async () => {
  for (const changes of [
    { unit: "unknown" },
    { pricing: { kind: "fixed", amount: -1 } },
    { description: "  " },
  ]) {
    await expect(
      saveSbStommeForma2Nonconformity({ ...input, ...changes } as typeof input),
    ).rejects.toThrow();
  }
  expect(prisma.analytics.upsert).not.toHaveBeenCalled();
});
