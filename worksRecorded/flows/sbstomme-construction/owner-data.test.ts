/** @jest-environment node */

import { DEFAULT_CONSTRUCTION_FORMA2_ANALYTICS_KEY } from "@/flows/default-construction/lib/forma2-analytics";
import { DEIVIDS_ORGANIZATION_ID } from "@/lib/client-flows/constants";
import { FLOW_CONFIG_ADMIN_USER_ID } from "@/lib/production-flow/config";
import { getSbStommeOwnerProjects } from "./owner-data";

const mockTx = {
  flowAssignment: { findUnique: jest.fn() },
  sbStommeProjectMember: { findFirst: jest.fn() },
  user: { findFirst: jest.fn() },
  site: { findMany: jest.fn() },
};

jest.mock("@/lib/utils/db", () => ({
  prisma: {
    $transaction: (task: (tx: typeof mockTx) => unknown) => task(mockTx),
  },
}));

const userId = "owner-user";
const organizationId = DEIVIDS_ORGANIZATION_ID;
const assignment = {
  organizationId,
  enabled: true,
  flowModuleKey: "sbstomme-construction",
  defaultConstructionProfile: "auto:pilot",
};

beforeEach(() => {
  jest.resetAllMocks();
  mockTx.flowAssignment.findUnique.mockResolvedValue(assignment);
  mockTx.sbStommeProjectMember.findFirst.mockResolvedValue({ siteId: "pilot" });
});

it("does not load projects for another organization", async () => {
  await expect(
    getSbStommeOwnerProjects(userId, "other-org"),
  ).resolves.toBeNull();
  expect(mockTx.sbStommeProjectMember.findFirst).not.toHaveBeenCalled();
  expect(mockTx.site.findMany).not.toHaveBeenCalled();
});

it.each([
  { ...assignment, enabled: false },
  { ...assignment, flowModuleKey: "default-construction" },
])("requires an active SB Stomme assignment (%j)", async (inactive) => {
  mockTx.flowAssignment.findUnique.mockResolvedValue(inactive);
  await expect(
    getSbStommeOwnerProjects(userId, organizationId),
  ).resolves.toBeNull();
  expect(mockTx.sbStommeProjectMember.findFirst).not.toHaveBeenCalled();
  expect(mockTx.site.findMany).not.toHaveBeenCalled();
});

it("requires the approved project manager membership in the assigned organization", async () => {
  mockTx.flowAssignment.findUnique.mockResolvedValue({
    ...assignment,
    defaultConstructionProfile: "auto:pilot,second",
  });
  mockTx.sbStommeProjectMember.findFirst.mockResolvedValue(null);
  await expect(
    getSbStommeOwnerProjects(userId, organizationId),
  ).resolves.toBeNull();
  expect(mockTx.sbStommeProjectMember.findFirst).toHaveBeenCalledWith({
    where: {
      userId,
      workerId: null,
      role: "project_manager",
      approvedAt: { not: null },
      approvedByUserId: { not: null },
      site: { organizationId },
      user: { organizationId, status: "active", role: "project manager" },
    },
    select: { siteId: true },
  });
  expect(mockTx.site.findMany).not.toHaveBeenCalled();
});

it.each([
  [userId, "site manager", false],
  [userId, null, false],
  [userId, "project manager", true],
  [FLOW_CONFIG_ADMIN_USER_ID, "site manager", false],
  [FLOW_CONFIG_ADMIN_USER_ID, "project manager", true],
] as const)(
  "requires the organization Project manager role even when the owner has an approved grant (%s / %s)",
  async (id, organizationRole, allowed) => {
    mockTx.user.findFirst.mockImplementation(async ({ where }) =>
      where.role === undefined || where.role === organizationRole
        ? { id }
        : null,
    );
    mockTx.sbStommeProjectMember.findFirst.mockImplementation(
      async ({ where }) =>
        where.user.role === undefined || where.user.role === organizationRole
          ? { siteId: "pilot" }
          : null,
    );
    mockTx.site.findMany.mockResolvedValue([]);

    await expect(getSbStommeOwnerProjects(id, organizationId)).resolves.toEqual(
      allowed ? [] : null,
    );
    if (allowed) {
      expect(mockTx.site.findMany).toHaveBeenCalledTimes(1);
    } else {
      expect(mockTx.site.findMany).not.toHaveBeenCalled();
    }
  },
);

it("summarizes all organization projects with confirmed quantities and per-worker time", async () => {
  const date = new Date("2026-12-15T00:00:00.000Z");
  const work = {
    Date: date,
    Works: "Betonēšana",
    Location: "1. stāvs",
    Units: "m2",
    Amounts: 10,
    TimeInvolved: 2,
    Comments_Custom_1: null,
    WorkersInvolved: null,
    sbStommeApprovedAt: date,
    sbStommeApprovedByUserId: userId,
    evalMetadata: {
      sbStommeWorkForm: { documentId: "estimate", positionId: "floor" },
    },
  };
  mockTx.site.findMany.mockResolvedValue([
    {
      id: "pilot",
      name: "Pilotprojekts",
      analytics: null,
      sitediaryrecords: [],
    },
    {
      id: "second-site",
      name: "Ražošanas ēka",
      analytics: {
        currentWeekProgress: {
          [DEFAULT_CONSTRUCTION_FORMA2_ANALYTICS_KEY]: {
            document: {
              id: "estimate",
              positions: [
                {
                  id: "floor",
                  name: "Betonēšana",
                  kind: "work",
                  unit: "m²",
                  plannedQuantity: 20,
                },
                {
                  id: "frames",
                  name: "Montāža",
                  kind: "work",
                  unit: "gab",
                  plannedQuantity: 3,
                },
                {
                  id: "roof",
                  name: "Jumts",
                  kind: "work",
                  unit: "m2",
                  plannedQuantity: 100,
                },
              ],
            },
          },
        },
      },
      sitediaryrecords: [
        { ...work, id: "a", workerId: "first", diaryNumber: 1 },
        { ...work, id: "b", workerId: "second", diaryNumber: 2 },
        {
          ...work,
          id: "c",
          workerId: "first",
          diaryNumber: 3,
          Works: "Montāža",
          Units: "pcs",
          Amounts: 3,
          TimeInvolved: null,
          evalMetadata: {
            sbStommeWorkForm: { documentId: "estimate", positionId: "frames" },
          },
        },
        {
          ...work,
          id: "d",
          workerId: "first",
          diaryNumber: 4,
          Works: "Jumts",
          Amounts: 100,
          evalMetadata: {
            sbStommeWorkForm: { documentId: "estimate", positionId: "roof" },
            sbStommeApprovedVersion: "stale-approval",
          },
        },
      ],
    },
  ]);

  await expect(
    getSbStommeOwnerProjects(userId, organizationId),
  ).resolves.toEqual([
    {
      id: "second-site",
      name: "Ražošanas ēka",
      latestEntryDate: "2026-12-15",
      entryCount: 4,
      approvedMinutes: 240,
      pendingCount: 1,
      plannedPositions: 3,
      finishedPositions: 1,
      startedPositions: 1,
    },
    {
      id: "pilot",
      name: "Pilotprojekts",
      latestEntryDate: null,
      entryCount: 0,
      approvedMinutes: null,
      pendingCount: 0,
      plannedPositions: 0,
      finishedPositions: 0,
      startedPositions: 0,
    },
  ]);
  expect(mockTx.site.findMany).toHaveBeenCalledWith(
    expect.objectContaining({
      where: { organizationId },
      select: expect.objectContaining({
        sitediaryrecords: expect.objectContaining({
          where: {
            archivedAt: null,
            OR: [{ organizationId }, { organizationId: null }],
            Works: { not: null },
          },
        }),
      }),
    }),
  );
});
