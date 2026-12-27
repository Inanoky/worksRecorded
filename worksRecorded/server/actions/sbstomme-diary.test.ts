/** @jest-environment node */
import {
  approvedActor,
  readApprovedProjectActor,
} from "@/flows/sbstomme-construction/access";
import { readSbStommeDiary } from "@/flows/sbstomme-construction/diary-data";
import {
  authorizeSbStommeDiaryPhotoUpload,
  signSbStommeDiaryPhotoUpload,
} from "@/flows/sbstomme-construction/diary-photo-upload";
import { readSbStommeOwnerAccess } from "@/flows/sbstomme-construction/owner-access";
import { deleteWorkFormPhotos } from "@/flows/sbstomme-construction/work-form-photos";
import { DEIVIDS_ORGANIZATION_ID } from "@/lib/client-flows/constants";
import { getAuthorizedProjectSite } from "@/lib/projects/authorized-project-site";
import { fetchSiteWeatherDay } from "@/lib/site-diary/site-day-weather";
import { requireUser } from "@/lib/utils/requireUser";
import {
  approveSbStommeDiaryEntry,
  discardSbStommeDiaryPhotoUploads,
  getSbStommeDiary,
  getSbStommeDiaryEditor,
  getSbStommeDiaryHistory,
  getSbStommeDiaryWeather,
  pollSbStommeDiary,
  saveSbStommeDiaryEntry,
} from "./sbstomme-diary";
import { getSiteDayWeather } from "./site-diary-actions";

const mockTx = {
  flowAssignment: { findUnique: jest.fn() },
  site: { findFirst: jest.fn() },
  analytics: { findUnique: jest.fn() },
  user: { findMany: jest.fn() },
  workers: { findFirst: jest.fn(), findMany: jest.fn() },
  sitediaryrecords: {
    aggregate: jest.fn(),
    findFirst: jest.fn(),
    findMany: jest.fn(),
    create: jest.fn(),
    update: jest.fn(),
  },
  photos: { updateMany: jest.fn() },
};

jest.mock("@/lib/utils/db", () => ({
  prisma: {
    $transaction: (read: (tx: typeof mockTx) => unknown) => read(mockTx),
  },
}));
jest.mock("@/lib/utils/requireUser", () => ({
  requireUser: jest.fn(),
}));
jest.mock("@/lib/projects/authorized-project-site", () => ({
  getAuthorizedProjectSite: jest.fn(),
}));
jest.mock("@/flows/sbstomme-construction/access", () => ({
  approvedActor: jest.fn(),
  readApprovedProjectActor: jest.fn(),
}));
jest.mock("@/flows/sbstomme-construction/diary-data", () => ({
  readSbStommeDiary: jest.fn(),
}));
jest.mock("@/flows/sbstomme-construction/work-form-photos", () => ({ deleteWorkFormPhotos: jest.fn() }));
jest.mock("@/flows/sbstomme-construction/owner-access", () => ({
  readSbStommeOwnerAccess: jest.fn(),
}));
jest.mock("./site-diary-actions", () => ({ getSiteDayWeather: jest.fn() }));
jest.mock("@/lib/site-diary/site-day-weather", () => ({
  ...jest.requireActual("@/lib/site-diary/site-day-weather"),
  fetchSiteWeatherDay: jest.fn(),
}));

const assignment = {
  organizationId: DEIVIDS_ORGANIZATION_ID,
  flowModuleKey: "sbstomme-construction",
  enabled: true,
  defaultConstructionProfile: "default:pilot",
};
const snapshot = { projectName: "Project", tasks: [], entries: [] };
const viewer = {
  id: "viewer",
  email: null,
  picture: null,
  given_name: null,
  family_name: null,
};

beforeEach(() => {
  jest.resetAllMocks();
  jest.mocked(requireUser).mockResolvedValue(viewer);
  mockTx.sitediaryrecords.findMany.mockResolvedValue([]);
  jest
    .mocked(getAuthorizedProjectSite)
    .mockImplementation(async (_userId, siteId) => ({
      id: siteId,
      name: "Project",
      organizationId: DEIVIDS_ORGANIZATION_ID,
      organization: null,
      bisCaseId: null,
      bisCaseNumber: null,
      siteDiaryRecordsMap: null,
    }));
  mockTx.flowAssignment.findUnique.mockResolvedValue(assignment);
  jest.mocked(readSbStommeDiary).mockResolvedValue(snapshot);
});

it.each(["sibling", "new-project"])(
  "opens Team for an approved manager in %s",
  async (siteId) => {
    jest.mocked(readApprovedProjectActor).mockResolvedValueOnce({
      organizationId: DEIVIDS_ORGANIZATION_ID,
      actor: { role: "foreman", siteId, userId: "viewer" },
    });
    await expect(getSbStommeDiary(siteId)).resolves.toEqual({
      snapshot,
      canManageTeam: true,
    });
    expect(getAuthorizedProjectSite).toHaveBeenCalledWith(
      "viewer",
      siteId,
      mockTx,
    );
    expect(readSbStommeDiary).toHaveBeenCalledWith(
      mockTx,
      expect.objectContaining({
        id: siteId,
        name: "Project",
        organizationId: DEIVIDS_ORGANIZATION_ID,
      }),
    );
    expect(mockTx.flowAssignment.findUnique).toHaveBeenCalledTimes(1);
  },
);

it("denies unapproved users and allows the approved project manager", async () => {
  jest.mocked(readApprovedProjectActor).mockResolvedValueOnce(null);
  await expect(getSbStommeDiary("pilot")).rejects.toThrow("Nav piekļuves");
  expect(readSbStommeDiary).not.toHaveBeenCalled();

  jest.mocked(readApprovedProjectActor).mockResolvedValueOnce({
    organizationId: DEIVIDS_ORGANIZATION_ID,
    actor: { role: "foreman", siteId: "pilot", userId: "viewer" },
  });
  await expect(getSbStommeDiary("pilot")).resolves.toEqual({
    snapshot,
    canManageTeam: true,
  });
  expect(readApprovedProjectActor).toHaveBeenLastCalledWith(
    mockTx,
    "pilot",
    DEIVIDS_ORGANIZATION_ID,
    { kind: "user", id: "viewer" },
  );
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

const projectScope = {
  siteId: "pilot",
  archivedAt: null,
  OR: [{ organizationId: DEIVIDS_ORGANIZATION_ID }, { organizationId: null }],
};

it("checks the entry totals inside the authorized project before reading another diary snapshot", async () => {
  const current = { entryCount: 2, entryNumberTotal: 247, canManageTeam: true };
  jest.mocked(readApprovedProjectActor).mockResolvedValue({
    organizationId: DEIVIDS_ORGANIZATION_ID,
    actor: { role: "foreman", siteId: "pilot", userId: "viewer" },
  });
  mockTx.sitediaryrecords.aggregate.mockResolvedValueOnce({
    _count: { _all: 2 },
    _sum: { diaryNumber: 247 },
  });
  await expect(pollSbStommeDiary("pilot", current)).resolves.toBeNull();
  expect(mockTx.sitediaryrecords.aggregate).toHaveBeenCalledWith({
    where: projectScope,
    _count: { _all: true },
    _sum: { diaryNumber: true },
  });
  expect(readSbStommeDiary).not.toHaveBeenCalled();

  mockTx.sitediaryrecords.aggregate.mockResolvedValueOnce({
    _count: { _all: 3 },
    _sum: { diaryNumber: 369 },
  });
  await expect(pollSbStommeDiary("pilot", current)).resolves.toEqual({
    snapshot,
    canManageTeam: true,
  });
  expect(readSbStommeDiary).toHaveBeenCalledTimes(1);
});

it("rejects a diary poll after access is revoked before reading entry totals", async () => {
  jest.mocked(readApprovedProjectActor).mockResolvedValue(null);
  await expect(
    pollSbStommeDiary("pilot", {
      entryCount: 2,
      entryNumberTotal: 247,
      canManageTeam: true,
    }),
  ).rejects.toThrow("Nav piekļuves projektam.");
  expect(mockTx.sitediaryrecords.aggregate).not.toHaveBeenCalled();
  expect(readSbStommeDiary).not.toHaveBeenCalled();
});

it("updates the diary controls if a poll viewer now has read-only access", async () => {
  jest.mocked(readApprovedProjectActor).mockResolvedValue(null);
  jest.mocked(readSbStommeOwnerAccess).mockResolvedValue({
    organizationId: DEIVIDS_ORGANIZATION_ID,
  });
  await expect(
    pollSbStommeDiary("pilot", {
      entryCount: 0,
      entryNumberTotal: 0,
      canManageTeam: true,
    }),
  ).resolves.toEqual({ snapshot, canManageTeam: false });
  expect(mockTx.sitediaryrecords.aggregate).not.toHaveBeenCalled();
});

const record = {
  siteId: "pilot",
  organizationId: DEIVIDS_ORGANIZATION_ID,
  id: "report",
  diaryNumber: 40,
  userId: null,
  workerId: "worker",
  Date: new Date("2026-12-15T00:00:00.000Z"),
  Works: "Montāža",
  Location: "1. stāvs",
  Amounts: 2,
  Units: "gab",
  TimeInvolved: 2,
  WorkersInvolved: 1,
  Comments: "",
  Comments_Custom_1: null,
  Photos: ["https://utfs.io/f/photo"],
  sbStommeApprovedAt: null,
  sbStommeApprovedByUserId: null,
  evalMetadata: {
    sbStommeWorkForm: {
      documentId: "doc",
      positionId: "p1",
      quantityKind: "units",
    },
  },
};
const entryInput = {
  date: "2026-12-15",
  workId: "forma2:p1",
  location: "1. stāvs",
  minutes: 195,
  amount: "3",
  unit: "gab",
  comments: "Darbs pabeigts",
  weather: "Sniegs, −2 °C",
  requestId: "02f00dad-bdb1-44d1-b281-86e4c381553c",
};

it("reads the selected record's history from the authorized project and resolves missing editor names", async () => {
  jest.mocked(readApprovedProjectActor).mockResolvedValue({
    organizationId: DEIVIDS_ORGANIZATION_ID,
    actor: { role: "foreman", siteId: "pilot", userId: "viewer" },
  });
  mockTx.sitediaryrecords.findFirst.mockResolvedValue({
    ...record,
    evalMetadata: {
      sbStommeWorkForm: { lastEdit: { savedAt: "2026-12-15T10:00:00.000Z", changed: true } },
      diaryHumanEdit: { editedAt: "2026-12-15T12:00:00.000Z", editedByUserId: "manager" },
      sbStommeEditHistory: [
        { at: "2026-12-15T10:00:00.000Z", actor: { kind: "worker", id: "worker" }, changes: [{ field: "quantity", before: "1 gab", after: "2 gab" }] },
        { at: "2026-12-15T12:00:00.000Z", actor: { kind: "user", id: "manager", name: "Anna Vadītāja" }, changes: [{ field: "duration", before: 90, after: 120 }] },
      ],
    },
  });
  mockTx.workers.findMany.mockResolvedValue([{ id: "worker", name: "Jānis", surname: "Testa" }]);
  const history = await getSbStommeDiaryHistory("pilot", record.id);
  expect(mockTx.sitediaryrecords.findFirst).toHaveBeenCalledWith(
    expect.objectContaining({ where: { id: record.id, ...projectScope } }),
  );
  expect(history).toEqual({
    diaryNumber: 40,
    work: "Montāža",
    events: [
      { at: "2026-12-15T12:00:00.000Z", actor: { kind: "user", name: "Anna Vadītāja" }, hasDetails: true, changes: [{ field: "duration", before: 90, after: 120 }] },
      { at: "2026-12-15T10:00:00.000Z", actor: { kind: "worker", name: "Jānis Testa" }, hasDetails: true, changes: [{ field: "quantity", before: "1 gab", after: "2 gab" }] },
    ],
  });
  expect(mockTx.user.findMany).not.toHaveBeenCalled();
});

it("shows a known older edit without inventing field values and permits authorized read-only access", async () => {
  jest.mocked(readApprovedProjectActor).mockResolvedValue(null);
  jest.mocked(readSbStommeOwnerAccess).mockResolvedValue({ organizationId: DEIVIDS_ORGANIZATION_ID });
  mockTx.sitediaryrecords.findFirst.mockResolvedValue({
    ...record,
    evalMetadata: { diaryHumanEdit: { editedAt: "2026-12-15T10:00:00.000Z", editedByUserId: "manager", fields: ["Comments"] } },
  });
  mockTx.user.findMany.mockResolvedValue([{ id: "manager", firstName: "Anna", lastName: "Vadītāja" }]);
  await expect(getSbStommeDiaryHistory("pilot", record.id)).resolves.toMatchObject({
    events: [{ at: "2026-12-15T10:00:00.000Z", actor: { kind: "user", name: "Anna Vadītāja" }, hasDetails: false, changes: [] }],
  });
});

it("rejects history access without a project grant and rejects records outside the selected project", async () => {
  jest.mocked(readApprovedProjectActor).mockResolvedValueOnce(null);
  await expect(getSbStommeDiaryHistory("pilot", "foreign-record")).rejects.toThrow("Nav piekļuves");
  expect(mockTx.sitediaryrecords.findFirst).not.toHaveBeenCalled();
  jest.mocked(readApprovedProjectActor).mockResolvedValueOnce({
    organizationId: DEIVIDS_ORGANIZATION_ID,
    actor: { role: "foreman", siteId: "pilot", userId: "viewer" },
  });
  mockTx.sitediaryrecords.findFirst.mockResolvedValueOnce(null);
  await expect(getSbStommeDiaryHistory("pilot", "foreign-record")).rejects.toThrow("Ieraksts nav pieejams");
});

describe("SB Stomme darbu vadītāja žurnāls", () => {
  beforeEach(() => {
    jest.mocked(approvedActor).mockImplementation(async (_tx, siteId) =>
      siteId === "pilot"
        ? {
            organizationId: DEIVIDS_ORGANIZATION_ID,
            actor: { role: "foreman", siteId, userId: "viewer" },
          }
        : null,
    );
    mockTx.site.findFirst.mockResolvedValue({
      siteDiaryRecordsMap: {
        Works: { DropDownOptions: { setup: "Objekta sagatavošana" } },
        Location: { DropDownOptions: { floor: "1. stāvs", wing: "Rietumu spārns" } },
      },
      sitediarysettings: {
        schema: JSON.stringify([{ type: "Location", name: "Ground floor" }]),
      },
      geofencePolygon: null,
      geofenceMapLink: "https://www.google.com/maps/@56.95,24.1,18z",
    });
    mockTx.analytics.findUnique.mockResolvedValue({
      currentWeekProgress: {
        defaultConstructionForma2: {
          document: {
            id: "doc",
            positions: [
              {
                id: "p1",
                code: "01",
                name: "Montāža",
                unit: "gab",
                kind: "work",
                plannedQuantity: 4,
              },
            ],
          },
        },
      },
    });
    mockTx.sitediaryrecords.findFirst.mockResolvedValue(record);
    mockTx.sitediaryrecords.create.mockResolvedValue({
      id: entryInput.requestId,
    });
    mockTx.sitediaryrecords.update.mockResolvedValue({ id: record.id });
  });

  const workerScope = {
    OR: [
      { organizationId: DEIVIDS_ORGANIZATION_ID },
      { organizationId: null, Site: { organizationId: DEIVIDS_ORGANIZATION_ID } },
    ],
  };

  it("loads configured locations for new and existing records even when the legacy schema has other floors", async () => {
    mockTx.sitediaryrecords.findFirst.mockResolvedValue({ ...record, Location: "First floor" });

    const form = await getSbStommeDiaryEditor("pilot");
    const editor = await getSbStommeDiaryEditor("pilot", record.id);

    expect(form.locations).toEqual(["1. stāvs", "Rietumu spārns"]);
    expect(editor.locations).toEqual(form.locations);
    expect(editor.entry?.location).toBe("First floor");
  });

  it.each(["foreman", "project_manager"] as const)(
    "lets a %s record work for an organization worker and retry the same save",
    async (role) => {
      jest.mocked(approvedActor).mockResolvedValue({
        organizationId: DEIVIDS_ORGANIZATION_ID,
        actor: { role, siteId: "pilot", userId: "viewer" },
      });
      const worker = { id: "worker-anna", name: "Anna", surname: "Bērziņa" };
      mockTx.workers.findMany.mockResolvedValue([worker]);
      mockTx.workers.findFirst.mockResolvedValue({ id: worker.id });
      mockTx.sitediaryrecords.findFirst.mockResolvedValue(null);
      jest.mocked(requireUser).mockResolvedValueOnce({
        ...viewer,
        given_name: "Jānis",
        family_name: "Vadītājs",
      });

      const form = await getSbStommeDiaryEditor("pilot");
      expect(form.managerName).toBe("Jānis Vadītājs");
      expect(form.workers).toEqual([worker]);
      expect(mockTx.workers.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: workerScope,
          select: { id: true, name: true, surname: true },
        }),
      );

      const input = { ...entryInput, workerId: worker.id };
      const saved = { ok: true, id: entryInput.requestId };
      await expect(saveSbStommeDiaryEntry("pilot", input)).resolves.toEqual(saved);
      expect(mockTx.workers.findFirst).toHaveBeenCalledWith({
        where: { id: worker.id, ...workerScope },
        select: { id: true },
      });
      expect(mockTx.sitediaryrecords.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            workerId: worker.id,
            userId: "viewer",
            TimeInvolved: 3.25,
            sbStommeApprovedAt: null,
            evalMetadata: {
              sbStommeManagement: expect.objectContaining({
                ownWork: false,
                savedByUserId: "viewer",
              }),
            },
          }),
        }),
      );

      mockTx.sitediaryrecords.findFirst.mockResolvedValueOnce({ id: saved.id });
      await expect(saveSbStommeDiaryEntry("pilot", input)).resolves.toEqual(saved);
      expect(mockTx.sitediaryrecords.findFirst).toHaveBeenLastCalledWith({
        where: {
          id: saved.id,
          siteId: "pilot",
          organizationId: DEIVIDS_ORGANIZATION_ID,
          archivedAt: null,
          userId: "viewer",
          workerId: worker.id,
        },
        select: { id: true },
      });
      expect(mockTx.sitediaryrecords.create).toHaveBeenCalledTimes(1);
    },
  );

  it("rejects a worker ID outside the organization when saving a new entry", async () => {
    mockTx.sitediaryrecords.findFirst.mockResolvedValue(null);
    mockTx.workers.findFirst.mockResolvedValue(null);
    const workerId = "foreign-worker";
    await expect(
      saveSbStommeDiaryEntry("pilot", { ...entryInput, workerId }),
    ).resolves.toMatchObject({ ok: false });
    expect(mockTx.workers.findFirst).toHaveBeenCalledWith({
      where: { id: workerId, ...workerScope },
      select: { id: true },
    });
    expect(mockTx.sitediaryrecords.create).not.toHaveBeenCalled();
  });

  it("rejects a worker selection sent when editing an existing entry", async () => {
    const form = await getSbStommeDiaryEditor("pilot", record.id);
    expect(mockTx.workers.findMany).not.toHaveBeenCalled();
    await expect(
      saveSbStommeDiaryEntry("pilot", {
        ...entryInput,
        entryId: record.id,
        revision: form.entry?.revision,
        workerId: "another-worker",
      }),
    ).resolves.toMatchObject({ ok: false });
    expect(mockTx.sitediaryrecords.update).not.toHaveBeenCalled();
  });

  it("loads each Forma 2 work's remaining quantity in one project-scoped read, counting shared worker work once", async () => {
    mockTx.sitediaryrecords.findMany.mockResolvedValue([
      record,
      { ...record, id: "second-worker-report", workerId: "second-worker" },
      {
        ...record,
        id: "manager-report",
        workerId: null,
        userId: "viewer",
        Amounts: 1,
        evalMetadata: { sbStommeManagement: { ownWork: true, weather: null, position: { documentId: "doc", positionId: "p1" } } },
      },
    ]);
    const form = await getSbStommeDiaryEditor("pilot");
    expect(form.works).toEqual(expect.arrayContaining([
      expect.objectContaining({ id: "forma2:p1", cap: 4, remaining: 1, unit: "gab" }),
      expect.objectContaining({ id: "default:Objekta sagatavošana", cap: null }),
    ]));
    expect(mockTx.sitediaryrecords.findMany).toHaveBeenCalledTimes(1);
    expect(mockTx.sitediaryrecords.findMany).toHaveBeenCalledWith(expect.objectContaining({
      where: expect.objectContaining({ siteId: "pilot", organizationId: DEIVIDS_ORGANIZATION_ID, archivedAt: null }),
    }));
  });

  it("shows the available quantity for a Forma 2 edit after excluding the record being edited", async () => {
    mockTx.sitediaryrecords.findMany.mockResolvedValue([]);
    const form = await getSbStommeDiaryEditor("pilot", record.id);
    expect(form.entry).toMatchObject({ workId: "current", forma2WorkId: "forma2:p1" });
    expect(form.works).toEqual(expect.arrayContaining([
      expect.objectContaining({ id: "forma2:p1", remaining: 4 }),
    ]));
    expect(mockTx.sitediaryrecords.findMany).toHaveBeenCalledWith(expect.objectContaining({
      where: expect.objectContaining({ id: { not: record.id } }),
    }));
  });

  it("approves a completed worker report by the authenticated foreman in the pilot project", async () => {
    const form = await getSbStommeDiaryEditor("pilot", record.id);
    if (!form.entry) throw new Error("Expected the submitted report");
    await expect(
      approveSbStommeDiaryEntry("pilot", record.id, form.entry.revision),
    ).resolves.toMatchObject({ ok: true });
    expect(mockTx.sitediaryrecords.findFirst).toHaveBeenLastCalledWith(
      expect.objectContaining({ where: { id: record.id, ...projectScope } }),
    );
    expect(mockTx.sitediaryrecords.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ id: record.id, ...projectScope }),
        data: expect.objectContaining({
          sbStommeApprovedAt: expect.any(Date),
          sbStommeApprovedByUserId: "viewer",
        }),
      }),
    );
  });

  it("cannot approve a record that was edited after the foreman loaded it", async () => {
    const form = await getSbStommeDiaryEditor("pilot", record.id);
    if (!form.entry) throw new Error("Expected the submitted report");
    mockTx.sitediaryrecords.findFirst.mockResolvedValueOnce({
      ...record,
      TimeInvolved: 3,
    });
    await expect(
      approveSbStommeDiaryEntry("pilot", record.id, form.entry.revision),
    ).resolves.toMatchObject({ ok: false });
    expect(mockTx.sitediaryrecords.update).not.toHaveBeenCalled();
  });

  it("keeps worker attribution and photos when correcting an approved report and returns it for approval", async () => {
    mockTx.sitediaryrecords.findFirst.mockResolvedValue({
      ...record,
      Photos: [...record.Photos, ...record.Photos, "javascript:invalid"],
      sbStommeApprovedAt: record.Date,
      sbStommeApprovedByUserId: "manager",
    });
    const form = await getSbStommeDiaryEditor("pilot", record.id);
    expect(form.entry).toHaveProperty("photoUrls", record.Photos);
    await expect(
      saveSbStommeDiaryEntry("pilot", {
        ...entryInput,
        entryId: record.id,
        revision: form.entry?.revision,
      }),
    ).resolves.toMatchObject({ ok: true });
    const edited = mockTx.sitediaryrecords.update.mock.calls[0][0].data;
    expect(edited).toMatchObject({
      TimeInvolved: 3.25,
      Amounts: 3,
      Comments: "Darbs pabeigts",
      sbStommeApprovedAt: null,
      sbStommeApprovedByUserId: null,
      evalMetadata: {
        sbStommeEditHistory: [
          expect.objectContaining({
            actor: { kind: "user", id: "viewer" },
            changes: expect.arrayContaining([
              expect.objectContaining({ field: "duration", after: 195 }),
              expect.objectContaining({ field: "quantity", after: "3 gab" }),
            ]),
          }),
        ],
      },
    });
    expect(edited).not.toHaveProperty("workerId");
    expect(edited).not.toHaveProperty("userId");
    expect(edited).not.toHaveProperty("Photos");
  });

  it.each(["forma2:p1", "default:Objekta sagatavošana"])(
    "creates the foreman's own hours, remarks and weather using %s",
    async (workId) => {
      mockTx.sitediaryrecords.findFirst.mockResolvedValue(null);
      if (workId.startsWith("default:"))
        mockTx.analytics.findUnique.mockResolvedValue(null);
      const form = await getSbStommeDiaryEditor("pilot");
      expect(form.works).toEqual(
        expect.arrayContaining([
          expect.objectContaining({ id: workId, name: expect.any(String) }),
        ]),
      );
      await expect(
        saveSbStommeDiaryEntry("pilot", { ...entryInput, workId }),
      ).resolves.toMatchObject({ ok: true });
      expect(mockTx.sitediaryrecords.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            id: entryInput.requestId,
            siteId: "pilot",
            organizationId: DEIVIDS_ORGANIZATION_ID,
            userId: "viewer",
            TimeInvolved: 3.25,
            WorkersInvolved: 1,
            Comments: "Darbs pabeigts",
            sbStommeApprovedAt: null,
            evalMetadata: {
              sbStommeManagement: expect.objectContaining({
                ownWork: true,
                weather: "Sniegs, −2 °C",
              }),
            },
          }),
        }),
      );
    },
  );

  describe("diary photo uploads and corrections", () => {
    const scope = {
      siteId: "pilot",
      organizationId: DEIVIDS_ORGANIZATION_ID,
      userId: "viewer",
      requestId: entryInput.requestId,
    };
    const photoUrls = Array.from({ length: 5 }, (_, index) => `https://utfs.io/f/work-${index + 1}.jpg`);

    beforeEach(() => {
      jest.replaceProperty(process, "env", { ...process.env, UPLOADTHING_TOKEN: "diary-upload-test-token" });
      mockTx.sitediaryrecords.findFirst.mockResolvedValue(null);
    });

    afterEach(() => jest.restoreAllMocks());

    it.each(["foreman", "project_manager"] as const)("persists five photos on one new %s record and its gallery attachments", async (role) => {
      jest.mocked(approvedActor).mockResolvedValue({
        organizationId: scope.organizationId,
        actor: { role, siteId: scope.siteId, userId: scope.userId },
      });
      const uploadScope = await authorizeSbStommeDiaryPhotoUpload(mockTx as never, scope.userId, {
        siteId: scope.siteId, requestId: scope.requestId,
      });
      expect(uploadScope).toEqual(scope);
      const input = {
        ...entryInput,
        photoReceipts: photoUrls.map((url) => signSbStommeDiaryPhotoUpload(scope, url)),
      };
      await expect(saveSbStommeDiaryEntry(scope.siteId, input)).resolves.toEqual({ ok: true, id: scope.requestId });
      expect(mockTx.sitediaryrecords.create).toHaveBeenCalledWith(expect.objectContaining({
        data: expect.objectContaining({
          id: scope.requestId, siteId: scope.siteId, organizationId: scope.organizationId,
          userId: scope.userId, workerId: null, sbStommeApprovedAt: null, Photos: photoUrls,
          evalMetadata: {
            sbStommeManagement: expect.objectContaining({ ownWork: true }),
          },
          photoAttachments: { create: photoUrls.map((url) => ({
            siteId: scope.siteId, organizationId: scope.organizationId, userId: scope.userId,
            Date: new Date(`${entryInput.date}T00:00:00.000Z`), Location: entryInput.location,
            URL: url, fileUrl: url, mediaPurpose: "site_diary", Comment: entryInput.comments,
          })) },
        }),
      }));
      mockTx.sitediaryrecords.findFirst.mockResolvedValueOnce({ id: scope.requestId });
      await expect(saveSbStommeDiaryEntry(scope.siteId, input)).resolves.toEqual({ ok: true, id: scope.requestId });
      expect(mockTx.sitediaryrecords.create).toHaveBeenCalledTimes(1);
    });

    it("restricts upload authorization and the subsequent save to an approved project manager or foreman", async () => {
      const uploadInput = { siteId: scope.siteId, requestId: scope.requestId };
      jest.mocked(approvedActor).mockResolvedValueOnce(null).mockResolvedValueOnce({
        organizationId: scope.organizationId,
        actor: { role: "worker", siteId: scope.siteId, workerId: "worker" },
      });
      await expect(authorizeSbStommeDiaryPhotoUpload(mockTx as never, scope.userId, uploadInput)).resolves.toBeNull();
      await expect(authorizeSbStommeDiaryPhotoUpload(mockTx as never, scope.userId, uploadInput)).resolves.toBeNull();
      const input = { ...entryInput, photoReceipts: [signSbStommeDiaryPhotoUpload(scope, photoUrls[0])] };
      jest.mocked(approvedActor).mockResolvedValueOnce(null);
      await expect(saveSbStommeDiaryEntry(scope.siteId, input)).rejects.toThrow("Nav piekļuves");
      expect(mockTx.sitediaryrecords.create).not.toHaveBeenCalled();
    });

    it("rejects six, repeated, expired, forged or differently scoped photo receipts and does not create a record", async () => {
      const valid = signSbStommeDiaryPhotoUpload(scope, photoUrls[0]);
      const clock = jest.spyOn(Date, "now").mockReturnValue(Date.now() - 48 * 60 * 60 * 1000);
      const expired = signSbStommeDiaryPhotoUpload(scope, photoUrls[0]);
      clock.mockRestore();
      const invalid = [
        [...photoUrls, "https://utfs.io/f/sixth"].map((url) => signSbStommeDiaryPhotoUpload(scope, url)),
        [valid, valid],
        [expired],
        [photoUrls[0]],
        [`x${valid}`],
        [signSbStommeDiaryPhotoUpload({ ...scope, siteId: "other-site" }, photoUrls[0])],
        [signSbStommeDiaryPhotoUpload({ ...scope, organizationId: "other-org" }, photoUrls[0])],
        [signSbStommeDiaryPhotoUpload({ ...scope, userId: "another-user" }, photoUrls[0])],
        [signSbStommeDiaryPhotoUpload({ ...scope, requestId: "b72d06ee-7538-4d01-a8bb-949f054526b9" }, photoUrls[0])],
      ];
      for (const photoReceipts of invalid) {
        const input = { ...entryInput, photoReceipts };
        await expect(saveSbStommeDiaryEntry(scope.siteId, input)).resolves.toMatchObject({ ok: false });
      }
      expect(mockTx.sitediaryrecords.create).not.toHaveBeenCalled();
    });

    it("keeps the existing quantity limit when a new entry includes uploaded photos", async () => {
      const input = {
        ...entryInput,
        amount: "5",
        photoReceipts: [signSbStommeDiaryPhotoUpload(scope, photoUrls[0])],
      };
      await expect(saveSbStommeDiaryEntry(scope.siteId, input)).resolves.toMatchObject({
        ok: false,
        message: expect.stringContaining("Atlikušais apjoms"),
      });
      expect(mockTx.sitediaryrecords.create).not.toHaveBeenCalled();
    });

    it("only cleans up signed uploads for the requesting manager's unsaved entry", async () => {
      const receipt = signSbStommeDiaryPhotoUpload(scope, photoUrls[0], "uploaded-key");
      await discardSbStommeDiaryPhotoUploads(scope.siteId, scope.requestId, [receipt]);
      expect(deleteWorkFormPhotos).toHaveBeenCalledWith([{ key: "uploaded-key" }]);
      expect(mockTx.sitediaryrecords.findFirst).toHaveBeenCalledWith({ where: { id: scope.requestId }, select: { id: true } });

      mockTx.sitediaryrecords.findFirst.mockResolvedValueOnce({ id: scope.requestId });
      await discardSbStommeDiaryPhotoUploads(scope.siteId, scope.requestId, [receipt]);
      await discardSbStommeDiaryPhotoUploads(scope.siteId, scope.requestId, [signSbStommeDiaryPhotoUpload({ ...scope, userId: "another-user" }, photoUrls[1], "foreign-key")]);
      expect(deleteWorkFormPhotos).toHaveBeenCalledTimes(1);
    });

    it("rejects new-entry photo receipts when editing an existing worker report", async () => {
      mockTx.sitediaryrecords.findFirst.mockResolvedValue(record);
      const form = await getSbStommeDiaryEditor(scope.siteId, record.id);
      const input = {
        ...entryInput,
        entryId: record.id,
        revision: form.entry?.revision,
        requestId: form.requestId,
        photoReceipts: [signSbStommeDiaryPhotoUpload({ ...scope, requestId: form.requestId }, photoUrls[0])],
      };
      await expect(saveSbStommeDiaryEntry(scope.siteId, input)).resolves.toMatchObject({ ok: false });
      expect(mockTx.sitediaryrecords.update).not.toHaveBeenCalled();
    });

    it("replaces a worker photo in the journal and its gallery attachment in the same update", async () => {
      const submitted = {
        ...record,
        Photos: [photoUrls[0], photoUrls[1]],
        Comments: null,
        sbStommeApprovedAt: record.Date,
        sbStommeApprovedByUserId: "previous-approver",
      };
      mockTx.sitediaryrecords.findFirst.mockResolvedValue(submitted);
      const form = await getSbStommeDiaryEditor(scope.siteId, record.id);
      const uploadInput = { siteId: scope.siteId, requestId: form.requestId, entryId: record.id };
      const uploadScope = await authorizeSbStommeDiaryPhotoUpload(mockTx as never, scope.userId, uploadInput);
      expect(uploadScope).toMatchObject({ entryId: record.id, organizationId: scope.organizationId });
      expect(mockTx.sitediaryrecords.findFirst).toHaveBeenLastCalledWith(expect.objectContaining({
        where: { id: record.id, ...projectScope },
      }));
      const input = {
        ...entryInput, workId: "current", minutes: 120, amount: "2", comments: "", weather: "",
        entryId: record.id, revision: form.entry?.revision, requestId: form.requestId,
        removedPhotoUrls: [photoUrls[0]],
        photoReceipts: [signSbStommeDiaryPhotoUpload({ ...scope, ...uploadInput }, photoUrls[2])],
      };

      await expect(saveSbStommeDiaryEntry(scope.siteId, input)).resolves.toEqual({ ok: true, id: record.id });
      const update = mockTx.sitediaryrecords.update.mock.calls[0][0];
      expect(update).toMatchObject({
        where: { id: record.id, ...projectScope },
        data: {
          Photos: [photoUrls[1], photoUrls[2]],
          photoAttachments: {
            deleteMany: expect.objectContaining({ siteId: scope.siteId }),
            create: [expect.objectContaining({ fileUrl: photoUrls[2], URL: photoUrls[2], siteId: scope.siteId, userId: scope.userId, organizationId: scope.organizationId })],
          },
          sbStommeApprovedAt: null,
          evalMetadata: { sbStommeEditHistory: [{
            actor: expect.objectContaining({ id: scope.userId }),
            changes: [{ field: "photos", before: "2 (−1)", after: "2 (+1)" }],
          }] },
        },
      });
      expect(JSON.stringify(update.data.photoAttachments.deleteMany)).toContain(photoUrls[0]);
      expect(JSON.stringify(update.data.photoAttachments.deleteMany)).not.toContain(photoUrls[1]);
      expect(update.data).not.toHaveProperty("workerId");
      expect(deleteWorkFormPhotos).not.toHaveBeenCalled();
    });

    it("removes a final photo and rejects stale revisions, foreign removals and receipts for another entry", async () => {
      mockTx.sitediaryrecords.findFirst.mockResolvedValue(record);
      const form = await getSbStommeDiaryEditor(scope.siteId, record.id);
      const input = {
        ...entryInput, entryId: record.id, revision: form.entry?.revision, requestId: form.requestId,
        removedPhotoUrls: record.Photos,
      };
      for (const invalid of [
        { ...input, revision: "stale" },
        { ...input, removedPhotoUrls: [photoUrls[0]] },
        { ...input, photoReceipts: [signSbStommeDiaryPhotoUpload({ ...scope, entryId: "other-entry", requestId: form.requestId }, photoUrls[1])] },
      ]) {
        await expect(saveSbStommeDiaryEntry(scope.siteId, invalid)).resolves.toMatchObject({ ok: false });
      }
      expect(mockTx.sitediaryrecords.update).not.toHaveBeenCalled();
      await expect(saveSbStommeDiaryEntry(scope.siteId, input)).resolves.toMatchObject({ ok: true });
      expect(mockTx.sitediaryrecords.update.mock.calls[0][0].data).toMatchObject({ Photos: [], photoAttachments: { deleteMany: expect.any(Object) } });
      expect(deleteWorkFormPhotos).not.toHaveBeenCalled();
    });

    it.each([10, 11])("allows replacing one of %i existing attachments and rejects increasing the total", async (count) => {
      const Photos = Array.from({ length: count }, (_, index) => `https://utfs.io/f/existing-${index}`);
      mockTx.sitediaryrecords.findFirst.mockResolvedValue({ ...record, Photos });
      const form = await getSbStommeDiaryEditor(scope.siteId, record.id);
      const input = {
        ...entryInput, entryId: record.id, requestId: form.requestId, revision: form.entry?.revision,
        photoReceipts: [signSbStommeDiaryPhotoUpload({ ...scope, entryId: record.id, requestId: form.requestId }, photoUrls[0])],
      };
      await expect(saveSbStommeDiaryEntry(scope.siteId, input)).resolves.toMatchObject({ ok: false });
      expect(mockTx.sitediaryrecords.update).not.toHaveBeenCalled();
      await expect(saveSbStommeDiaryEntry(scope.siteId, { ...input, removedPhotoUrls: [Photos[0]] })).resolves.toMatchObject({ ok: true });
      expect(mockTx.sitediaryrecords.update.mock.calls[0][0].data.Photos).toEqual([...Photos.slice(1), photoUrls[0]]);
    });

    it("authorizes edit uploads only for a diary entry in the project and protects already attached files from draft cleanup", async () => {
      const uploadInput = { siteId: scope.siteId, requestId: scope.requestId, entryId: record.id };
      await expect(authorizeSbStommeDiaryPhotoUpload(mockTx as never, scope.userId, uploadInput)).resolves.toBeNull();
      expect(mockTx.sitediaryrecords.findFirst).toHaveBeenLastCalledWith(expect.objectContaining({ where: { id: record.id, ...projectScope } }));

      const receipt = signSbStommeDiaryPhotoUpload({ ...scope, entryId: record.id }, photoUrls[0], "edit-upload-key");
      await discardSbStommeDiaryPhotoUploads(scope.siteId, scope.requestId, [receipt]);
      expect(deleteWorkFormPhotos).not.toHaveBeenCalled();
      await discardSbStommeDiaryPhotoUploads(scope.siteId, scope.requestId, [receipt], record.id);
      expect(deleteWorkFormPhotos).toHaveBeenCalledWith([{ key: "edit-upload-key" }]);
      mockTx.sitediaryrecords.findFirst.mockResolvedValueOnce({ id: record.id });
      await discardSbStommeDiaryPhotoUploads(scope.siteId, scope.requestId, [receipt], record.id);
      expect(deleteWorkFormPhotos).toHaveBeenCalledTimes(1);
      expect(mockTx.sitediaryrecords.findFirst).toHaveBeenLastCalledWith(expect.objectContaining({
        where: expect.objectContaining({ AND: [{ OR: [
          { Photos: { hasSome: [photoUrls[0]] } },
          { photoAttachments: { some: { OR: [
            { URL: { in: [photoUrls[0]] } }, { fileUrl: { in: [photoUrls[0]] } },
          ] } } },
        ] }] }),
      }));
    });
  });

  it("offers a manually added Forma 2 work to the foreman with its own quantity limit", async () => {
    mockTx.analytics.findUnique.mockResolvedValue({
      currentWeekProgress: {
        defaultConstructionForma2: {
          document: {
            id: "doc",
            positions: [
              {
                id: "extra",
                code: "PD-1",
                name: "Papildu montāža",
                categoryName: "Papildu darbi",
                kind: "work",
                unit: "gab",
                plannedQuantity: 4,
                additionalWork: true,
                manualAssignmentOnly: true,
              },
            ],
          },
        },
      },
    });
    mockTx.sitediaryrecords.findFirst.mockResolvedValue(null);
    const form = await getSbStommeDiaryEditor("pilot");
    expect(form.works).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: "forma2:extra",
          name: "Papildu montāža",
          additionalWork: true,
          cap: 4,
        }),
      ]),
    );
    await expect(
      saveSbStommeDiaryEntry("pilot", {
        ...entryInput,
        workId: "forma2:extra",
        amount: "5",
      }),
    ).resolves.toMatchObject({ ok: false });
    expect(mockTx.sitediaryrecords.create).not.toHaveBeenCalled();
    await expect(
      saveSbStommeDiaryEntry("pilot", {
        ...entryInput,
        workId: "forma2:extra",
        amount: "100",
        unit: "%",
      }),
    ).resolves.toMatchObject({ ok: true });
    expect(mockTx.sitediaryrecords.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          Works: "Papildu montāža",
          Amounts: 4,
          evalMetadata: expect.objectContaining({
            sbStommeManagement: expect.objectContaining({
              position: { documentId: "doc", positionId: "extra" },
            }),
          }),
        }),
      }),
    );
  });

  it("rejects over-plan quantities and all writes without the pilot manager grant", async () => {
    mockTx.sitediaryrecords.findFirst.mockResolvedValue(null);
    await expect(
      saveSbStommeDiaryEntry("pilot", { ...entryInput, amount: "5" }),
    ).resolves.toMatchObject({ ok: false });
    await expect(saveSbStommeDiaryEntry("other", entryInput)).rejects.toThrow(
      "Nav piekļuves",
    );
    expect(mockTx.sitediaryrecords.create).not.toHaveBeenCalled();
  });

  it("rejects a web quantity that would use volume already reserved by a worker report", async () => {
    mockTx.sitediaryrecords.findFirst.mockResolvedValue(null);
    mockTx.sitediaryrecords.findMany.mockResolvedValue([
      { ...record, Amounts: 3 },
    ]);
    await expect(
      saveSbStommeDiaryEntry("pilot", { ...entryInput, amount: "2" }),
    ).resolves.toMatchObject({
      ok: false,
      message: expect.stringContaining("Atlikušais apjoms 1 gab"),
    });
    expect(mockTx.sitediaryrecords.create).not.toHaveBeenCalled();
    expect(mockTx.sitediaryrecords.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          siteId: "pilot",
          organizationId: DEIVIDS_ORGANIZATION_ID,
        }),
      }),
    );
  });

  it("does not offer an approval to an unapproved user or for a report without a completed work entry", async () => {
    await expect(
      approveSbStommeDiaryEntry("other", record.id, "any"),
    ).rejects.toThrow("Nav piekļuves");
    mockTx.sitediaryrecords.findFirst.mockResolvedValue({
      ...record,
      Works: null,
    });
    await expect(
      approveSbStommeDiaryEntry("pilot", record.id, "any"),
    ).resolves.toMatchObject({ ok: false });
    expect(mockTx.sitediaryrecords.update).not.toHaveBeenCalled();
  });

  it("looks up weather with the project's Google Maps link and the selected Riga day", async () => {
    jest
      .mocked(fetchSiteWeatherDay)
      .mockResolvedValue([
        { hour: 10, temperatureC: -2, windSpeedMs: 3, precipitationMm: 0.4 },
      ]);
    await expect(
      getSbStommeDiaryWeather("pilot", "2026-12-15"),
    ).resolves.toMatchObject({
      ok: true,
      weather: expect.stringContaining("−2"),
    });
    expect(fetchSiteWeatherDay).toHaveBeenCalledWith(
      "2026-12-15",
      expect.any(String),
      { latitude: 56.95, longitude: 24.1 },
    );
    expect(getSiteDayWeather).not.toHaveBeenCalled();
  });

  it("loads the requested day's weather from the saved OpenStreetMap area location", async () => {
    mockTx.site.findFirst.mockResolvedValue({
      geofencePolygon: [
        { lat: 56.94, lng: 24.09 },
        { lat: 56.94, lng: 24.11 },
        { lat: 56.96, lng: 24.11 },
        { lat: 56.96, lng: 24.09 },
      ],
      geofenceMapLink:
        "https://www.openstreetmap.org/?mlat=56.95&mlon=24.1#map=18/56.95/24.1",
    });
    jest
      .mocked(fetchSiteWeatherDay)
      .mockResolvedValue([
        { hour: 10, temperatureC: 5, windSpeedMs: 2, precipitationMm: 0 },
      ]);
    await expect(
      getSbStommeDiaryWeather("pilot", "2026-12-15"),
    ).resolves.toMatchObject({
      ok: true,
      weather: expect.stringContaining("5 °C"),
    });
    expect(fetchSiteWeatherDay).toHaveBeenCalledWith(
      "2026-12-15",
      expect.any(String),
      { latitude: 56.95, longitude: 24.1 },
    );
  });

  it("uses coordinates saved in project settings ahead of the geofence", async () => {
    mockTx.site.findFirst.mockResolvedValue({
      geofencePolygon: [{ lat: 57, lng: 24 }],
      geofenceMapLink: "https://maps.google.com/maps?ll=56.95,24.1",
    });
    jest
      .mocked(fetchSiteWeatherDay)
      .mockResolvedValue([
        { hour: 10, temperatureC: 4, windSpeedMs: 2, precipitationMm: 0 },
      ]);
    await expect(
      getSbStommeDiaryWeather("pilot", "2026-12-15"),
    ).resolves.toMatchObject({
      ok: true,
      weather: expect.stringContaining("4 °C"),
    });
    expect(fetchSiteWeatherDay).toHaveBeenCalledWith(
      "2026-12-15",
      expect.any(String),
      { latitude: 56.95, longitude: 24.1 },
    );
    expect(getSiteDayWeather).not.toHaveBeenCalled();
  });

  it("uses the geofence as a fallback and reports missing project coordinates", async () => {
    mockTx.site.findFirst.mockResolvedValueOnce({
      geofencePolygon: [
        { lat: 56.95, lng: 24.1 },
        { lat: 56.94, lng: 24.1 },
        { lat: 56.95, lng: 24.11 },
      ],
      geofenceMapLink: null,
    });
    jest.mocked(getSiteDayWeather).mockResolvedValueOnce({
      dayISO: "2026-12-15",
      location: { latitude: 56.95, longitude: 24.1 },
      hours: [
        { hour: 10, temperatureC: 0, windSpeedMs: 0, precipitationMm: 0 },
      ],
      address: null,
      addressFromRegistry: false,
      unavailableReason: undefined,
    });
    await expect(
      getSbStommeDiaryWeather("pilot", "2026-12-15"),
    ).resolves.toMatchObject({
      ok: true,
      weather: expect.stringContaining("0 °C"),
    });
    expect(getSiteDayWeather).toHaveBeenCalledWith({
      siteId: "pilot",
      dayISO: "2026-12-15",
    });
    mockTx.site.findFirst.mockResolvedValueOnce({
      geofencePolygon: null,
      geofenceMapLink: null,
    });
    await expect(
      getSbStommeDiaryWeather("pilot", "2026-12-15"),
    ).resolves.toMatchObject({ ok: false, needsLocation: true });
    expect(fetchSiteWeatherDay).not.toHaveBeenCalled();
  });
});
