const createManyMock = jest.fn();
const createManyAndReturnMock = jest.fn();
const createMock = jest.fn();
const updateMock = jest.fn();
const transactionMock = jest.fn();
const queryRawMock = jest.fn();
const updateManyMock = jest.fn();
const siteFindManyMock = jest.fn();
const siteFindFirstMock = jest.fn();
const siteFindUniqueMock = jest.fn();
const analyticsFindUniqueMock = jest.fn();
const productionFlowConfigOverrideFindManyMock = jest.fn();
const flowAssignmentFindUniqueMock = jest.fn();
const projectMemberFindFirstMock = jest.fn();
const photosFindManyMock = jest.fn();
const ztcPhotosFindManyMock = jest.fn();
const ztcRecordsFindManyMock = jest.fn();
const ztcRecordsCountMock = jest.fn();
const siteDiaryCountMock = jest.fn();
const deviationCountMock = jest.fn();
const deviationFindManyMock = jest.fn();
const inspectionCountMock = jest.fn();
const inspectionFindManyMock = jest.fn();
const photosFindUniqueMock = jest.fn();
const photosUpdateMock = jest.fn();
const photosUpdateManyMock = jest.fn();
const photosDeleteMock = jest.fn();
const bisMaterialFindManyMock = jest.fn();
const siteDiaryFindManyMock = jest.fn();
const siteDiaryGroupByMock = jest.fn();
const workersFindManyMock = jest.fn();
const usersFindManyMock = jest.fn();
const siteDiaryFindUniqueMock = jest.fn();
const siteDiaryFindFirstMock = jest.fn();
const batchCreateMock = jest.fn();
const intakeRunUpdateManyMock = jest.fn();
const batchFindFirstMock = jest.fn();
const batchFindUniqueMock = jest.fn();
const batchUpdateManyMock = jest.fn();
const correctionAuditFindUniqueMock = jest.fn();
const correctionAuditCreateMock = jest.fn();
const correctionSessionFindUniqueMock = jest.fn();
const correctionSessionDeleteManyMock = jest.fn();
const revalidatePathMock = jest.fn();
let createdRowIndex = 0;

jest.mock("next/cache", () => ({
  revalidatePath: revalidatePathMock,
}));

jest.mock("@/lib/utils/db", () => ({
  prisma: {
    $transaction: transactionMock,
    $queryRaw: queryRawMock,
    site: {
      findMany: siteFindManyMock,
      findFirst: siteFindFirstMock,
      findUnique: siteFindUniqueMock,
    },
    analytics: { findUnique: analyticsFindUniqueMock },
    productionFlowConfigOverride: {
      findMany: productionFlowConfigOverrideFindManyMock,
    },
    flowAssignment: {
      findUnique: flowAssignmentFindUniqueMock,
    },
    workers: { findMany: workersFindManyMock },
    user: { findMany: usersFindManyMock },
    sbStommeProjectMember: { findFirst: projectMemberFindFirstMock },
    sbStommeDeviation: { count: deviationCountMock, findMany: deviationFindManyMock },
    sbStommeInspection: { count: inspectionCountMock, findMany: inspectionFindManyMock },
    photos: {
      findMany: photosFindManyMock,
      findUnique: photosFindUniqueMock,
      update: photosUpdateMock,
      updateMany: photosUpdateManyMock,
      delete: photosDeleteMock,
    },
    ztcPhoto: { findMany: ztcPhotosFindManyMock },
    ztcRecords: { findMany: ztcRecordsFindManyMock, count: ztcRecordsCountMock },
    bISmaterialRecords: {
      findMany: bisMaterialFindManyMock,
    },
    sitediaryrecords: {
      create: createMock,
      createMany: createManyMock,
      createManyAndReturn: createManyAndReturnMock,
      update: updateMock,
      updateMany: updateManyMock,
      findMany: siteDiaryFindManyMock,
      groupBy: siteDiaryGroupByMock,
      count: siteDiaryCountMock,
      findUnique: siteDiaryFindUniqueMock,
      findFirst: siteDiaryFindFirstMock,
    },
    siteDiarySaveBatch: {
      create: batchCreateMock,
      findFirst: batchFindFirstMock,
      findUnique: batchFindUniqueMock,
      updateMany: batchUpdateManyMock,
    },
    siteDiaryCorrectionAudit: {
      findUnique: correctionAuditFindUniqueMock,
      create: correctionAuditCreateMock,
    },
    siteDiaryCorrectionSession: {
      findUnique: correctionSessionFindUniqueMock,
      deleteMany: correctionSessionDeleteManyMock,
    },
  },
}));

jest.mock("@/lib/utils/requireUser", () => ({
  requireUser: jest.fn(),
}));

jest.mock("@/server/actions/BIS/service", () => ({
  requireBisAccessTokenForSite: jest.fn(),
  getBisBaseUrl: jest.fn(),
}));

jest.mock("@/server/actions/BIS/TestBisEnv/relay", () => ({
  bisFetch: jest.fn(),
}));
jest.mock("@/server/actions/bis-diary-references", () => ({
  validateBisDiaryReferences: jest.fn(),
}));

jest.mock("./shared-actions", () => ({
  getOrganizationIdByUserId: jest.fn(async () => "org-1"),
  getOrganizationIdByWorkerId: jest.fn(async () => "org-worker-1"),
  orgCheck: jest.fn(),
}));

jest.mock("./whatsapp-actions", () => ({
  getUserFullNameById: jest.fn(async () => "Test Manager"),
  getWorkerFullNameById: jest.fn(async () => "Test Worker"),
}));
jest.mock("@/lib/photos/flow-photo-store", () => {
  const getSitePhotoStore = jest.fn(async () => require("@/lib/utils/db").prisma.photos);
  return {
    getSitePhotoStore,
    getSitePhotoContext: jest.fn(async () => ({
      flowModuleKey: "default-construction",
      photoStore: await getSitePhotoStore(),
    })),
    getUserPhotoStore: jest.fn(async () => require("@/lib/utils/db").prisma.photos),
    photoStoreForFlow: jest.fn(() => require("@/lib/utils/db").prisma.photos),
  };
});
jest.mock("@/flows/ztc-production/backend/site-configuration", () => ({
  loadZtcSiteConfiguration: jest.fn((siteId: string) => siteFindUniqueMock({ where: { id: siteId }, select: { siteDiaryRecordsMap: true } })),
  saveZtcSiteConfiguration: jest.fn(),
}));

import {
  archiveAndReplaceSiteDiaryBatch,
  copySiteDiaryRecordsToProject,
  copySiteDiaryRecordToDate,
  getConfig,
  getConstructionDiaryFilterOptions,
  getLimeniDiarySnapshot,
  getPendingSiteDiaryCorrection,
  getPhotosByDate,
  getSiteDiaryMediaOnlyDays,
  getSiteDiaryRecordsPage,
  getSiteDayWeather,
  getSitediaryRecordsBySiteIdForExcel,
  getSiteDiaryProjectCopyTargets,
  movePhotoToDate,
  movePhotosToDate,
  saveSiteDiaryRecord,
  sendSiteDiaryRecordToBis,
  updateSiteDiaryRecord,
} from "./site-diary-actions";
import { validateBisDiaryReferences } from "./bis-diary-references";
import { requireBisAccessTokenForSite, getBisBaseUrl } from "./BIS/service";
import { bisFetch } from "./BIS/TestBisEnv/relay";
import { requireUser } from "@/lib/utils/requireUser";
import { getSitePhotoContext, getSitePhotoStore } from "@/lib/photos/flow-photo-store";
import { prisma } from "@/lib/utils/db";
import { orgCheck } from "./shared-actions";
import { runWithWhatsappSourceContext } from "@/server/ai-flows/agents/whatsapp-agent/whatsappSourceContext";
import * as diaryReviewQueue from "@/flows/default-construction/backend/diary-review-queue";
import { diaryContentVersion } from "@/flows/sbstomme-construction/diary-record";

describe("SB Stomme reviews in the standard diary page", () => {
  const siteId = "myorg-project";
  const organizationId = "myorg";
  const options = { flowId: "default" as const, sbStommeReview: true, page: 2, pageSize: 10 };
  const date = new Date("2026-12-17T00:00:00Z");
  const assignment = { organizationId, enabled: true, flowModuleKey: "sbstomme-construction" };
  const report = {
    id: "whatsapp-pending",
    Date: date,
    Works: "Betonēšana",
    Location: "1. stāvs",
    Amounts: 2,
    Units: "m3",
    TimeInvolved: 3,
    WorkersInvolved: 1,
    workerId: "worker-1",
    sbStommeApprovedAt: null,
    sbStommeApprovedByUserId: null,
    evalMetadata: { sbStommeWorkForm: { documentId: "forma2", positionId: "p1" } },
  };
  const inspection = {
    id: "inspection-12",
    number: 12,
    inspectionDate: date,
    createdAt: new Date("2026-12-19T10:00:00Z"),
    updatedAt: new Date("2026-12-19T10:00:00Z"),
    supplier: "Piegādātājs A",
    submittedBy: "Anna Testa",
    problems: ["damage"],
    description: "Bojāta paneļa mala",
    approvedAt: null,
    photos: ["https://utfs.io/f/inspection-photo"],
  };
  const originalStructuredClone = globalThis.structuredClone;

  beforeAll(() => {
    globalThis.structuredClone ??= (value) => JSON.parse(JSON.stringify(value));
  });

  afterAll(() => {
    globalThis.structuredClone = originalStructuredClone;
  });

  beforeEach(() => {
    jest.clearAllMocks();
    analyticsFindUniqueMock.mockResolvedValue(null);
    jest.mocked(requireUser).mockResolvedValueOnce({ id: "foreman-1" } as never);
    siteFindFirstMock.mockResolvedValueOnce({
      id: siteId,
      organizationId,
      siteDiaryRecordsMap: {
        Location: { DropDownOptions: { floor: "Pagrabs", wing: "Rietumu spārns" } },
      },
    });
    flowAssignmentFindUniqueMock.mockResolvedValueOnce(assignment);
    projectMemberFindFirstMock.mockResolvedValueOnce({
      role: "foreman",
      approvedAt: date,
      approvedByUserId: "manager-1",
    });
    siteDiaryCountMock.mockResolvedValue(24);
    deviationCountMock.mockResolvedValue(0);
    deviationFindManyMock.mockResolvedValue([]);
    inspectionCountMock.mockResolvedValue(0);
    inspectionFindManyMock.mockResolvedValue([]);
  });

  afterEach(() => {
    jest.mocked(requireUser).mockReset();
    siteFindFirstMock.mockReset();
    flowAssignmentFindUniqueMock.mockReset();
    projectMemberFindFirstMock.mockReset();
    siteDiaryFindManyMock.mockReset();
    siteDiaryGroupByMock.mockReset();
    deviationFindManyMock.mockReset();
    inspectionCountMock.mockReset();
    inspectionFindManyMock.mockReset();
    analyticsFindUniqueMock.mockReset();
  });

  it("reads configured locations and the complete work and employee catalog for SB Stomme", async () => {
    siteDiaryGroupByMock.mockResolvedValueOnce([
      { Works: "Betonēšana" },
      { Works: "Vecāks montāžas darbs" },
      { Works: " " },
    ]);
    siteDiaryGroupByMock.mockResolvedValueOnce([{ Location: "Ground floor" }]);
    workersFindManyMock.mockResolvedValueOnce([
      { id: "current-worker", name: "Jānis", surname: "Bērziņš" },
      { id: "historical-worker", name: "Jānis", surname: "Bērziņš" },
    ]);
    usersFindManyMock.mockResolvedValueOnce([{ id: "foreman-1", firstName: "Anna", lastName: "Testa" }]);
    deviationFindManyMock.mockResolvedValueOnce([
      { workerId: "deviation-worker", reportedBy: "Vēsturiskais darbinieks" },
      { workerId: "user:manager-2", reportedBy: "Vadītājs Testa" },
    ]);
    inspectionFindManyMock.mockResolvedValueOnce([{ submittedByKind: "user", submittedById: "inspector-1", submittedBy: "Pēteris Testa" }]);
    await expect(getConstructionDiaryFilterOptions(siteId, { sbStommeReview: true })).resolves.toEqual({
      works: ["Betonēšana", "Vecāks montāžas darbs"],
      locations: ["Pagrabs", "Rietumu spārns"],
      workers: expect.arrayContaining([
        { key: "worker:current-worker", label: "Jānis Bērziņš" },
        { key: "worker:historical-worker", label: "Jānis Bērziņš" },
        { key: "user:foreman-1", label: "Anna Testa" },
        { key: "worker:deviation-worker", label: "Vēsturiskais darbinieks" },
        { key: "user:manager-2", label: "Vadītājs Testa" },
        { key: "user:inspector-1", label: "Pēteris Testa" },
      ]),
    });
    const where = { siteId, archivedAt: null, OR: [{ organizationId }, { organizationId: null }] };
    expect(siteDiaryGroupByMock).toHaveBeenNthCalledWith(1, { by: ["Works"], where: { ...where, Works: { not: null } } });
    expect(workersFindManyMock).toHaveBeenCalledWith(expect.objectContaining({ where: { sitediaryrecords: { some: where } } }));
    expect(usersFindManyMock).toHaveBeenCalledWith(expect.objectContaining({ where: { sitediaryrecords: { some: {
      ...where, workerId: null, evalMetadata: { path: ["sbStommeManagement", "ownWork"], equals: true },
    } } } }));
    expect(deviationFindManyMock).toHaveBeenCalledWith(expect.objectContaining({ where: { siteId, organizationId }, distinct: ["workerId"] }));
    expect(inspectionFindManyMock).toHaveBeenCalledWith(expect.objectContaining({ where: { siteId, organizationId }, distinct: ["submittedByKind", "submittedById"] }));
    jest.mocked(requireUser).mockResolvedValueOnce({ id: "foreman-1" } as never);
    siteFindFirstMock.mockResolvedValueOnce(null);
    await expect(getConstructionDiaryFilterOptions("another-site", { sbStommeReview: true })).rejects.toThrow("Nav piekļuves projektam");
    expect(siteDiaryGroupByMock).toHaveBeenCalledTimes(1);
    expect(workersFindManyMock).toHaveBeenCalledTimes(1);
    expect(usersFindManyMock).toHaveBeenCalledTimes(1);
  });

  it.each(["worker", "user"] as const)("filters a %s by identity across the whole diary before paging", async (kind) => {
    const employeeId = kind === "worker" ? "worker-1" : "foreman-1";
    const row = {
      ...report,
      workerId: kind === "worker" ? employeeId : null,
      userId: "foreman-1",
      Worker: kind === "worker" ? { name: "Jānis", surname: "Bērziņš" } : null,
      User: { firstName: "Anna", lastName: "Testa" },
      evalMetadata: { sbStommeManagement: { ownWork: kind === "user", weather: null } },
    };
    siteDiaryFindManyMock.mockResolvedValueOnce([row]);
    const filtered = await getSiteDiaryRecordsPage(siteId, {
      ...options, workFilter: "Betonēšana", floorFilter: "1. stāvs", dateFrom: "2026-12-01",
      sbStommeWorkerFilter: `${kind}:${employeeId}`,
    });
    const identity = kind === "worker" ? { workerId: employeeId } : {
      userId: employeeId, workerId: null,
      evalMetadata: { path: ["sbStommeManagement", "ownWork"], equals: true },
    };
    const where = expect.objectContaining({
      siteId, archivedAt: null, OR: [{ organizationId }, { organizationId: null }],
      AND: expect.arrayContaining([identity, { Works: "Betonēšana" }, { Location: "1. stāvs" }, { Date: { gte: expect.any(Date) } }]),
    });
    expect(siteDiaryCountMock).toHaveBeenCalledWith({ where });
    expect(siteDiaryFindManyMock).toHaveBeenCalledWith(expect.objectContaining({ where, skip: 10, take: 10 }));
    expect(filtered).toMatchObject({ page: 2, totalCount: 24, rows: [{ id: row.id, sbStommePerson: {
      key: `${kind}:${employeeId}`, label: kind === "worker" ? "Jānis Bērziņš" : "Anna Testa",
    } }] });
  });

  it("combines the selected works, locations and people before paging or exporting", async () => {
    siteDiaryFindManyMock.mockResolvedValue([]);
    const filters = {
      ...options,
      workFilters: ["Betonēšana", "Montāža"],
      floorFilters: ["1. stāvs", "2. stāvs"],
      sbStommeWorkerFilters: ["worker:worker-1", "user:foreman-1"],
    };
    const where = expect.objectContaining({
      siteId,
      archivedAt: null,
      OR: [{ organizationId }, { organizationId: null }],
      AND: expect.arrayContaining([
        { Works: { in: filters.workFilters } },
        { Location: { in: filters.floorFilters } },
        { OR: [
          { workerId: "worker-1" },
          { userId: "foreman-1", workerId: null, evalMetadata: { path: ["sbStommeManagement", "ownWork"], equals: true } },
        ] },
      ]),
    });
    await expect(getSiteDiaryRecordsPage(siteId, filters)).resolves.toMatchObject({ page: 2, totalCount: 24 });
    expect(siteDiaryCountMock).toHaveBeenCalledWith({ where });
    expect(siteDiaryFindManyMock).toHaveBeenCalledWith(expect.objectContaining({ where, skip: 10, take: 10 }));
    expect(deviationCountMock).not.toHaveBeenCalled();
    expect(inspectionCountMock).not.toHaveBeenCalled();

    jest.mocked(requireUser).mockResolvedValueOnce({ id: "foreman-1" } as never);
    siteFindFirstMock.mockResolvedValueOnce({ id: siteId, organizationId });
    flowAssignmentFindUniqueMock.mockResolvedValueOnce(assignment);
    projectMemberFindFirstMock.mockResolvedValueOnce({ role: "foreman", approvedAt: date, approvedByUserId: "manager-1" });
    await getSitediaryRecordsBySiteIdForExcel(siteId, filters);
    expect(siteDiaryFindManyMock).toHaveBeenLastCalledWith(expect.objectContaining({ where }));
    expect(siteDiaryFindManyMock.mock.lastCall?.[0]).not.toHaveProperty("take");
  });

  it("applies multiple employee identities to work, nonconformity and inspection rows in diary and Excel queries", async () => {
    const workerId = "worker-1";
    const worker = { key: `worker:${workerId}`, label: "Jānis Bērziņš" };
    const row = { ...report, Worker: { name: "Jānis", surname: "Bērziņš" }, User: { firstName: "Anna", lastName: "Testa" } };
    const deviation = { id: "dev-1", number: 7, createdAt: date, description: "Bojāta mala", proposedFix: "Salabot", reportedBy: worker.label, workerId, projectAddress: null, estimatedCost: null, currency: "SEK", resolvedAt: null, photos: [] };
    const inspected = { ...inspection, submittedBy: worker.label, submittedByKind: "worker", submittedById: workerId };
    siteDiaryCountMock.mockResolvedValue(1);
    deviationCountMock.mockResolvedValue(1);
    inspectionCountMock.mockResolvedValue(1);
    siteDiaryFindManyMock.mockResolvedValue([row]);
    deviationFindManyMock.mockResolvedValue([deviation]);
    inspectionFindManyMock.mockResolvedValue([inspected]);
    const workerOptions = {
      ...options,
      page: 1,
      workFilters: ["Neatbilstības", "Betonēšana", "Pieņemšanas kontrole"],
      sbStommeWorkerFilters: [worker.key, "user:foreman-1"],
      sbStommeDeviationStatus: "open" as const,
      sbStommeInspectionStatus: "pending" as const,
      keyword: "mala",
    };
    const filtered = await getSiteDiaryRecordsPage(siteId, workerOptions);
    expect(filtered.totalCount).toBe(3);
    expect(filtered.rows).toEqual(expect.arrayContaining([
      expect.objectContaining({ id: row.id, sbStommePerson: worker, createdBy: worker.label }),
      expect.objectContaining({ id: "deviation:dev-1", sbStommePerson: worker }),
      expect.objectContaining({ id: "inspection:inspection-12", sbStommePerson: worker }),
    ]));
    const workWhere = expect.objectContaining({
      siteId,
      archivedAt: null,
      OR: [{ organizationId }, { organizationId: null }],
      AND: expect.arrayContaining([
        { Works: { in: ["Betonēšana"] } },
        { OR: [
          { workerId },
          { userId: "foreman-1", workerId: null, evalMetadata: { path: ["sbStommeManagement", "ownWork"], equals: true } },
        ] },
      ]),
    });
    const keyword = { contains: "mala", mode: "insensitive" };
    const deviationWhere = expect.objectContaining({
      siteId,
      organizationId,
      workerId: { in: [workerId, "user:foreman-1"] },
      resolvedAt: null,
      OR: expect.arrayContaining([{ description: keyword }]),
    });
    const inspectionWhere = expect.objectContaining({
      siteId,
      organizationId,
      approvedAt: null,
      AND: [{ OR: [
        { submittedByKind: "worker", submittedById: workerId },
        { submittedByKind: "user", submittedById: "foreman-1" },
      ] }],
      OR: expect.arrayContaining([{ description: keyword }]),
    });
    expect(siteDiaryCountMock).toHaveBeenCalledWith({ where: workWhere });
    expect(deviationCountMock).toHaveBeenCalledWith({ where: deviationWhere });
    expect(inspectionCountMock).toHaveBeenCalledWith({ where: inspectionWhere });

    jest.mocked(requireUser).mockResolvedValueOnce({ id: "foreman-1" } as never);
    siteFindFirstMock.mockResolvedValueOnce({ id: siteId, organizationId });
    flowAssignmentFindUniqueMock.mockResolvedValueOnce(assignment);
    projectMemberFindFirstMock.mockResolvedValueOnce({ role: "foreman", approvedAt: date, approvedByUserId: "manager-1" });
    const exported = await getSitediaryRecordsBySiteIdForExcel(siteId, workerOptions);
    expect(exported).toEqual(expect.arrayContaining([
      expect.objectContaining({ id: row.id, createdBy: worker.label }),
      expect.objectContaining({ id: "deviation:dev-1" }),
      expect.objectContaining({ id: "inspection:inspection-12" }),
    ]));
    expect(siteDiaryFindManyMock).toHaveBeenLastCalledWith(expect.objectContaining({ where: workWhere }));
    expect(deviationFindManyMock).toHaveBeenLastCalledWith(expect.objectContaining({ where: deviationWhere }));
    expect(inspectionFindManyMock).toHaveBeenLastCalledWith(expect.objectContaining({ where: inspectionWhere }));
  });

  it("does not add unrelated photo-only days to an employee's filtered diary", async () => {
    photosFindManyMock.mockResolvedValue([{ Date: date, Comment: "Cits projekts", Location: null }]);
    siteDiaryFindManyMock.mockResolvedValue([]);
    await expect(getSiteDiaryMediaOnlyDays(siteId, { ...options, sbStommeWorkerFilters: ["worker:worker-1", "user:foreman-1"] })).resolves.toEqual([]);
    expect(photosFindManyMock).not.toHaveBeenCalled();
  });

  it("includes current review state from the paginated MyOrg query", async () => {
    const approved = { ...report, id: "whatsapp-approved" };
    const approvedFields = { sbStommeApprovedAt: date, sbStommeApprovedByUserId: "foreman-1" };
    siteDiaryFindManyMock.mockResolvedValueOnce([
      report,
      {
        ...approved,
        ...approvedFields,
        evalMetadata: { ...report.evalMetadata, sbStommeApprovedVersion: diaryContentVersion(approved) },
      },
      {
        ...report,
        ...approvedFields,
        id: "whatsapp-changed",
        evalMetadata: { ...report.evalMetadata, sbStommeApprovedVersion: "old-content" },
      },
      { ...report, id: "ordinary-diary-row", evalMetadata: null },
    ]);

    const page = await getSiteDiaryRecordsPage(siteId, options);

    expect(page).toMatchObject({ page: 2, totalCount: 24 });
    expect(page.rows.map((row) => row.sbStommeReview?.status)).toEqual([
      "pending", "approved", "pending", undefined,
    ]);
    expect(page.rows[0]).toMatchObject({
      id: report.id,
      sbStommeReview: { status: "pending", revision: expect.any(String) },
    });
    expect(page.rows[0]).not.toHaveProperty("evalMetadata");
    expect(page.rows[0]).not.toHaveProperty("workerId");
    expect(siteDiaryFindManyMock).toHaveBeenCalledTimes(1);
    expect(siteDiaryFindManyMock).toHaveBeenCalledWith(expect.objectContaining({
      where: expect.objectContaining({ siteId, archivedAt: null, OR: [{ organizationId }, { organizationId: null }] }),
      skip: 10,
      take: 10,
      select: expect.objectContaining({ sbStommeApprovedAt: true, sbStommeApprovedByUserId: true }),
    }));
  });

  it("uses recorded work ranges from metadata when the range matches the work duration", async () => {
    const rangedReport = {
      ...report,
      TimeInvolved: 2.75,
      evalMetadata: {
        sbStommeWorkForm: {
          ...report.evalMetadata.sbStommeWorkForm,
          timeRange: { start: "9:30", end: "12:15" },
        },
      },
    };
    siteDiaryFindManyMock.mockResolvedValueOnce([
      rangedReport,
      { ...rangedReport, id: "mismatched-duration", TimeInvolved: 3 },
      { ...report, id: "duration-only" },
    ]);

    const { rows } = await getSiteDiaryRecordsPage(siteId, options);

    expect(rows[0]).toMatchObject({
      sbStommeTimeRange: "09:30–12:15",
      TimeInvolved: "2.75",
      WorkersInvolved: "1",
    });
    expect(rows[0]).not.toHaveProperty("evalMetadata");
    expect(rows[1]).not.toHaveProperty("sbStommeTimeRange");
    expect(rows[2]).not.toHaveProperty("sbStommeTimeRange");
  });

  it("includes managers' own work in the review workflow of the standard diary", async () => {
    const ownWork = {
      ...report,
      id: "manager-entry",
      workerId: null,
      userId: "foreman-1",
      User: { firstName: "Darbu", lastName: "Vadītājs" },
      evalMetadata: {
        sbStommeManagement: {
          ownWork: true,
          weather: null,
          position: { documentId: "forma2", positionId: "p1" },
        },
      },
    };
    const approved = { ...ownWork, id: "manager-approved" };
    siteDiaryFindManyMock.mockResolvedValueOnce([
      ownWork,
      {
        ...approved,
        sbStommeApprovedAt: date,
        sbStommeApprovedByUserId: "manager-1",
        evalMetadata: { ...approved.evalMetadata, sbStommeApprovedVersion: diaryContentVersion(approved) },
      },
      {
        ...ownWork,
        id: "manager-default",
        evalMetadata: { sbStommeManagement: { ownWork: true, weather: null, position: null } },
      },
      { ...ownWork, id: "historical-web-entry", evalMetadata: null },
      { ...report, id: "historical-worker-entry", evalMetadata: null },
    ]);

    const page = await getSiteDiaryRecordsPage(siteId, options);

    expect(page.rows.map((row) => row.sbStommeReview?.status)).toEqual([
      "pending", "approved", "pending", undefined, undefined,
    ]);
    expect(page.rows[0]).toMatchObject({
      id: ownWork.id,
      createdBy: "Darbu Vadītājs",
      sbStommeReview: { status: "pending", revision: expect.any(String) },
    });
  });

  it.each([
    [{ name: "Jānis", surname: "Bērziņš" }, "Jānis Bērziņš"],
    [{ name: null, surname: null }, "Darbinieks"],
  ] as const)("shows a Web entry made by a manager under the assigned worker as %O", async (worker, label) => {
    siteDiaryFindManyMock.mockResolvedValueOnce([{
      ...report,
      workerId: "worker-1",
      userId: "foreman-1",
      User: { firstName: "Darbu", lastName: "Vadītājs" },
      Worker: worker,
      evalMetadata: {
        sbStommeManagement: { ownWork: false, weather: null, position: null },
      },
    }]);

    const page = await getSiteDiaryRecordsPage(siteId, {
      ...options,
      sbStommeWorkerFilter: "worker:worker-1",
    });

    expect(page.rows[0]).toMatchObject({
      createdBy: label,
      sbStommePerson: { key: "worker:worker-1", label },
      sbStommeReview: { status: "pending", revision: expect.any(String) },
    });
  });

  it("uses the exact Forma 2 position codes for recorded SB Stomme works", async () => {
    const position = (positionId: string, documentId = "forma2") => ({ documentId, positionId });
    const row = (id: string, evalMetadata: unknown = null, Works = report.Works) => ({
      ...report, id, Works, evalMetadata,
    });
    analyticsFindUniqueMock.mockResolvedValue({
      currentWeekProgress: {
        defaultConstructionForma2: {
          document: {
            id: "forma2",
            positions: [
              { id: "p1", code: "1.1", name: "Betonēšana", kind: "work" },
              { id: "p2", code: "2.16", name: "Betonēšana", kind: "work" },
            ],
          },
          allocations: [
            { sourceType: "work", sourceId: "first", positionId: "p2", method: "automatic" },
            { sourceType: "work", sourceId: "historical", positionId: "p2", method: "manual" },
            { sourceType: "work", sourceId: "overridden", positionId: "p2", method: "manual", overrideJournalPosition: true },
          ],
        },
      },
    });
    siteDiaryFindManyMock.mockResolvedValueOnce([
      row("first", { sbStommeWorkForm: position("p1") }),
      row("second", { sbStommeWorkForm: position("p2") }),
      row("corrected", {
        sbStommeWorkForm: position("p1"),
        sbStommeManagement: { ownWork: false, weather: null, position: position("p2") },
      }),
      row("historical"),
      row("overridden", { sbStommeWorkForm: position("p1") }),
      row("legacy-numbered", null, "1.1 Betonēšana"),
      row("unlinked"),
      row("removed-estimate", { sbStommeWorkForm: position("p1", "old-document") }),
      row("default-work", {
        sbStommeWorkForm: position("p1"),
        sbStommeManagement: { ownWork: false, weather: null, position: null },
      }),
    ]);

    const page = await getSiteDiaryRecordsPage(siteId, options);

    expect(page.rows.map((record) => record.sbStommePositionCode)).toEqual([
      "1.1", "2.16", "2.16", "2.16", "2.16", "1.1", undefined, undefined, undefined,
    ]);
    expect(page.rows[0].Works).toBe(report.Works);
    expect(page.rows[5].Works).toBe("1.1 Betonēšana");
    expect(analyticsFindUniqueMock).toHaveBeenCalledTimes(1);
    expect(analyticsFindUniqueMock).toHaveBeenCalledWith({
      where: { siteId },
      select: { currentWeekProgress: true },
    });
  });

  it("does not request Forma 2 prefixes for the regular construction diary", async () => {
    siteDiaryFindManyMock.mockResolvedValueOnce([report]);
    const page = await getSiteDiaryRecordsPage(siteId, { ...options, sbStommeReview: false });
    expect(page.rows[0].Works).toBe(report.Works);
    expect(page.rows[0]).not.toHaveProperty("sbStommePositionCode");
    expect(analyticsFindUniqueMock).not.toHaveBeenCalled();
  });

  it("interleaves existing and new nonconformities with work records across date-sorted pages", async () => {
    jest.mocked(requireUser).mockResolvedValue({ id: "foreman-1" } as never);
    siteFindFirstMock.mockResolvedValue({ id: siteId, organizationId });
    flowAssignmentFindUniqueMock.mockResolvedValue(assignment);
    projectMemberFindFirstMock.mockResolvedValue({ role: "foreman", approvedAt: date, approvedByUserId: "manager-1" });
    const works = [
      { ...report, id: "work-new", Date: new Date("2026-12-19T00:00:00Z"), createdAt: new Date("2026-12-19T12:00:00Z") },
      { ...report, id: "work-same-day", Date: date, createdAt: new Date("2026-12-17T06:00:00Z") },
      { ...report, id: "work-old", Date: new Date("2026-12-16T00:00:00Z"), createdAt: new Date("2026-12-16T12:00:00Z") },
    ];
    const deviations = [
      { id: "dev-new", number: 7, createdAt: new Date("2026-12-18T10:00:00Z"), description: "Bojāta mala", proposedFix: "Salabot", reportedBy: "Anna Testa", projectAddress: "Objekts", estimatedCost: null, currency: "SEK", resolvedAt: null, photos: ["https://utfs.io/f/photo"] },
      { id: "dev-same-day", number: 6, createdAt: new Date("2026-12-17T08:00:00Z"), description: "Plaisa", proposedFix: "Pārbaudīt", reportedBy: "Jānis Testa", projectAddress: null, estimatedCost: null, currency: "SEK", resolvedAt: date, photos: [] },
    ];
    siteDiaryCountMock.mockResolvedValue(works.length);
    deviationCountMock.mockResolvedValue(deviations.length);
    siteDiaryFindManyMock.mockImplementation(async ({ skip = 0, take }) => works.slice(skip, skip + take));
    deviationFindManyMock.mockImplementation(async ({ skip = 0, take }) => deviations.slice(skip, skip + take));
    const read = (page: number) => getSiteDiaryRecordsPage(siteId, { ...options, page, pageSize: 2 });
    const first = await read(1);
    const second = await read(2);
    const third = await read(3);
    expect(first).toMatchObject({ totalCount: 5, totalPages: 3 });
    expect([...first.rows, ...second.rows, ...third.rows].map(({ id }) => id)).toEqual([
      "work-new", "deviation:dev-new", "deviation:dev-same-day", "work-same-day", "work-old",
    ]);
    expect(first.rows[1]).toMatchObject({
      Date: new Date("2026-12-18T00:00:00Z"),
      Works: "Neatbilstības", Comments: "Bojāta mala", createdBy: "Anna Testa", Amounts: "", TimeInvolved: "",
      sbStommeDeviation: { id: "dev-new", number: 7, canResolve: true, proposedFix: "Salabot", resolvedAt: null },
    });
    expect(first.rows[1]).not.toHaveProperty("sbStommeReview");
    expect(deviationFindManyMock).toHaveBeenCalledWith(expect.objectContaining({ where: expect.objectContaining({ siteId, organizationId }) }));
  });

  it("filters manager nonconformities separately from historical worker submissions", async () => {
    const person = { key: "user:foreman-1", label: "Anna Testa" };
    deviationCountMock.mockResolvedValue(1);
    deviationFindManyMock.mockResolvedValue([{
      id: "manager-report", number: 12, createdAt: date, description: "Plaisa", proposedFix: "Labot",
      workerId: person.key, reportedBy: person.label, estimatedCost: null, currency: "SEK", resolvedAt: null, photos: [],
    }]);
    const page = await getSiteDiaryRecordsPage(siteId, {
      ...options, page: 1, workFilter: "Neatbilstības", sbStommeWorkerFilter: person.key,
    });
    expect(page.rows).toMatchObject([{ id: "deviation:manager-report", sbStommePerson: person, createdBy: person.label }]);
    expect(deviationCountMock).toHaveBeenCalledWith({ where: { siteId, organizationId, workerId: person.key } });
  });

  it("filters nonconformities by their Stockholm report date and selected status", async () => {
    siteDiaryCountMock.mockResolvedValue(1);
    siteDiaryFindManyMock.mockResolvedValue([{ ...report, Works: "Neatbilstības" }]);
    deviationCountMock.mockResolvedValue(1);
    deviationFindManyMock.mockResolvedValue([{ id: "late", number: 12, createdAt: new Date("2026-12-17T23:30:00Z"), description: "Plaisa", proposedFix: "Labot", reportedBy: "Anna", projectAddress: null, estimatedCost: null, currency: "SEK", resolvedAt: null, photos: [] }]);
    const page = await getSiteDiaryRecordsPage(siteId, { ...options, page: 1, workFilter: "Neatbilstības", sbStommeDeviationStatus: "open", dateFrom: "2026-12-18", dateTo: "2026-12-18" });
    expect(page.rows[0]).toMatchObject({ Date: new Date("2026-12-18T00:00:00Z"), Works: "Neatbilstības" });
    expect(page.totalCount).toBe(1);
    expect(siteDiaryCountMock).not.toHaveBeenCalled();
    expect(siteDiaryFindManyMock).not.toHaveBeenCalled();
    expect(deviationFindManyMock).toHaveBeenCalledWith(expect.objectContaining({
      where: expect.objectContaining({ siteId, organizationId, resolvedAt: null, createdAt: { gte: new Date("2026-12-17T23:00:00Z"), lt: new Date("2026-12-18T23:00:00Z") } }),
    }));
  });

  it.each([
    ["Gaida apstiprinājumu", null],
    ["Apstiprināts", { not: null }],
  ])("matches nonconformities by the displayed status %s", async (keyword, resolvedAt) => {
    await getSiteDiaryRecordsPage(siteId, { ...options, workFilter: "Neatbilstības", keyword });
    expect(deviationCountMock).toHaveBeenCalledWith({
      where: expect.objectContaining({ OR: expect.arrayContaining([{ resolvedAt }]) }),
    });
  });

  it("interleaves acceptance inspections with works and deviations by inspection date across pages", async () => {
    jest.mocked(requireUser).mockResolvedValue({ id: "foreman-1" } as never);
    siteFindFirstMock.mockResolvedValue({ id: siteId, organizationId });
    flowAssignmentFindUniqueMock.mockResolvedValue(assignment);
    projectMemberFindFirstMock.mockResolvedValue({ role: "foreman", approvedAt: date, approvedByUserId: "manager-1" });
    const works = [
      { ...report, id: "work-new", Date: new Date("2026-12-20T00:00:00Z"), createdAt: new Date("2026-12-20T09:00:00Z") },
      { ...report, id: "work-same-day", Date: date, createdAt: new Date("2026-12-17T06:00:00Z") },
    ];
    const deviations = [
      { id: "dev-1", number: 9, createdAt: new Date("2026-12-18T10:00:00Z"), description: "Plaisa", proposedFix: "Labot", reportedBy: "Jānis Testa", projectAddress: null, estimatedCost: null, currency: "SEK", resolvedAt: null, photos: [] },
    ];
    const inspections = [
      inspection,
      { ...inspection, id: "inspection-11", number: 11, inspectionDate: new Date("2026-12-16T00:00:00Z") },
    ];
    siteDiaryCountMock.mockResolvedValue(works.length);
    deviationCountMock.mockResolvedValue(deviations.length);
    inspectionCountMock.mockResolvedValue(inspections.length);
    siteDiaryFindManyMock.mockImplementation(async ({ skip = 0, take }) => works.slice(skip, skip + take));
    deviationFindManyMock.mockImplementation(async ({ skip = 0, take }) => deviations.slice(skip, skip + take));
    inspectionFindManyMock.mockImplementation(async ({ skip = 0, take }) => inspections.slice(skip, skip + take));
    const read = (page: number) => getSiteDiaryRecordsPage(siteId, { ...options, page, pageSize: 2 });
    const first = await read(1);
    const second = await read(2);
    const third = await read(3);
    expect(first).toMatchObject({ totalCount: 5, totalPages: 3 });
    expect([...first.rows, ...second.rows, ...third.rows].map(({ id }) => id)).toEqual([
      "work-new", "deviation:dev-1", "inspection:inspection-12", "work-same-day", "inspection:inspection-11",
    ]);
    expect(second.rows[0]).toMatchObject({
      Date: date, Works: "Pieņemšanas kontrole", createdBy: inspection.submittedBy, Amounts: "", TimeInvolved: "",
      Comments: expect.stringContaining(inspection.supplier),
      sbStommeInspection: { number: 12, supplier: inspection.supplier, problems: ["damage"], canReview: true, approvedAt: null },
    });
    expect(second.rows[0]).not.toHaveProperty("sbStommeReview");
    expect(inspectionFindManyMock).toHaveBeenCalledWith(expect.objectContaining({
      where: expect.objectContaining({ siteId, organizationId }),
    }));
  });

  it("filters acceptance inspections by the date, status and PK report number without querying other record types", async () => {
    inspectionCountMock.mockResolvedValue(1);
    inspectionFindManyMock.mockResolvedValue([inspection]);
    const page = await getSiteDiaryRecordsPage(siteId, {
      ...options, page: 1, workFilter: "Pieņemšanas kontrole", sbStommeInspectionStatus: "pending",
      dateFrom: "2026-12-17", dateTo: "2026-12-17", keyword: "PK-0012",
    });
    expect(page.rows[0]).toMatchObject({ id: "inspection:inspection-12", Date: date });
    expect(page.totalCount).toBe(1);
    expect(inspectionFindManyMock).toHaveBeenCalledWith(expect.objectContaining({
      where: expect.objectContaining({
        siteId, organizationId, approvedAt: null,
        inspectionDate: { gte: date, lt: new Date("2026-12-18T00:00:00Z") },
        OR: expect.arrayContaining([{ number: 12 }]),
      }),
    }));
    expect(siteDiaryCountMock).not.toHaveBeenCalled();
    expect(siteDiaryFindManyMock).not.toHaveBeenCalled();
    expect(deviationCountMock).not.toHaveBeenCalled();
  });

  it("includes the matching acceptance inspections in the filtered diary export", async () => {
    inspectionFindManyMock.mockResolvedValue([{ ...inspection, approvedAt: date }]);
    const rows = await getSitediaryRecordsBySiteIdForExcel(siteId, {
      ...options, workFilter: "Pieņemšanas kontrole", sbStommeInspectionStatus: "approved",
    });
    expect(rows).toMatchObject([{ id: "inspection:inspection-12", Works: "Pieņemšanas kontrole", sbStommeInspection: { number: 12, supplier: inspection.supplier, approvedAt: date } }]);
    expect(inspectionFindManyMock).toHaveBeenCalledWith(expect.objectContaining({
      where: expect.objectContaining({ siteId, organizationId, approvedAt: { not: null } }),
    }));
    expect(siteDiaryFindManyMock).not.toHaveBeenCalled();
    expect(deviationFindManyMock).not.toHaveBeenCalled();
  });

  it("counts the inspection date as a diary day when photos are present on that date", async () => {
    photosFindManyMock.mockResolvedValue([{ Date: date, Comment: "Pārbaudes attēls", Location: null }]);
    siteDiaryFindManyMock.mockResolvedValue([]);
    inspectionFindManyMock.mockResolvedValue([inspection]);
    const days = await getSiteDiaryMediaOnlyDays(siteId, options);
    expect(days).toEqual(expect.arrayContaining([
      expect.objectContaining({ key: "2026-12-17", hasDiaryRecords: true }),
    ]));
    expect(inspectionFindManyMock).toHaveBeenCalledWith(expect.objectContaining({
      where: expect.objectContaining({ siteId, organizationId }),
      select: { inspectionDate: true },
    }));
  });

  it("includes the matching nonconformity when exporting the filtered diary", async () => {
    siteDiaryFindManyMock.mockResolvedValue([]);
    deviationFindManyMock.mockResolvedValue([{ id: "dev-1", number: 7, createdAt: date, description: "Bojāta mala", proposedFix: "Salabot", reportedBy: "Anna", projectAddress: null, estimatedCost: null, currency: "SEK", resolvedAt: null, photos: [] }]);

    const rows = await getSitediaryRecordsBySiteIdForExcel(siteId, { ...options, workFilter: "Neatbilstības", sbStommeDeviationStatus: "open" });

    expect(rows).toMatchObject([{ id: "deviation:dev-1", Works: "Neatbilstības", Comments: "Bojāta mala", Amounts: "", sbStommeDeviation: { number: 7, proposedFix: "Salabot" } }]);
    expect(siteDiaryFindManyMock).not.toHaveBeenCalled();
    expect(deviationFindManyMock).toHaveBeenCalledWith(expect.objectContaining({ where: expect.objectContaining({ siteId, organizationId, resolvedAt: null }) }));
  });

  it("shows pending reports to an owner with read-only project access", async () => {
    projectMemberFindFirstMock.mockReset()
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce({ siteId: "other-myorg-project" });
    siteFindFirstMock.mockResolvedValueOnce(null);
    flowAssignmentFindUniqueMock.mockResolvedValueOnce(assignment);
    siteDiaryFindManyMock.mockResolvedValueOnce([report]);

    await expect(getSiteDiaryRecordsPage(siteId, options)).resolves.toMatchObject({
      rows: [{ id: report.id, sbStommeReview: { status: "pending", revision: null } }],
    });
  });

  it("reads diary planning values from the matched Forma 2 position", async () => {
    siteFindFirstMock.mockReset().mockResolvedValueOnce({
      id: siteId,
      organizationId,
      siteDiaryRecordsMap: {
        otherSettings: {
          sbStommeWorkPlans: {
            "2 betonēšana": { laborNormHoursPerUnit: 4, hourlyCost: 30 },
            "betonēšana": { laborNormHoursPerUnit: 3, hourlyCost: 15 },
          },
          defaultConstructionForma2WorkSync: {
            documentId: "forma2",
            entries: [{ positionId: "p1", work: "1 Betonēšana" }, { positionId: "p2", work: "2 Betonēšana" }],
          },
        },
      },
    });
    analyticsFindUniqueMock.mockResolvedValueOnce({
      currentWeekProgress: {
        defaultConstructionForma2: {
          document: {
            id: "forma2",
            positions: [
              { id: "p1", code: "1", name: "Betonēšana", kind: "work", laborNormHoursPerUnit: 0.5, hourlyRate: 16 },
              { id: "p2", code: "2", name: "Betonēšana", kind: "work", laborNormHoursPerUnit: 0.75, hourlyRate: 21.5 },
              { id: "p3", code: "PD-1", name: "Papildu darbi", kind: "work", laborNormHoursPerUnit: null, hourlyRate: 0 },
              { id: "p4", code: "PD-2", name: "Apdare", kind: "work", laborNormHoursPerUnit: null, hourlyRate: null },
            ],
          },
        },
      },
    });
    siteDiaryFindManyMock.mockResolvedValueOnce([
      report,
      { ...report, id: "planned-report", evalMetadata: { sbStommeWorkForm: { documentId: "forma2", positionId: "p2" } } },
      { ...report, id: "historical-report", Works: "2 Betonēšana", evalMetadata: null },
      { ...report, id: "manual-report", evalMetadata: null },
      { ...report, id: "stale-report", evalMetadata: { sbStommeWorkForm: { documentId: "old-estimate", positionId: "p1" } } },
      { ...report, id: "rate-only", evalMetadata: { sbStommeWorkForm: { documentId: "forma2", positionId: "p3" } } },
      { ...report, id: "unpriced", evalMetadata: { sbStommeWorkForm: { documentId: "forma2", positionId: "p4" } } },
    ]);

    const page = await getSiteDiaryRecordsPage(siteId, options);

    expect(page.rows.map((row) => row.sbStommePlan)).toEqual([
      { laborNormHoursPerUnit: 0.5, hourlyCost: 16 },
      { laborNormHoursPerUnit: 0.75, hourlyCost: 21.5 },
      { laborNormHoursPerUnit: 0.75, hourlyCost: 21.5 },
      undefined,
      undefined,
      { laborNormHoursPerUnit: null, hourlyCost: 0 },
      undefined,
    ]);
    expect(analyticsFindUniqueMock).toHaveBeenCalledTimes(1);
    expect(siteDiaryFindManyMock).toHaveBeenCalledTimes(1);
  });

  it("calculates diary pay using the assigned work's mode and all reports of shared output", async () => {
    const hourly = { id: "p1", code: "1", name: "Betonēšana", kind: "work", unit: "m3", hourlyRate: 16 };
    const output = { ...hourly, id: "p2", code: "2", hourlyRate: 20, laborNormHoursPerUnit: 0.5 };
    const config = {
      Works: { DropDownOptions: { hourly: "1 Betonēšana", output: "2 Betonēšana" } },
      otherSettings: {
        defaultConstructionForma2WorkSync: {
          documentId: "forma2",
          entries: [{ positionId: "p1", work: "1 Betonēšana" }, { positionId: "p2", work: "2 Betonēšana" }],
        },
        defaultConstructionProductivity: {
          version: 4,
          works: [
            { work: "1 Betonēšana", costCalculationMode: "hourly" },
            { work: "2 Betonēšana", costCalculationMode: "output" },
          ],
        },
      },
    };
    siteFindFirstMock.mockReset().mockResolvedValueOnce({ id: siteId, organizationId, siteDiaryRecordsMap: config });
    analyticsFindUniqueMock.mockResolvedValueOnce({
      currentWeekProgress: {
        defaultConstructionForma2: { document: { id: "forma2", positions: [hourly, output] } },
      },
    });
    const first = { ...report, WorkersInvolved: 2, Amounts: null };
    const second = {
      ...report,
      id: "shared-output",
      Amounts: 12,
      TimeInvolved: 2,
      evalMetadata: { sbStommeWorkForm: { documentId: "forma2", positionId: "p2" } },
    };
    const peer = { ...second, id: "another-worker", workerId: "worker-2", TimeInvolved: 1 };
    const wrongUnit = { ...second, id: "wrong-unit", Units: "m2" };
    const missingHours = { ...first, id: "missing-hours", TimeInvolved: null };
    siteDiaryFindManyMock
      .mockResolvedValueOnce([first, second, wrongUnit, missingHours])
      .mockResolvedValueOnce([peer]);

    const { rows } = await getSiteDiaryRecordsPage(siteId, { ...options, sbStommeWorkerFilter: "worker:worker-1" });

    expect(rows.map((row) => row.sbStommeActualCost)).toEqual([96, 80, null, null]);
    expect(siteDiaryFindManyMock).toHaveBeenCalledTimes(2);
    expect(siteDiaryFindManyMock).toHaveBeenLastCalledWith(expect.objectContaining({
      where: expect.objectContaining({
        siteId,
        archivedAt: null,
        workerId: { not: null },
        Amounts: { in: [12] },
      }),
    }));
  });

  it("rejects review reads before querying rows if the assignment is disabled", async () => {
    flowAssignmentFindUniqueMock.mockReset().mockResolvedValueOnce({ ...assignment, enabled: false });

    await expect(getSiteDiaryRecordsPage(siteId, options)).rejects.toThrow("Nav piekļuves projektam.");
    expect(siteDiaryFindManyMock).not.toHaveBeenCalled();
    expect(deviationFindManyMock).not.toHaveBeenCalled();
  });

  it("rejects a user without approved project or owner access before querying rows", async () => {
    projectMemberFindFirstMock.mockReset()
      .mockResolvedValueOnce({ role: "foreman", approvedAt: null, approvedByUserId: null })
      .mockResolvedValueOnce(null);
    flowAssignmentFindUniqueMock.mockResolvedValueOnce(assignment);

    await expect(getSiteDiaryRecordsPage(siteId, options)).rejects.toThrow("Nav piekļuves projektam.");
    expect(siteDiaryFindManyMock).not.toHaveBeenCalled();
  });

  it("does not load review fields or scope for an ordinary diary request", async () => {
    siteDiaryFindManyMock.mockResolvedValueOnce([report]);

    const page = await getSiteDiaryRecordsPage(siteId, { flowId: "default" });

    expect(page.rows[0]).not.toHaveProperty("sbStommeReview");
    expect(siteFindFirstMock).not.toHaveBeenCalled();
    expect(siteDiaryFindManyMock.mock.calls[0][0].select).not.toHaveProperty("sbStommeApprovedAt");
    expect(deviationFindManyMock).not.toHaveBeenCalled();
  });
});

it("loads Līmeni weather from the project name without browser coordinates", async () => {
  jest.mocked(requireUser).mockResolvedValueOnce({ id: "user-1" } as never);
  jest.mocked(orgCheck).mockResolvedValueOnce({ organizationId: "58467603-196e-4661-83ff-fe26e4b0ff0b" } as never);
  siteFindUniqueMock.mockResolvedValueOnce({ name: "Šmerļa iela 3", geofencePolygon: null, geofenceMapLink: null });
  const originalFetch = globalThis.fetch;
  const fetchWeather = jest.fn()
    .mockResolvedValueOnce({ ok: true, json: async () => ({ success: true, result: { records: [
      { STD: "Šmerļa iela 3, Rīga, LV-1006", DD_N: 56.979963, DD_E: 24.20962 },
    ], total: 1 } }) })
    .mockResolvedValueOnce({ ok: true, json: async () => ({ hourly: { time: ["2026-11-17T00:00"], temperature_2m: [4] } }) });
  globalThis.fetch = fetchWeather;
  try {
    await expect(getSiteDayWeather({ siteId: "site-1", dayISO: "2026-11-17" })).resolves.toMatchObject({
      address: "Šmerļa iela 3",
      addressFromRegistry: true,
      hours: [{ hour: 0, temperatureC: 4 }],
    });
    const addressQuery = new URL(fetchWeather.mock.calls[0][0]);
    expect(addressQuery.searchParams.get("q")).toBe("Šmerļa iela 3");
    expect(new URL(fetchWeather.mock.calls[1][0]).searchParams.get("start_date")).toBe("2026-11-17");
  } finally {
    globalThis.fetch = originalFetch;
  }
});

it("uses the area saved by the new project settings map for ordinary project weather", async () => {
  jest.mocked(requireUser).mockResolvedValueOnce({ id: "manager-1" } as never);
  jest.mocked(orgCheck).mockResolvedValueOnce({ organizationId: "myorg" } as never);
  siteFindUniqueMock.mockResolvedValueOnce({
    name: "Synthetic MyOrg project",
    geofencePolygon: [
      { lat: 59.3321, lng: 18.0611 },
      { lat: 59.3321, lng: 18.0627 },
      { lat: 59.3327, lng: 18.0627 },
      { lat: 59.3327, lng: 18.0611 },
    ],
    geofenceMapLink: "https://www.openstreetmap.org/?mlat=59.3324&mlon=18.0619#map=18/59.3324/18.0619",
  });
  const originalFetch = globalThis.fetch;
  const fetchWeather = jest.fn().mockResolvedValue({
    ok: true,
    json: async () => ({
      hourly: { time: ["2026-11-17T00:00"], temperature_2m: [4] },
    }),
  });
  globalThis.fetch = fetchWeather;
  try {
    await expect(getSiteDayWeather({ siteId: "test-project", dayISO: "2026-11-17" })).resolves.toMatchObject({
      hours: [{ hour: 0, temperatureC: 4 }],
    });
    expect(fetchWeather).toHaveBeenCalledTimes(1);
    const request = new URL(fetchWeather.mock.calls[0][0]);
    expect(Number(request.searchParams.get("latitude"))).toBeCloseTo(59.3324, 4);
    expect(Number(request.searchParams.get("longitude"))).toBeCloseTo(18.0619, 4);
    expect(request.searchParams.get("start_date")).toBe("2026-11-17");
  } finally {
    globalThis.fetch = originalFetch;
  }
});

describe("BIS estimate quantity units", () => {
	const options = {
		estimatePositionId: "10",
		responsiblePersonId: 1,
		responsiblePersonType: "person",
	};
	beforeEach(() => {
		jest.clearAllMocks();
		siteDiaryFindUniqueMock.mockResolvedValue({
			id: "record-1",
			siteId: "site-1",
			Amounts: 100,
			Units: "cm",
			Comments: "Darbs",
		});
		jest.mocked(requireBisAccessTokenForSite).mockResolvedValue({
			accessToken: "test-token",
			bisCaseId: "1",
			site: {},
		} as never);
		jest.mocked(getBisBaseUrl).mockReturnValue("https://bis.test");
		jest.mocked(validateBisDiaryReferences).mockResolvedValue({
			attributes: {},
			relationships: {},
			measurementId: "12",
			measurementUnit: "m",
		});
		siteFindUniqueMock.mockResolvedValue({});
		jest.mocked(bisFetch).mockResolvedValue({
			ok: true,
			text: async () => JSON.stringify({ data: { id: "123" } }),
		} as never);
		updateMock.mockResolvedValue({});
	});
	test("converts source quantity together with its unit before sending", async () => {
		await sendSiteDiaryRecordToBis("record-1", options);
		const payload = JSON.parse(
			jest.mocked(bisFetch).mock.calls[0][2]!.body as string,
		);
		expect(payload.data.relationships.detail.data.attributes).toMatchObject({
			quantity: 1,
			measurement: 12,
		});
	});
	test("requires a ProDev send badge before making a BIS request", async () => {
		const record = {
			id: "record-1",
			siteId: "site-1",
			Amounts: 100,
			Units: "cm",
			Works: "3.1 Cokols - Esošās apmales demontāža",
			Comments: "Avota piezīmes",
			Site: { organization: { name: "ProDev" } },
		};
		siteDiaryFindUniqueMock.mockResolvedValue(record);
		await expect(sendSiteDiaryRecordToBis("record-1", options)).rejects.toThrow("Sūtīt uz BIS");
		expect(bisFetch).not.toHaveBeenCalled();
		siteDiaryFindUniqueMock.mockResolvedValue({
			...record,
			evalMetadata: { prodevBisReview: { status: "send_to_bis", version: 1, history: [] } },
		});
		await sendSiteDiaryRecordToBis("record-1", {
			...options,
			worksDescription: "Avota piezīmes",
		});
		expect(bisFetch).toHaveBeenCalledTimes(1);
		expect(
			JSON.parse(jest.mocked(bisFetch).mock.calls[0][2]!.body as string).data
				.attributes.description,
		).toBe("Esošās apmales demontāža");
	});
	test.each([
		["prodevBisWorkLink", "8061037", "10"],
		["bisMaterialReceipt", "8116003", "16"],
	])(
		"blocks duplicate exports for ProDev %s links",
		async (linkKey, recordId, number) => {
			siteDiaryFindUniqueMock.mockResolvedValue({
				id: "record-1",
				siteId: "site-1",
				Site: { organization: { name: "ProDev" } },
				evalMetadata: {
					prodevBisReview: { status: "send_to_bis", version: 1, history: [] },
					[linkKey]: { caseId: "853517", recordId, number, status: "draft" },
				},
			});
			await expect(
				sendSiteDiaryRecordToBis("record-1", options),
			).rejects.toThrow("jau ir piesaistīts BIS ierakstam");
			expect(bisFetch).not.toHaveBeenCalled();
		},
	);
	test("accepts a quantity already entered in the estimate unit without converting it twice", async () => {
		await sendSiteDiaryRecordToBis("record-1", {
			...options,
			amount: 1,
			quantityUnit: "m",
		});
		const payload = JSON.parse(
			jest.mocked(bisFetch).mock.calls[0][2]!.body as string,
		);
		expect(payload.data.relationships.detail.data.attributes.quantity).toBe(1);
	});
	test.each([null, 0])(
		"keeps invalid quantity %s from being replaced with a fallback value",
		async (amount) => {
			await expect(
				sendSiteDiaryRecordToBis("record-1", { ...options, amount }),
			).rejects.toThrow("norādiet daudzumu");
			expect(bisFetch).not.toHaveBeenCalled();
		},
	);
	test("rejects incompatible quantities before making a BIS request", async () => {
		jest.mocked(validateBisDiaryReferences).mockResolvedValue({
			attributes: {},
			relationships: {},
			measurementId: "12",
			measurementUnit: "m3",
		});
		siteDiaryFindUniqueMock.mockResolvedValue({
			siteId: "site-1",
			Amounts: 100,
			Units: "m2",
		});
		await expect(sendSiteDiaryRecordToBis("record-1", options)).rejects.toThrow(
			"norādiet daudzumu",
		);
		expect(bisFetch).not.toHaveBeenCalled();
	});
});
test("guards the source amount and comment when clearing incompatible units in a legacy edit", async () => {
	jest.clearAllMocks();
	jest.mocked(requireUser).mockResolvedValue({ id: "user-1" } as never);
	jest
		.mocked(orgCheck)
		.mockResolvedValue({ id: "site-1", organizationId: "org-1" } as never);
	siteDiaryFindUniqueMock.mockResolvedValue({
		siteId: "site-1",
		Works: "Concrete",
		Units: "m2",
		Amounts: 100,
		Comments: "Original",
		Site: {
			siteDiaryRecordsMap: {
				Works: { DropDownOptions: { Concrete: "Concrete" } },
				otherSettings: {
					defaultConstructionProductivity: {
						works: [{ work: "Concrete", unit: "m3" }],
					},
				},
			},
		},
	});
	updateMock.mockResolvedValue({});
	await expect(
		updateSiteDiaryRecord({ id: "record-1", Works: "Concrete" }),
	).resolves.toMatchObject({ ok: true });
	expect(updateMock).toHaveBeenCalledWith({
		where: {
			id: "record-1",
			Works: "Concrete",
			Units: "m2",
			Amounts: 100,
			Comments: "Original",
		},
		data: {
			siteId: "site-1",
			Works: "Concrete",
			Units: "m3",
			Amounts: null,
			Comments: expect.stringContaining("100 m2"),
		},
	});
});
test("records genuine legacy edits while preserving server-owned diary metadata", async () => {
	jest.clearAllMocks();
	jest.mocked(requireUser).mockResolvedValue({ id: "user-1" } as never);
	jest.mocked(orgCheck).mockResolvedValue({ id: "site-1" } as never);
	const evalMetadata = {
		diaryQuality: { status: "needs_review" },
		diaryHumanEdit: { fields: ["Works"], work: "Concrete" },
	};
	siteDiaryFindUniqueMock.mockResolvedValue({
		siteId: "site-1",
		Works: "Concrete",
		Comments: "Original",
		evalMetadata,
	});
	updateMock.mockResolvedValue({});
	await expect(
		updateSiteDiaryRecord({
			id: "record-1",
			Works: "Concrete",
			Comments: "Edited",
			evalMetadata: { diaryQuality: { status: "reviewed" } },
		}),
	).resolves.toMatchObject({ ok: true });
	expect(updateMock).toHaveBeenCalledWith(
		expect.objectContaining({
			where: expect.objectContaining({ evalMetadata: { equals: evalMetadata } }),
			data: expect.objectContaining({
				evalMetadata: {
					diaryQuality: { status: "needs_review" },
					diaryHumanEdit: {
						editedAt: expect.any(String),
						editedByUserId: "user-1",
						fields: expect.arrayContaining(["Works", "Comments"]),
						work: "Concrete",
					},
				},
			}),
		}),
	);
});

test("records exact before-and-after values for a manually edited SB Stomme diary row", async () => {
  jest.clearAllMocks();
  const date = new Date("2026-12-17T00:00:00.000Z");
  const organizationId = "sb-org";
  const siteId = "sb-project";
  const priorEdit = {
    at: "2026-12-17T08:00:00.000Z",
    actor: { kind: "user", id: "manager-1" },
    changes: [{ field: "comments", before: null, after: "Original" }],
  };
  const legacyEdit = {
    at: "2026-12-17T07:00:00.000Z",
    actor: { kind: "user", id: "previous-manager" },
    changes: [],
  };
  const prior = {
    id: "web-record",
    siteId,
    organizationId,
    archivedAt: null,
    userId: "manager-1",
    workerId: null,
    Date: date,
    Works: "Concrete",
    Location: "1. stāvs",
    Units: "m2",
    Amounts: 10,
    WorkersInvolved: 1,
    TimeInvolved: 2,
    Comments: "Original",
    Photos: [],
    sbStommeApprovedAt: null,
    sbStommeApprovedByUserId: null,
    evalMetadata: {
      sbStommeEditHistory: [priorEdit],
      diaryHumanEdit: { editedAt: legacyEdit.at, editedByUserId: legacyEdit.actor.id },
      unrelated: "preserve",
    },
    Site: { siteDiaryRecordsMap: {} },
  };
  jest.mocked(requireUser).mockResolvedValue({ id: "manager-1", given_name: "Anna", family_name: "Vadītāja" } as never);
  jest.mocked(orgCheck).mockResolvedValue({ id: siteId, organizationId } as never);
  flowAssignmentFindUniqueMock.mockResolvedValue({ organizationId, enabled: true, flowModuleKey: "sbstomme-construction" });
  siteFindFirstMock.mockResolvedValue({ id: siteId, organizationId });
  projectMemberFindFirstMock.mockResolvedValue({ role: "foreman", approvedAt: date, approvedByUserId: "owner" });
  siteDiaryFindUniqueMock.mockResolvedValue(prior);
  siteDiaryFindFirstMock.mockResolvedValue(prior);
  transactionMock.mockImplementationOnce(async (run) => run(prisma));
  updateMock.mockResolvedValue({ id: prior.id });
  await expect(updateSiteDiaryRecord({
    id: prior.id,
    siteId,
    TimeInvolved: 3,
    WorkersInvolved: 2,
    Comments: "Pārbaudīts",
  })).resolves.toMatchObject({ ok: true });
  expect(siteDiaryFindFirstMock).toHaveBeenCalledWith(
    expect.objectContaining({ where: { id: prior.id, siteId, archivedAt: null, OR: [{ organizationId }, { organizationId: null }] } }),
  );
  expect(updateMock).toHaveBeenCalledWith(expect.objectContaining({
    data: expect.objectContaining({
      evalMetadata: expect.objectContaining({
        unrelated: "preserve",
        sbStommeEditHistory: [
          legacyEdit,
          priorEdit,
          expect.objectContaining({
            at: expect.any(String),
            actor: { kind: "user", id: "manager-1", name: "Anna Vadītāja" },
            changes: [
              { field: "duration", before: 120, after: 180 },
              { field: "workers", before: 1, after: 2 },
              { field: "comments", before: "Original", after: "Pārbaudīts" },
            ],
          }),
        ],
      }),
    }),
  }));
  const saved = { ...prior, ...updateMock.mock.calls[0][0].data };
  siteDiaryFindUniqueMock.mockResolvedValue(saved);
  siteDiaryFindFirstMock.mockResolvedValue(saved);
  transactionMock.mockImplementationOnce(async (run) => run(prisma));
  await expect(updateSiteDiaryRecord({
    id: prior.id,
    siteId,
    TimeInvolved: 3,
    WorkersInvolved: 2,
    Comments: "Pārbaudīts",
  })).resolves.toMatchObject({ ok: true });
  expect(updateMock.mock.calls[1][0].data).not.toHaveProperty("evalMetadata");
  flowAssignmentFindUniqueMock.mockReset();
  projectMemberFindFirstMock.mockReset();
});
function buildCreatedRow(row: any, index = createdRowIndex++) {
  return {
    ...row,
    id: `record-${index + 1}`,
    siteId: row.siteId ?? null,
    userId: row.userId ?? null,
    workerId: row.workerId ?? null,
    Location: row.Location ?? null,
    Works: row.Works ?? null,
    Comments: row.Comments ?? null,
    originalUserComment: row.originalUserComment ?? null,
    originalAudioUrl: row.originalAudioUrl ?? null,
    Amounts: row.Amounts ?? null,
    WorkersInvolved: row.WorkersInvolved ?? null,
    TimeInvolved: row.TimeInvolved ?? null,
    evalMetadata: row.evalMetadata ?? null,
    createdAt: new Date(`2026-06-23T00:00:0${index}.000Z`),
  };
}

function expectSuccessfulSave(result: unknown, count: number) {
  expect(result).toEqual(
    expect.objectContaining({
      ok: true,
      count,
      recordIds: expect.any(Array),
      records: expect.any(Array),
    }),
  );
  expect((result as any).recordIds).toHaveLength(count);
  expect((result as any).records).toHaveLength(count);
}

describe("saveSiteDiaryRecord originalAudioUrl", () => {
  it("keeps trusted provenance without scheduling a delayed review", async () => {
    const prepare = jest.spyOn(diaryReviewQueue, "prepareDiaryReviewScope").mockResolvedValue({ siteId: "site-1", userId: "user-1", organizationId: "org-1", senderPhone: "37120000001", sourceMessageId: "wamid.pilot" });
    const enqueue = jest.spyOn(diaryReviewQueue, "enqueueDiaryReview").mockRejectedValue(new Error("must not enqueue"));
    try {
      const result = await saveSiteDiaryRecord({ rows: [{ Works: "Betonēšana", Amounts: 12, Units: "m3" }], siteId: "site-1", userId: "user-1", originalUserComment: "Betonēšana 12 m3" });
      expect(result.ok).toBe(true);
      expect(createMock).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ evalMetadata: expect.objectContaining({ diaryReviewSource: expect.objectContaining({ senderPhone: "37120000001" }) }) }) }));
      expect(enqueue).not.toHaveBeenCalled();
    } finally { prepare.mockRestore(); enqueue.mockRestore(); }
  });

  it("completes a direct SDK run inside the same transaction as business records", async () => {
    const prepare = jest.spyOn(diaryReviewQueue, "prepareDiaryReviewScope").mockResolvedValue({ siteId: "site-1", userId: "user-1", organizationId: "org-1", senderPhone: "37120000001", sourceMessageId: "wamid.pilot" });
    try {
      const result = await saveSiteDiaryRecord({ rows: [{ Works: "Betonēšana", Amounts: 12, Units: "m3" }], siteId: "site-1", userId: "user-1", originalUserComment: "Betonēšana 12 m3", sourceMessageId: "wamid.pilot", diaryIntakeRun: { id: "run", leaseToken: "lease", reply: "Saglabāts", positionIds: ["concrete"], positions: [{ id: "concrete", code: "1", name: "Betonēšana" }] } });
      expect(result.ok).toBe(true);
      expect(intakeRunUpdateManyMock).toHaveBeenCalledWith({ where: { id: "run", leaseToken: "lease", status: "running", siteId: "site-1", userId: "user-1", organizationId: "org-1" }, data: expect.objectContaining({ status: "completed", recordIds: result.recordIds, snapshot: expect.objectContaining({ generatedRecords: [expect.objectContaining({ positionId: "concrete", Amounts: 12 })] }) }) });
    } finally { prepare.mockRestore(); }
  });

  it("aborts the business transaction when its direct SDK run cannot be completed", async () => {
    const prepare = jest.spyOn(diaryReviewQueue, "prepareDiaryReviewScope").mockResolvedValue({ siteId: "site-1", userId: "user-1", organizationId: "org-1", senderPhone: "37120000001", sourceMessageId: "wamid.pilot" });
    intakeRunUpdateManyMock.mockResolvedValue({ count: 0 });
    try {
      const result = await saveSiteDiaryRecord({ rows: [{ Works: "Betonēšana" }], siteId: "site-1", userId: "user-1", originalUserComment: "Betonēšana", diaryIntakeRun: { id: "run", leaseToken: "lease", reply: "Saglabāts", positionIds: [null], positions: [] } });
      expect(result).toMatchObject({ ok: false, message: "INTAKE_RUN_CHANGED" });
    } finally { prepare.mockRestore(); }
  });

	it("uses actual Act matches and BIS status in project Excel exports", async () => {
		queryRawMock.mockResolvedValueOnce([{ id: "site-1", bisCaseId: "668714", coverage: { version: 1, caseId: "668714", fetchedAt: "2026-10-29T10:00:00Z", acts: [{ id: "900", collection: "other_acceptance_acts", number: "KT-668714-2026-00021", status: "approved", works: [{ id: "100", quantity: 1 }] }] } }]);
		queryRawMock.mockResolvedValueOnce([{ id: "matched-record", siteId: "site-1", BISId: "100", metadata: null }]);
		siteDiaryFindManyMock.mockResolvedValue([{ id: "matched-record", fimaNumber: 3383 }]);
		await getSitediaryRecordsBySiteIdForExcel("site-1", { flowId: "default", keyword: "KT-668714-2026-00021", bisStatus: "approved" });
		const { where } = siteDiaryFindManyMock.mock.calls[0][0];
		expect(where).toMatchObject({ siteId: "site-1", archivedAt: null });
		expect(where.AND).toContainEqual({ bisStatus: { equals: "approved", mode: "insensitive" } });
		expect(where.AND).toContainEqual(expect.objectContaining({ OR: expect.arrayContaining([{ id: { in: ["matched-record"] } }]) }));
	});
	it("finds FIMA numbers in project page and Excel queries and retains the number in export rows", async () => {
		siteDiaryCountMock.mockResolvedValue(1);
		siteDiaryFindManyMock.mockResolvedValue([
			{ id: "fima-record", fimaNumber: 3383, Works: "Work", evalMetadata: null },
		]);
		await getSiteDiaryRecordsPage("site-1", {
			flowId: "default",
			keyword: "FIMA-003383",
		});
		const pageWhere = siteDiaryFindManyMock.mock.calls[0][0].where;
		expect(pageWhere).toMatchObject({ siteId: "site-1", archivedAt: null });
		expect(pageWhere.AND).toContainEqual(
			expect.objectContaining({ OR: expect.arrayContaining([{ fimaNumber: 3383 }]) }),
		);
		const exported = await getSitediaryRecordsBySiteIdForExcel("site-1", {
			flowId: "default",
			keyword: "FIMA-003383",
		});
		expect(siteDiaryFindManyMock).toHaveBeenLastCalledWith(
			expect.objectContaining({
				where: pageWhere,
				select: expect.objectContaining({ fimaNumber: true }),
			}),
		);
		expect(exported[0]).toMatchObject({ fimaNumber: 3383 });
	});

	it("looks up WorksRecorded IDs within the current project in both the diary and Excel export", async () => {
		siteDiaryCountMock.mockResolvedValue(1);
		queryRawMock.mockResolvedValueOnce([]);
		siteDiaryFindManyMock.mockResolvedValue([
			{ id: "construction-record", diaryNumber: 123, Works: "Work" },
		]);
		const options = { flowId: "default" as const, keyword: "wr-000123" };
		const page = await getSiteDiaryRecordsPage("site-1", options);
		const exported = await getSitediaryRecordsBySiteIdForExcel("site-1", options);
		for (const [query] of siteDiaryFindManyMock.mock.calls) {
			expect(query.where).toMatchObject({ siteId: "site-1", archivedAt: null });
			expect(query.where.AND).toContainEqual(
				expect.objectContaining({
					OR: expect.arrayContaining([{ diaryNumber: 123 }]),
				}),
			);
			expect(query.select.diaryNumber).toBe(true);
		}
		expect(page.rows[0]).toMatchObject({ diaryNumber: 123 });
		expect(exported[0]).toMatchObject({ diaryNumber: 123 });
	});

	it.each(["FIMA-003383", "WR-003383"])("keeps construction ID fields out of ZTC searches for %s", async (keyword) => {
		ztcRecordsCountMock.mockResolvedValue(0);
		ztcRecordsFindManyMock.mockResolvedValue([]);
		await getSiteDiaryRecordsPage("site-1", {
			flowId: "ztc",
			keyword,
		});
		const query = JSON.stringify(ztcRecordsFindManyMock.mock.calls[0][0]);
		expect(query).not.toContain('"fimaNumber"');
		expect(query).not.toContain('"diaryNumber"');
	});
	it.each([undefined, "CNC"])("loads ZTC diary pages without construction/FIMA fields (work filter: %s)", async (workFilter) => {
		ztcRecordsCountMock.mockResolvedValue(1);
		ztcRecordsFindManyMock.mockImplementation(async ({ select }) => {
			expect(select).not.toHaveProperty("evalMetadata");
			expect(select).toMatchObject({ pausedAt: true, pauseIntervals: true });
			return [{ id: "ztc-record", Date: new Date("2026-10-16"), Works: "CNC", Works_Custom_1: "Papilddarbi", Location: "H13", Units: "st", Amounts: 2, TimeInvolved: 2, pausedAt: new Date("2026-10-16T09:00:00Z"), pauseIntervals: [{ start: "2026-10-16T08:00:00Z", end: "2026-10-16T08:15:00Z" }], originalUserComment: "Worker Name : CNC", evalMetadata: { fimaCollaboration: { version: 99 } } }];
		});
		const result = await getSiteDiaryRecordsPage("site-1", { flowId: "ztc", workFilter });
		expect(result.rows).toHaveLength(1);
		expect(result.rows[0]).toMatchObject({ id: "ztc-record", Works: "CNC", Amounts: "2", TimeInvolved: "2", createdBy: "Worker Name", pauseIntervals: expect.any(Array) });
		expect(result.rows[0]).not.toHaveProperty("fimaCollaboration");
		expect(result.rows[0]).not.toHaveProperty("fimaBisRecords");
		expect(result.rows[0]).not.toHaveProperty("hasFimaBisReferences");
		expect(siteDiaryFindManyMock).not.toHaveBeenCalled();
	});

	it("preserves FIMA metadata exclusively in construction diary reads", async () => {
		siteDiaryCountMock.mockResolvedValue(1);
		siteDiaryFindManyMock.mockResolvedValue([{ id: "fima-record", Works: "Work", evalMetadata: { kuceImport: { bisLinks: [{ id: "123", number: "456" }] }, fimaCollaboration: { version: 3, status: "needs_changes", materials: [], history: [] } } }]);
		const result = await getSiteDiaryRecordsPage("site-1", { flowId: "default" });
		expect(siteDiaryFindManyMock).toHaveBeenCalledWith(expect.objectContaining({ select: expect.objectContaining({ evalMetadata: true }) }));
		expect(result.rows[0]).toMatchObject({ fimaBisRecords: [{ id: "123", number: "456" }], hasFimaBisReferences: true, fimaCollaboration: { version: 3, status: "needs_changes" } });
		expect(ztcRecordsFindManyMock).not.toHaveBeenCalled();
	});
	it("applies multiple work and location filters to the full diary before paginating and exporting", async () => {
		siteDiaryFindManyMock.mockResolvedValue([]);
		siteDiaryCountMock.mockResolvedValue(26);
		const options = {
			flowId: "default" as const,
			workFilters: ["Concrete", "Masonry"],
			floorFilters: ["Basement", "Floor 2"],
			page: 2,
			pageSize: 10,
		};
		const where = {
			siteId: "site-1",
			archivedAt: null,
			AND: [{ Works: { in: options.workFilters } }, { Location: { in: options.floorFilters } }],
		};
		const page = await getSiteDiaryRecordsPage("site-1", options);
		expect(page).toMatchObject({ page: 2, totalCount: 26, totalPages: 3 });
		expect(siteDiaryFindManyMock).toHaveBeenNthCalledWith(1, expect.objectContaining({ where, skip: 10, take: 10 }));
		expect(siteDiaryCountMock).toHaveBeenCalledWith({ where });
		await getSitediaryRecordsBySiteIdForExcel("site-1", options);
		expect(siteDiaryFindManyMock).toHaveBeenNthCalledWith(2, expect.objectContaining({ where }));
		expect(siteDiaryFindManyMock.mock.calls[1][0]).not.toHaveProperty("take");
	});
	it("reads work and location choices across the authorized project's active diary records", async () => {
		const originalClone = global.structuredClone;
		global.structuredClone = (value) => JSON.parse(JSON.stringify(value));
		try {
			siteFindFirstMock.mockResolvedValueOnce({ id: "site-1", organizationId: "org-1", name: "Construction" });
			siteDiaryGroupByMock.mockResolvedValueOnce([{ Works: " Concrete " }, { Works: " " }]);
			siteDiaryGroupByMock.mockResolvedValueOnce([{ Location: "Basement" }]);
			await expect(getConstructionDiaryFilterOptions("site-1")).resolves.toEqual({
				works: ["Concrete"],
				locations: ["Basement"],
			});
			const where = { siteId: "site-1", organizationId: "org-1", archivedAt: null };
			expect(siteDiaryGroupByMock).toHaveBeenNthCalledWith(1, { by: ["Works"], where: { ...where, Works: { not: null } } });
			expect(siteDiaryGroupByMock).toHaveBeenNthCalledWith(2, { by: ["Location"], where: { ...where, Location: { not: null } } });
			siteFindFirstMock.mockResolvedValueOnce(null);
			await expect(getConstructionDiaryFilterOptions("site-other-org")).rejects.toThrow("Project access denied");
			expect(siteDiaryGroupByMock).toHaveBeenCalledTimes(2);
		} finally {
			global.structuredClone = originalClone;
		}
	});
	it("does not insert another note when the source message batch already exists", async () => {
		batchCreateMock.mockRejectedValueOnce(Object.assign(new Error("Unique constraint failed: sourceMessageId"), { code: "P2002" }));
		const result = await saveSiteDiaryRecord({
			rows: [{ Date: "2026-09-16T00:00:00.000Z", Works: "Piezīmes", Comments: "strādājam no 7.00 - 18.00", Amounts: null, Units: null, WorkersInvolved: null, TimeInvolved: null }],
			userId: "user-1", siteId: "site-1", sourceMessageId: "wamid.already-saved",
		});
		expect(result.ok).toBe(false);
		expect(batchCreateMock).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ sourceMessageId: "wamid.already-saved" }) }));
		expect(createMock).not.toHaveBeenCalled();
	});
  it("enables inline photos only for Limeni in the returned diary config", async () => {
    const originalClone = global.structuredClone;
    global.structuredClone = (value) => JSON.parse(JSON.stringify(value));
    try {
      siteFindUniqueMock.mockResolvedValue({ organizationId: "58467603-196e-4661-83ff-fe26e4b0ff0b", siteDiaryRecordsMap: null });
      expect((await getConfig("site-1"))?.otherSettings.inlineDiaryPhotos).toBe(true);
      expect((await getConfig("site-1"))?.otherSettings.visualConstruction).toBe(true);
      siteFindUniqueMock.mockResolvedValue({ organizationId: "another-org", siteDiaryRecordsMap: { otherSettings: { inlineDiaryPhotos: true } } });
      expect((await getConfig("site-1"))?.otherSettings.inlineDiaryPhotos).toBe(false);
      expect((await getConfig("site-1"))?.otherSettings.visualConstruction).toBe(false);
    } finally {
      global.structuredClone = originalClone;
    }
  });

  it("loads the full authorized Limeni snapshot without a row limit", async () => {
    (orgCheck as jest.Mock).mockResolvedValue({ id: "site-1", organizationId: "58467603-196e-4661-83ff-fe26e4b0ff0b" });
    siteDiaryFindManyMock.mockResolvedValue([]);
    photosFindManyMock.mockResolvedValue([]);
    expect(await getLimeniDiarySnapshot("site-1")).toEqual({ rows: [], mediaPhotos: [] });
    expect(siteDiaryFindManyMock).toHaveBeenCalledWith(expect.objectContaining({ where: { siteId: "site-1", organizationId: "58467603-196e-4661-83ff-fe26e4b0ff0b", archivedAt: null } }));
    expect(siteDiaryFindManyMock.mock.calls[0][0]).not.toHaveProperty("take");
    expect(orgCheck).toHaveBeenCalledWith("user-1", "site-1");
  });

  it("rejects unauthorized and non-Limeni client snapshots before reading records", async () => {
    for (const site of [false, { organizationId: "other-org" }]) {
      (orgCheck as jest.Mock).mockResolvedValue(site);
      await expect(getLimeniDiarySnapshot("site-1")).rejects.toThrow("Access denied");
    }
    expect(siteDiaryFindManyMock).not.toHaveBeenCalled();
    expect(photosFindManyMock).not.toHaveBeenCalled();
  });

  beforeEach(() => {
    jest.clearAllMocks();
    createdRowIndex = 0;
    (requireUser as jest.Mock).mockResolvedValue({ id: "user-1" });
    (orgCheck as jest.Mock).mockImplementation((_userId: string, siteId: string) => {
      if (siteId === "site-1") return Promise.resolve({ id: "site-1", name: "Source", organizationId: "org-1" });
      if (siteId === "site-2") return Promise.resolve({ id: "site-2", name: "Target", organizationId: "org-1" });
      if (siteId === "site-other-org") {
        return Promise.resolve({ id: "site-other-org", name: "Other", organizationId: "org-2" });
      }
      return Promise.resolve(false);
    });
    siteFindManyMock.mockResolvedValue([]);
    siteFindUniqueMock.mockResolvedValue({ organizationId: "org-1" });
    productionFlowConfigOverrideFindManyMock.mockResolvedValue([]);
    flowAssignmentFindUniqueMock.mockResolvedValue(null);
    createManyMock.mockResolvedValue({ count: 1 });
    createManyAndReturnMock.mockResolvedValue([]);
    createMock.mockImplementation(({ data }) => Promise.resolve(buildCreatedRow(data)));
    batchCreateMock.mockResolvedValue({ id: "batch-1" });
    batchFindFirstMock.mockResolvedValue({
      id: "batch-1",
      siteId: "site-1",
      userId: "user-1",
      sourceMessageId: "wamid.original",
      originalText: "Original report",
      status: "active",
    });
    batchFindUniqueMock.mockResolvedValue(null);
    batchUpdateManyMock.mockResolvedValue({ count: 1 });
    correctionAuditFindUniqueMock.mockResolvedValue(null);
    correctionAuditCreateMock.mockResolvedValue({ id: "audit-1" });
    correctionSessionFindUniqueMock.mockResolvedValue(null);
    correctionSessionDeleteManyMock.mockResolvedValue({ count: 0 });
    updateMock.mockImplementation(({ data, where }) =>
      Promise.resolve({
        ...buildCreatedRow(data),
        id: where.id,
      }),
    );
    intakeRunUpdateManyMock.mockResolvedValue({ count: 1 });
    transactionMock.mockImplementation((callback) =>
      callback({
        constructionDiaryReviewRun: { updateMany: intakeRunUpdateManyMock },
        sitediaryrecords: {
          create: createMock,
          findMany: siteDiaryFindManyMock,
          update: updateMock,
          updateMany: updateManyMock,
        },
        siteDiarySaveBatch: {
          create: batchCreateMock,
          findFirst: batchFindFirstMock,
          updateMany: batchUpdateManyMock,
        },
        siteDiaryCorrectionAudit: {
          create: correctionAuditCreateMock,
        },
        siteDiaryCorrectionSession: {
          deleteMany: correctionSessionDeleteManyMock,
        },
      }),
    );
    updateManyMock.mockResolvedValue({ count: 1 });
    photosFindManyMock.mockResolvedValue([]);
    bisMaterialFindManyMock.mockResolvedValue([]);
    siteDiaryFindManyMock.mockResolvedValue([]);
  });

  it("stores originalAudioUrl from WhatsApp source context in sitediaryrecords create data", async () => {
    const result = await runWithWhatsappSourceContext(
      { originalAudioUrl: "https://ut.test.ufs.sh/f/voice.ogg" },
      () =>
        saveSiteDiaryRecord({
          rows: [
            {
              Date: "2026-06-08T12:00:00.000Z",
              Location: "Site A",
              Works: "Concrete pour",
              Comments: "Done",
              Amounts: "2",
              WorkersInvolved: "3",
              TimeInvolved: "4",
            },
          ],
          userId: "user-1",
          siteId: "site-1",
          originalUserComment: "Concrete pour",
        }),
    );

    expectSuccessfulSave(result, 1);
    expect(createMock).toHaveBeenCalledWith({
      data: expect.objectContaining({
        userId: "user-1",
        siteId: "site-1",
        originalAudioUrl: "https://ut.test.ufs.sh/f/voice.ogg",
        originalUserComment: "Test Manager : Concrete pour",
      }),
      select: expect.any(Object),
    });
  });

  it("does not convert missing numeric fields to zero", async () => {
    const result = await saveSiteDiaryRecord({
      rows: [
        {
          Location: "Site A",
          Works: "Concrete pour",
          Amounts: null,
          WorkersInvolved: null,
          TimeInvolved: null,
        },
      ],
      userId: "user-1",
      siteId: "site-1",
      originalUserComment: "Concrete pour",
    });

    expectSuccessfulSave(result, 1);
    expect(createMock).toHaveBeenCalledWith({
      data: expect.objectContaining({
        Amounts: null,
        WorkersInvolved: null,
        TimeInvolved: null,
        evalMetadata: undefined,
      }),
      select: expect.any(Object),
    });
  });

  it("saves the selected estimate's unit on extracted diary rows", async () => {
    const work = "2.1.1 PP aku izbūve";
    siteFindUniqueMock.mockResolvedValueOnce({
      siteDiaryRecordsMap: {
        Works: { DropDownOptions: { [work]: work } },
        otherSettings: {
          defaultConstructionProductivity: { works: [{ work, unit: "komplekts" }] },
        },
      },
    });
    const result = await saveSiteDiaryRecord({
      rows: [
        { Works: work, Amounts: 2, Units: "pcs" },
        { Works: "Cits darbs", Amounts: 4, Units: "m" },
      ],
      userId: "user-1",
      siteId: "site-1",
    });
    expectSuccessfulSave(result, 2);
    expect(createMock.mock.calls.map(([{ data }]) => [data.Works, data.Amounts, data.Units])).toEqual([
      [work, null, "komplekts"],
      ["Cits darbs", 4, "m"],
    ]);
    expect(createMock.mock.calls[0][0].data.Comments).toContain("2 pcs");
  });

  it("links verified source photos to every row in the same report and not the next report", async () => {
    photosFindManyMock.mockResolvedValue([{ URL: "https://ut.test.ufs.sh/f/report.jpg", fileUrl: null }]);
    await runWithWhatsappSourceContext({ diaryPhotoIds: ["photo-1"], mediaPurpose: "site_diary_caption" }, () => saveSiteDiaryRecord({
      rows: [{ Works: "Concrete" }, { Works: "Membrane" }], userId: "user-1", siteId: "site-1",
    }));
    expect(createMock).toHaveBeenCalledTimes(2);
    for (const [call] of createMock.mock.calls) expect(call.data.Photos).toEqual(["https://ut.test.ufs.sh/f/report.jpg"]);
    expect(photosFindManyMock).toHaveBeenCalledWith(expect.objectContaining({ where: expect.objectContaining({ siteId: "site-1", userId: "user-1", id: { in: ["photo-1"] } }) }));
    await saveSiteDiaryRecord({ rows: [{ Works: "Cleaning" }], userId: "user-1", siteId: "site-1" });
    expect(createMock.mock.calls[2][0].data.Photos).toEqual([]);
  });

  it("does not accept photo URLs supplied by extracted model rows", async () => {
    await saveSiteDiaryRecord({ rows: [{ Works: "Cleaning", Photos: ["https://example.com/untrusted.jpg"] }], userId: "user-1", siteId: "site-1" });
    expect(createMock.mock.calls[0][0].data.Photos).toEqual([]);
    expect(photosFindManyMock).not.toHaveBeenCalled();
  });

  it("saves a comment-only row without work or location", async () => {
    const result = await saveSiteDiaryRecord({
      rows: [
        {
          Date: "2026-07-18T00:00:00.000Z",
          Location: null,
          Works: null,
          Comments: "Samontētas 3 sienas.",
          Units: "gab.",
          Amounts: 3,
        },
      ],
      userId: "user-1",
      siteId: "site-1",
      originalUserComment: "Assembled 3 walls",
    });

    expectSuccessfulSave(result, 1);
    expect(createMock).toHaveBeenCalledWith({
      data: expect.objectContaining({
        Location: undefined,
        Works: undefined,
        Comments: "Samontētas 3 sienas.",
        Units: "gab.",
        Amounts: 3,
      }),
      select: expect.any(Object),
    });
  });

  it("rejects rows without meaningful diary content", async () => {
    const result = await saveSiteDiaryRecord({
      rows: [
        { Date: "2026-07-18T00:00:00.000Z" },
        { Units: "gab." },
        { Amounts: "not-a-number" },
      ],
      userId: "user-1",
      siteId: "site-1",
      originalUserComment: "",
    });

    expect(result).toEqual({ ok: false, message: "No records to insert" });
    expect(createMock).not.toHaveBeenCalled();
  });

  it("stores eval metadata only when provided", async () => {
    const evalMetadata = {
      isEval: true,
      flow: "whatsapp-site-manager",
      runId: "run-1",
      caseId: "case-1",
      messageId: "wamid.eval.run-1.case-1",
      createdBy: "ai-eval-runner",
    };

    const result = await saveSiteDiaryRecord({
      rows: [
        {
          Location: "Site A",
          Works: "Concrete pour",
        },
      ],
      userId: "user-1",
      siteId: "site-1",
      originalUserComment: "Concrete pour",
      evalMetadata,
    });

    expectSuccessfulSave(result, 1);
    expect(createMock).toHaveBeenCalledWith({
      data: expect.objectContaining({
        evalMetadata,
      }),
      select: expect.any(Object),
    });
    expect((result as any).records[0].evalMetadata).toEqual(evalMetadata);
    expect((result as any).normalizedInsertRows[0].evalMetadata).toEqual(evalMetadata);
  });

  it("keeps each row quality attached after empty rows are removed and units are reconciled", async () => {
    const accepted = { status: "accepted" as const, reason: "Pamatots" };
    const pending = { status: "needs_review" as const, reason: "Jāprecizē" };
    siteFindUniqueMock.mockResolvedValueOnce({
      siteDiaryRecordsMap: {
        Works: { DropDownOptions: { concrete: "Concrete pour" } },
        otherSettings: {
          defaultConstructionProductivity: { works: [{ work: "Concrete pour", unit: "m" }] },
        },
      },
    });
    const result = await saveSiteDiaryRecord({
      rows: [{ Works: "Concrete pour", Amounts: 100, Units: "cm" }, {}, { Works: "Piezīmes", Comments: "Jāpārskata" }],
      rowQuality: [accepted, { status: "needs_review", reason: "Empty" }, pending],
      userId: "user-1", siteId: "site-1", originalUserComment: "Darbi", evalMetadata: { isEval: true, runId: "run-1" },
    });
    expectSuccessfulSave(result, 2);
    expect(createMock.mock.calls[0][0].data).toMatchObject({ Amounts: 1, Units: "m" });
    expect(createMock.mock.calls.map(([args]) => args.data.evalMetadata)).toEqual([
      { isEval: true, runId: "run-1", diaryQuality: accepted },
      { isEval: true, runId: "run-1", diaryQuality: pending },
    ]);
  });

  it("normalizes blank and invalid numeric fields to null", async () => {
    await saveSiteDiaryRecord({
      rows: [
        {
          Location: "Site A",
          Works: "Concrete pour",
          Amounts: "",
          WorkersInvolved: undefined,
          TimeInvolved: "not-a-number",
        },
      ],
      userId: "user-1",
      siteId: "site-1",
      originalUserComment: "Concrete pour",
    });

    expect(createMock).toHaveBeenCalledWith({
      data: expect.objectContaining({
        Amounts: null,
        WorkersInvolved: null,
        TimeInvolved: null,
      }),
      select: expect.any(Object),
    });
  });

  it("preserves explicit numeric values for amounts, workers, and hours", async () => {
    const result = await saveSiteDiaryRecord({
      rows: [
        {
          Location: "Site A",
          Works: "Concrete pour",
          Amounts: "5",
          WorkersInvolved: "2",
          TimeInvolved: "3",
        },
      ],
      userId: "user-1",
      siteId: "site-1",
      originalUserComment: "Concrete pour",
    });

    expect(result).toEqual(
      expect.objectContaining({
        ok: true,
        count: 1,
        records: [
          expect.objectContaining({
            WorkersInvolved: 2,
            TimeInvolved: 3,
          }),
        ],
      }),
    );
    expect(createMock).toHaveBeenCalledWith({
      data: expect.objectContaining({
        Amounts: 5,
        WorkersInvolved: 2,
        TimeInvolved: 3,
      }),
      select: expect.any(Object),
    });
  });

  it("repairs numeric fields when create returns a mismatched persisted value", async () => {
    createMock.mockImplementationOnce(({ data }) =>
      Promise.resolve({
        ...buildCreatedRow(data),
        WorkersInvolved: 0,
      }),
    );
    updateMock.mockImplementationOnce(({ data }) =>
      Promise.resolve({
        ...buildCreatedRow({
          Location: "Site A",
          Works: "Concrete pour",
          ...data,
        }),
        id: "record-1",
      }),
    );

    const result = await saveSiteDiaryRecord({
      rows: [
        {
          Location: "Site A",
          Works: "Concrete pour",
          WorkersInvolved: "2",
          TimeInvolved: "3",
        },
      ],
      userId: "user-1",
      siteId: "site-1",
      originalUserComment: "Concrete pour",
    });

    expect(result).toEqual(
      expect.objectContaining({
        ok: true,
        records: [
          expect.objectContaining({
            WorkersInvolved: 2,
            TimeInvolved: 3,
          }),
        ],
      }),
    );
    expect(updateMock).toHaveBeenCalledWith({
      where: { id: "record-1" },
      data: {
        Amounts: null,
        WorkersInvolved: 2,
        TimeInvolved: 3,
      },
      select: expect.any(Object),
    });
  });

  it("fails loudly when numeric repair still returns a mismatched value", async () => {
    createMock.mockImplementationOnce(({ data }) =>
      Promise.resolve({
        ...buildCreatedRow(data),
        WorkersInvolved: 0,
      }),
    );
    updateMock.mockImplementationOnce(({ data }) =>
      Promise.resolve({
        ...buildCreatedRow(data),
        id: "record-1",
        WorkersInvolved: 0,
      }),
    );

    const result = await saveSiteDiaryRecord({
      rows: [
        {
          Location: "Site A",
          Works: "Concrete pour",
          WorkersInvolved: "2",
        },
      ],
      userId: "user-1",
      siteId: "site-1",
      originalUserComment: "Concrete pour",
    });

    expect(result).toEqual(
      expect.objectContaining({
        ok: false,
        message: "Numeric persistence mismatch for WorkersInvolved: expected 2, got 0",
      }),
    );
  });

  it("prefers explicit originalAudioUrl over WhatsApp source context", async () => {
    await runWithWhatsappSourceContext(
      { originalAudioUrl: "https://ut.test.ufs.sh/f/context-voice.ogg" },
      () =>
        saveSiteDiaryRecord({
          rows: [
            {
              Location: "Site A",
              Works: "Concrete pour",
            },
          ],
          userId: "user-1",
          siteId: "site-1",
          originalUserComment: "Concrete pour",
          originalAudioUrl: "https://ut.test.ufs.sh/f/explicit-voice.ogg",
        }),
    );

    expect(createMock).toHaveBeenCalledWith({
      data: expect.objectContaining({
        originalAudioUrl: "https://ut.test.ufs.sh/f/explicit-voice.ogg",
      }),
      select: expect.any(Object),
    });
  });

  it("rejects expiring Meta audio URLs at save time", async () => {
    const result = await saveSiteDiaryRecord({
      rows: [
        {
          Location: "Site A",
          Works: "Concrete pour",
        },
      ],
      userId: "user-1",
      siteId: "site-1",
      originalUserComment: "Concrete pour",
      originalAudioUrl:
        "https://lookaside.fbsbx.com/whatsapp_business/attachments/?mid=test",
    });

    expectSuccessfulSave(result, 1);
    expect(createMock).toHaveBeenCalledWith({
      data: expect.objectContaining({
        originalAudioUrl: undefined,
      }),
      select: expect.any(Object),
    });
  });

  it("creates all valid rows instead of updating an audio placeholder", async () => {
    const result = await runWithWhatsappSourceContext(
      { originalAudioUrl: "https://ut.test.ufs.sh/f/voice.ogg" },
      () =>
        saveSiteDiaryRecord({
          rows: [
            {
              Location: "Site A",
              Works: "Concrete pour",
            },
            {
              Location: "Site B",
              Works: "Painting",
            },
          ],
          userId: "user-1",
          siteId: "site-1",
          originalUserComment: "Work log",
        }),
    );

    expectSuccessfulSave(result, 2);
    expect(updateManyMock).not.toHaveBeenCalled();
    expect(createMock).toHaveBeenNthCalledWith(1, {
      data: expect.objectContaining({
        Location: "Site A",
        Works: "Concrete pour",
        originalAudioUrl: "https://ut.test.ufs.sh/f/voice.ogg",
      }),
      select: expect.any(Object),
    });
    expect(createMock).toHaveBeenNthCalledWith(2, {
      data: expect.objectContaining({
        Location: "Site B",
        Works: "Painting",
        originalAudioUrl: undefined,
      }),
      select: expect.any(Object),
    });
  });

  it("does not block repeated saves inside the same audio context", async () => {
    const first = await runWithWhatsappSourceContext(
      {
        originalAudioUrl: "https://ut.test.ufs.sh/f/voice.ogg",
      },
      async () => {
        const firstResult = await saveSiteDiaryRecord({
          rows: [{ Location: "Site A", Works: "Concrete pour" }],
          userId: "user-1",
          siteId: "site-1",
          originalUserComment: "Work log",
        });
        const secondResult = await saveSiteDiaryRecord({
          rows: [{ Location: "Site B", Works: "Painting" }],
          userId: "user-1",
          siteId: "site-1",
          originalUserComment: "Duplicate tool call",
        });

        return { firstResult, secondResult };
      },
    );

    expectSuccessfulSave(first.firstResult, 1);
    expectSuccessfulSave(first.secondResult, 1);
    expect(updateManyMock).not.toHaveBeenCalled();
    expect(createMock).toHaveBeenCalledTimes(2);
    expect(createMock.mock.calls[0][0].data).toEqual(
      expect.objectContaining({
        Location: "Site A",
        Works: "Concrete pour",
        originalAudioUrl: "https://ut.test.ufs.sh/f/voice.ogg",
      }),
    );
    expect(createMock.mock.calls[1][0].data).toEqual(
      expect.objectContaining({
        Location: "Site B",
        Works: "Painting",
        originalAudioUrl: undefined,
      }),
    );
  });

  it("returns production photos and audio without reading construction tables", async () => {
    jest.mocked(getSitePhotoStore).mockResolvedValueOnce(prisma.ztcPhoto as never);
    ztcPhotosFindManyMock.mockResolvedValue([{ id: "ztc-photo" }]);
    ztcRecordsFindManyMock.mockResolvedValue([{ id: "ztc-audio" }]);
    const result = await getPhotosByDate({ siteId: "site-1", startISO: "2026-06-08T00:00:00Z", endISO: "2026-06-09T00:00:00Z" });
    expect(result).toEqual({ photos: [{ id: "ztc-photo" }], audioRecords: [{ id: "ztc-audio" }] });
    expect(photosFindManyMock).not.toHaveBeenCalled();
    expect(siteDiaryFindManyMock).not.toHaveBeenCalled();
    expect(ztcRecordsFindManyMock).toHaveBeenCalledWith(expect.objectContaining({ where: expect.objectContaining({ siteId: "site-1", organizationId: "org-1" }) }));
  });

  it("includes the original worker name in the SB Stomme day gallery", async () => {
    jest.mocked(getSitePhotoContext).mockResolvedValueOnce({
      flowModuleKey: "sbstomme-construction",
      photoStore: prisma.photos,
    });
    const photo = { id: "photo-1", siteId: "site-1", userId: null, Comment: "Wall photo" };
    photosFindManyMock.mockResolvedValue([{
      ...photo,
      Worker: { name: "Jānis", surname: "Bērziņš" },
      User: null,
      diaryRecord: null,
    }]);
    siteDiaryFindManyMock.mockResolvedValue([]);

    const result = await getPhotosByDate({ siteId: "site-1", startISO: "2026-06-08T00:00:00Z", endISO: "2026-06-09T00:00:00Z" });

    expect(result).toEqual({ photos: [{ ...photo, submittedBy: "Jānis Bērziņš" }], audioRecords: [] });
    expect(photosFindManyMock).toHaveBeenCalledTimes(1);
  });

  it("returns photos and same-day audio diary records for the media dialog", async () => {
    const photoRows = [
      {
        id: "photo-1",
        Date: new Date("2026-06-08T10:00:00.000Z"),
        URL: "https://ut.test.ufs.sh/f/photo.jpg",
        fileUrl: "https://ut.test.ufs.sh/f/photo.jpg",
        Comment: "Wall photo",
        Location: "Site A",
        siteId: "site-1",
        userId: "user-1",
      },
    ];
    const audioRows = [
      {
        id: "record-1",
        Date: new Date("2026-06-08T11:00:00.000Z"),
        Location: "Site A",
        Works: "Concrete pour",
        originalUserComment: "Test Manager : poured concrete",
        originalAudioUrl: "https://ut.test.ufs.sh/f/voice.ogg",
        siteId: "site-1",
        userId: "user-1",
        workerId: null,
      },
    ];
    photosFindManyMock.mockResolvedValue(photoRows);
    siteDiaryFindManyMock.mockResolvedValue(audioRows);

    const result = await getPhotosByDate({
      siteId: "site-1",
      startISO: "2026-06-08T00:00:00.000Z",
      endISO: "2026-06-09T00:00:00.000Z",
    });

    expect(result).toEqual({ photos: photoRows, audioRecords: audioRows });
    expect(siteDiaryFindManyMock).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          siteId: "site-1",
          AND: [{ originalAudioUrl: { not: null } }, { originalAudioUrl: { not: "" } }],
        }),
      }),
    );
  });

  it("returns site diary photos from the media dialog and keeps audio records", async () => {
    const progressPhoto = {
      id: "photo-progress",
      Date: new Date("2026-06-08T10:00:00.000Z"),
      URL: "https://ut.test.ufs.sh/f/progress.jpg",
      fileUrl: "https://ut.test.ufs.sh/f/progress.jpg",
      Comment: "Wall progress",
      Location: "Site A",
      siteId: "site-1",
      userId: "user-1",
    };
    const audioRows = [
      {
        id: "record-1",
        Date: new Date("2026-06-08T11:00:00.000Z"),
        Location: "Site A",
        Works: "Concrete pour",
        originalUserComment: "Test Manager : poured concrete",
        originalAudioUrl: "https://ut.test.ufs.sh/f/voice.ogg",
        siteId: "site-1",
        userId: "user-1",
        workerId: null,
      },
    ];
    photosFindManyMock.mockResolvedValue([progressPhoto]);
    siteDiaryFindManyMock.mockResolvedValue(audioRows);

    const result = await getPhotosByDate({
      siteId: "site-1",
      startISO: "2026-06-08T00:00:00.000Z",
      endISO: "2026-06-09T00:00:00.000Z",
    });

    expect(result).toEqual({
      photos: [progressPhoto],
      audioRecords: audioRows,
    });
    expect(photosFindManyMock).toHaveBeenCalledWith(expect.objectContaining({
      where: expect.objectContaining({
        siteId: "site-1",
        AND: expect.arrayContaining([
          {
            OR: [{ mediaPurpose: null }, { mediaPurpose: "site_diary" }],
          },
        ]),
      }),
    }));
    expect(bisMaterialFindManyMock).not.toHaveBeenCalled();
  });
});

describe("movePhotoToDate", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    (requireUser as jest.Mock).mockResolvedValue({ id: "user-1" });
    (orgCheck as jest.Mock).mockImplementation((_userId: string, siteId: string) => {
      if (siteId === "site-1") return Promise.resolve({ id: "site-1", organizationId: "org-1" });
      return Promise.resolve(false);
    });
  });

  it("moves a site diary photo to the selected local day", async () => {
    photosFindUniqueMock.mockResolvedValue({
      id: "photo-1",
      siteId: "site-1",
      mediaPurpose: "site_diary",
    });
    photosUpdateMock.mockImplementation(({ data }) =>
      Promise.resolve({
        id: "photo-1",
        siteId: "site-1",
        Date: data.Date,
      }),
    );

    const result = await movePhotoToDate({
      photoId: "photo-1",
      targetDate: "2026-08-06",
    });

    expect(result).toEqual({
      ok: true,
      photo: {
        id: "photo-1",
        siteId: "site-1",
        Date: expect.any(Date),
      },
    });
    expect(orgCheck).toHaveBeenCalledWith("user-1", "site-1");
    expect(photosUpdateMock).toHaveBeenCalledWith({
      where: { id: "photo-1" },
      data: { Date: expect.any(Date) },
      select: {
        id: true,
        Date: true,
        siteId: true,
      },
    });
    const movedDate = photosUpdateMock.mock.calls[0][0].data.Date as Date;
    expect(movedDate.getFullYear()).toBe(2026);
    expect(movedDate.getMonth()).toBe(7);
    expect(movedDate.getDate()).toBe(6);
  });

  it("allows legacy null-purpose photos to be moved", async () => {
    photosFindUniqueMock.mockResolvedValue({
      id: "photo-legacy",
      siteId: "site-1",
      mediaPurpose: null,
    });
    photosUpdateMock.mockResolvedValue({
      id: "photo-legacy",
      siteId: "site-1",
      Date: new Date("2026-08-06T09:00:00.000Z"),
    });

    await expect(
      movePhotoToDate({
        photoId: "photo-legacy",
        targetDate: "2026-08-06",
      }),
    ).resolves.toEqual(expect.objectContaining({ ok: true }));
  });

  it("rejects warehouse invoice photos", async () => {
    photosFindUniqueMock.mockResolvedValue({
      id: "photo-invoice",
      siteId: "site-1",
      mediaPurpose: "warehouse_invoice",
    });

    await expect(
      movePhotoToDate({
        photoId: "photo-invoice",
        targetDate: "2026-08-06",
      }),
    ).rejects.toThrow("Warehouse invoice photos cannot be moved");
    expect(photosUpdateMock).not.toHaveBeenCalled();
  });

  it("rejects photos outside the user's accessible sites", async () => {
    photosFindUniqueMock.mockResolvedValue({
      id: "photo-other-site",
      siteId: "site-other",
      mediaPurpose: "site_diary",
    });

    await expect(
      movePhotoToDate({
        photoId: "photo-other-site",
        targetDate: "2026-08-06",
      }),
    ).rejects.toThrow("Photo not found");
    expect(photosUpdateMock).not.toHaveBeenCalled();
  });
});

describe("movePhotosToDate", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    (requireUser as jest.Mock).mockResolvedValue({ id: "user-1" });
    (orgCheck as jest.Mock).mockImplementation((_userId: string, siteId: string) => {
      if (siteId === "site-1") return Promise.resolve({ id: "site-1", organizationId: "org-1" });
      return Promise.resolve(false);
    });
  });

  it("moves selected site diary photos to the selected local day", async () => {
    photosFindManyMock.mockResolvedValue([
      {
        id: "photo-1",
        siteId: "site-1",
        mediaPurpose: "site_diary",
      },
      {
        id: "photo-2",
        siteId: "site-1",
        mediaPurpose: null,
      },
    ]);
    photosUpdateManyMock.mockResolvedValue({ count: 2 });

    const result = await movePhotosToDate({
      photoIds: ["photo-1", "photo-2"],
      targetDate: "2026-08-06",
    });

    expect(result).toEqual({
      ok: true,
      movedCount: 2,
      photoIds: ["photo-1", "photo-2"],
      Date: expect.any(Date),
    });
    expect(orgCheck).toHaveBeenCalledWith("user-1", "site-1");
    expect(photosUpdateManyMock).toHaveBeenCalledWith({
      where: {
        id: { in: ["photo-1", "photo-2"] },
      },
      data: {
        Date: expect.any(Date),
      },
    });
    const movedDate = photosUpdateManyMock.mock.calls[0][0].data.Date as Date;
    expect(movedDate.getFullYear()).toBe(2026);
    expect(movedDate.getMonth()).toBe(7);
    expect(movedDate.getDate()).toBe(6);
  });

  it("rejects a selected warehouse invoice photo", async () => {
    photosFindManyMock.mockResolvedValue([
      {
        id: "photo-1",
        siteId: "site-1",
        mediaPurpose: "site_diary",
      },
      {
        id: "photo-invoice",
        siteId: "site-1",
        mediaPurpose: "warehouse_invoice",
      },
    ]);

    await expect(
      movePhotosToDate({
        photoIds: ["photo-1", "photo-invoice"],
        targetDate: "2026-08-06",
      }),
    ).rejects.toThrow("Warehouse invoice photos cannot be moved");
    expect(photosUpdateManyMock).not.toHaveBeenCalled();
  });
});

describe("site diary project copy actions", () => {
  const sourceRecord = {
    id: "record-1",
    userId: "user-1",
    workerId: "worker-1",
    siteId: "site-1",
    organizationId: "org-1",
    Date: new Date("2026-07-20T08:00:00.000Z"),
    Date_Custom_1: new Date("2026-07-20T09:00:00.000Z"),
    Date_Custom_2: new Date("2026-07-20T17:00:00.000Z"),
    Location: "Stāvs 1",
    Location_Custom_1: "Zona A",
    Location_Custom_2: "Sekcija B",
    Works: "Betonēšana",
    Works_Custom_1: "Papilddarbi",
    Works_Custom_2: "Koeficients",
    Comments: "Pabeigts",
    Comments_Custom_1: "Komentārs 1",
    Comments_Custom_2: "Komentārs 2",
    originalUserComment: "Jānis : Betonēšana",
    originalAudioUrl: "https://ut.test.ufs.sh/f/audio.ogg",
    Units: "m3",
    Amounts: 12,
    WorkersInvolved: 3,
    TimeInvolved: 8,
    Photos: ["https://ut.test.ufs.sh/f/photo.jpg"],
    BISId: "bis-1",
    bisStatus: "submitted",
    saveBatchId: "batch-1",
    archivedAt: new Date("2026-07-21T00:00:00.000Z"),
    archiveReason: "test",
    archivedByMessageId: "wamid.test",
  };

  beforeEach(() => {
    jest.clearAllMocks();
    createdRowIndex = 0;
    (requireUser as jest.Mock).mockResolvedValue({ id: "user-1" });
    (orgCheck as jest.Mock).mockImplementation((_userId: string, siteId: string) => {
      if (siteId === "site-1") return Promise.resolve({ id: "site-1", name: "Source", organizationId: "org-1" });
      if (siteId === "site-2") return Promise.resolve({ id: "site-2", name: "Target", organizationId: "org-1" });
      if (siteId === "site-other-org") {
        return Promise.resolve({ id: "site-other-org", name: "Other", organizationId: "org-2" });
      }
      return Promise.resolve(false);
    });
    siteFindManyMock.mockResolvedValue([]);
    siteFindUniqueMock.mockResolvedValue({ organizationId: "org-1" });
    productionFlowConfigOverrideFindManyMock.mockResolvedValue([]);
    flowAssignmentFindUniqueMock.mockResolvedValue(null);
    siteDiaryFindManyMock.mockResolvedValue([sourceRecord]);
    createMock.mockImplementation(({ data }) => Promise.resolve(buildCreatedRow(data)));
    transactionMock.mockImplementation((callback) =>
      callback({
        sitediaryrecords: {
          create: createMock,
          findMany: siteDiaryFindManyMock,
        },
      }),
    );
  });

  it("lists only same-organization target projects and excludes the current project", async () => {
    siteFindManyMock.mockResolvedValue([
      { id: "site-2", name: "Target", description: "Target description", subdirectory: "target" },
    ]);

    const targets = await getSiteDiaryProjectCopyTargets("site-1");

    expect(targets).toEqual([
      { id: "site-2", name: "Target", description: "Target description", subdirectory: "target" },
    ]);
    expect(siteFindManyMock).toHaveBeenCalledWith({
      where: { organizationId: "org-1", id: { not: "site-1" } },
      orderBy: [{ name: "asc" }, { createdAt: "desc" }],
      select: { id: true, name: true, description: true, subdirectory: true },
    });
  });

  it("returns no project copy targets when the organization has no other projects", async () => {
    siteFindManyMock.mockResolvedValue([]);

    await expect(getSiteDiaryProjectCopyTargets("site-1")).resolves.toEqual([]);
  });

  it("copies selected records to another same-organization project and clears external lineage", async () => {
    const result = await copySiteDiaryRecordsToProject({
      sourceSiteId: "site-1",
      targetSiteId: "site-2",
      recordIds: ["record-1"],
    });

    expect(result).toEqual({ count: 1, recordIds: ["record-1"], targetSiteId: "site-2" });
    expect(siteDiaryFindManyMock).toHaveBeenCalledWith({
      where: { id: { in: ["record-1"] }, siteId: "site-1", archivedAt: null },
      select: expect.any(Object),
    });
    expect(createMock).toHaveBeenCalledWith({
      data: expect.objectContaining({
        userId: "user-1",
        workerId: "worker-1",
        siteId: "site-2",
        organizationId: "org-1",
        Date: sourceRecord.Date,
        Date_Custom_1: sourceRecord.Date_Custom_1,
        Date_Custom_2: sourceRecord.Date_Custom_2,
        Location: "Stāvs 1",
        Works: "Betonēšana",
        Comments: "Pabeigts",
        originalUserComment: "Jānis : Betonēšana",
        originalAudioUrl: "https://ut.test.ufs.sh/f/audio.ogg",
        Units: "m3",
        Amounts: 12,
        WorkersInvolved: 3,
        TimeInvolved: 8,
        Photos: ["https://ut.test.ufs.sh/f/photo.jpg"],
        BISId: null,
        bisStatus: null,
        saveBatchId: null,
        archivedAt: null,
        archiveReason: null,
        archivedByMessageId: null,
      }),
      select: { id: true },
    });
  });

  it("rejects copying to a project in a different organization", async () => {
    await expect(
      copySiteDiaryRecordsToProject({
        sourceSiteId: "site-1",
        targetSiteId: "site-other-org",
        recordIds: ["record-1"],
      }),
    ).rejects.toThrow("Target project must belong to the same organization");
    expect(transactionMock).not.toHaveBeenCalled();
  });

  it.each(["date", "project"])("creates separate Limeni photo attachments in the %s copy transaction", async (mode) => {
    const organizationId = "58467603-196e-4661-83ff-fe26e4b0ff0b";
    const source = { ...sourceRecord, organizationId, archivedAt: null };
    const attachments = new Map<string, unknown>();
    const upsert = jest.fn(async ({ where, create }) => {
      attachments.set(where.diaryRecordId_fileUrl.diaryRecordId, create);
      return create;
    });
    (orgCheck as jest.Mock).mockImplementation(async (_userId, siteId) => ({ id: siteId, organizationId }));
    siteFindUniqueMock.mockResolvedValue({ organizationId });
    siteDiaryFindUniqueMock.mockResolvedValue(source);
    siteDiaryFindManyMock.mockResolvedValue([source]);
    siteDiaryFindFirstMock.mockImplementation(async ({ where }) => where.id === source.id ? source : { ...source, id: "copy", Date: new Date("2026-09-29T12:00:00Z") });
    createMock.mockResolvedValue({ id: "copy" });
    transactionMock.mockImplementation(async (run) => run({
      sitediaryrecords: { create: createMock, findMany: siteDiaryFindManyMock, findFirst: siteDiaryFindFirstMock },
      photos: {
        findUnique: jest.fn(async ({ where }) => attachments.get(where.diaryRecordId_fileUrl.diaryRecordId) ?? null),
        findFirst: jest.fn(async () => null), upsert,
      },
    }));
    if (mode === "date") {
      await copySiteDiaryRecordToDate(source.id, "2026-09-29T12:00:00Z", "site-1");
    } else {
      await copySiteDiaryRecordsToProject({ sourceSiteId: "site-1", targetSiteId: "site-2", recordIds: [source.id] });
    }
    expect(transactionMock).toHaveBeenCalledTimes(1);
    expect(upsert).toHaveBeenCalledTimes(2);
    expect(attachments.get(source.id)).toMatchObject({ diaryRecordId: source.id, URL: source.Photos[0], siteId: "site-1" });
    expect(attachments.get("copy")).toMatchObject({ diaryRecordId: "copy", URL: source.Photos[0], siteId: mode === "project" ? "site-2" : "site-1" });
  });

  it("rejects selected records that do not belong to the source project", async () => {
    siteDiaryFindManyMock.mockResolvedValueOnce([sourceRecord]);

    await expect(
      copySiteDiaryRecordsToProject({
        sourceSiteId: "site-1",
        targetSiteId: "site-2",
        recordIds: ["record-1", "record-other-site"],
      }),
    ).rejects.toThrow("Some selected records were not found in the source project");
    expect(createMock).not.toHaveBeenCalled();
  });

  it("rejects ZTC project copy attempts", async () => {
    await expect(
      copySiteDiaryRecordsToProject({
        sourceSiteId: "site-1",
        targetSiteId: "site-2",
        recordIds: ["record-1"],
        flowId: "ztc",
      }),
    ).rejects.toThrow("Copying ZTC site diary records to another project is not supported.");
    expect(orgCheck).not.toHaveBeenCalled();
  });
});

describe("getSiteDiaryMediaOnlyDays", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    photosFindManyMock.mockResolvedValue([]);
    bisMaterialFindManyMock.mockResolvedValue([]);
    siteDiaryFindManyMock.mockResolvedValue([]);
  });

  it("returns grouped photo-only days when no diary records exist for the date", async () => {
    photosFindManyMock.mockResolvedValue([
      {
        Date: new Date("2026-06-08T10:00:00.000Z"),
        Comment: "Wall photo",
        Location: "Site A",
      },
      {
        Date: new Date("2026-06-08T15:00:00.000Z"),
        Comment: "Second wall photo",
        Location: "Site A",
      },
      {
        Date: new Date("2026-06-07T09:00:00.000Z"),
        Comment: "Foundation photo",
        Location: "Site B",
      },
    ]);
    siteDiaryFindManyMock.mockResolvedValue([]);

    const result = await getSiteDiaryMediaOnlyDays("site-1", {
      flowId: "default",
      dateFrom: "2026-06-01",
      dateTo: "2026-06-30",
    });

    expect(result).toEqual([
      expect.objectContaining({
        key: "2026-06-08",
        photoCount: 2,
        latestPhotoDate: new Date("2026-06-08T15:00:00.000Z"),
      }),
      expect.objectContaining({
        key: "2026-06-07",
        photoCount: 1,
      }),
    ]);
    expect(photosFindManyMock).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          siteId: "site-1",
          OR: [
            { AND: [{ URL: { not: null } }, { URL: { not: "" } }] },
            { AND: [{ fileUrl: { not: null } }, { fileUrl: { not: "" } }] },
          ],
        }),
      }),
    );
  });

  it("returns photo counts for dates that already have diary records", async () => {
    photosFindManyMock.mockResolvedValue([
      {
        Date: new Date("2026-06-08T10:00:00.000Z"),
        Comment: "Wall photo",
        Location: "Site A",
      },
      {
        Date: new Date("2026-06-09T10:00:00.000Z"),
        Comment: "Roof photo",
        Location: "Site B",
      },
    ]);
    siteDiaryFindManyMock.mockResolvedValue([
      {
        Date: new Date("2026-06-08T12:00:00.000Z"),
        Date_Custom_1: null,
      },
    ]);

    const result = await getSiteDiaryMediaOnlyDays("site-1", {
      flowId: "default",
    });

    expect(result).toEqual([
      expect.objectContaining({
        key: "2026-06-09",
        photoCount: 1,
        hasDiaryRecords: false,
      }),
      expect.objectContaining({
        key: "2026-06-08",
        photoCount: 1,
        hasDiaryRecords: true,
      }),
    ]);
  });

  it("counts only persisted site diary photos for photo-only day summaries", async () => {
    photosFindManyMock.mockResolvedValue([
      {
        Date: new Date("2026-06-08T10:00:00.000Z"),
        URL: "https://ut.test.ufs.sh/f/progress.jpg",
        fileUrl: "https://ut.test.ufs.sh/f/progress.jpg",
        Comment: "Wall progress",
        Location: "Site A",
      },
    ]);
    siteDiaryFindManyMock.mockResolvedValue([]);

    const result = await getSiteDiaryMediaOnlyDays("site-1", {
      flowId: "default",
    });

    expect(result).toEqual([
      expect.objectContaining({
        key: "2026-06-08",
        photoCount: 1,
        searchableText: "Wall progress Site A",
      }),
    ]);
    expect(result).not.toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          key: "2026-06-07",
        }),
      ]),
    );
    expect(photosFindManyMock).toHaveBeenCalledWith(expect.objectContaining({
      where: expect.objectContaining({
        siteId: "site-1",
        AND: [
          {
            OR: [{ mediaPurpose: null }, { mediaPurpose: "site_diary" }],
          },
        ],
      }),
    }));
    expect(bisMaterialFindManyMock).not.toHaveBeenCalled();
  });

  it("omits invoice-only days because warehouse invoice photos are not queried", async () => {
    photosFindManyMock.mockResolvedValue([]);
    siteDiaryFindManyMock.mockResolvedValue([]);

    const result = await getSiteDiaryMediaOnlyDays("site-1", {
      flowId: "default",
    });

    expect(result).toEqual([]);
    expect(photosFindManyMock).toHaveBeenCalledWith(expect.objectContaining({
      where: expect.objectContaining({
        AND: [
          {
            OR: [{ mediaPurpose: null }, { mediaPurpose: "site_diary" }],
          },
        ],
      }),
    }));
  });

  it("applies date range and valid-url filters to the photo query", async () => {
    photosFindManyMock.mockResolvedValue([]);
    siteDiaryFindManyMock.mockResolvedValue([]);

    await getSiteDiaryMediaOnlyDays("site-1", {
      flowId: "default",
      dateFrom: "2026-06-08",
      dateTo: "2026-06-09",
    });

    const photoWhere = photosFindManyMock.mock.calls[0][0].where;
    expect(photoWhere.OR).toEqual([
      { AND: [{ URL: { not: null } }, { URL: { not: "" } }] },
      { AND: [{ fileUrl: { not: null } }, { fileUrl: { not: "" } }] },
    ]);
    expect(photoWhere.AND).toEqual([
      {
        OR: [{ mediaPurpose: null }, { mediaPurpose: "site_diary" }],
      },
    ]);
    expect(photoWhere.Date.gte).toBeInstanceOf(Date);
    expect(photoWhere.Date.lte).toBeInstanceOf(Date);
    expect(photoWhere.Date.gte.getFullYear()).toBe(2026);
    expect(photoWhere.Date.gte.getMonth()).toBe(5);
    expect(photoWhere.Date.gte.getDate()).toBe(8);
    expect(photoWhere.Date.lte.getFullYear()).toBe(2026);
    expect(photoWhere.Date.lte.getMonth()).toBe(5);
    expect(photoWhere.Date.lte.getDate()).toBe(9);
  });
});

describe("archiveAndReplaceSiteDiaryBatch correction guardrails", () => {
  const pendingCorrection = (updatedAt = new Date()) => ({
    id: "pending-1",
    siteId: "site-1",
    userId: "user-1",
    targetBatchId: "batch-1",
    requestedByMessageId: "wamid.pending",
    replyToSourceMessageId: null,
    status: "pending",
    createdAt: updatedAt,
    updatedAt,
  });

  const originalRecord = {
    id: "old-1",
    saveBatchId: "batch-1",
    siteId: "site-1",
    userId: "user-1",
    organizationId: "org-1",
    Date: new Date("2026-06-20T00:00:00.000Z"),
    Location: "Site A",
    Works: "Concrete pour",
    Comments: null,
    originalAudioUrl: null,
    BISId: null,
    archivedAt: null,
  };

  beforeEach(() => {
    jest.clearAllMocks();
    createdRowIndex = 0;
    correctionAuditFindUniqueMock.mockResolvedValue(null);
    correctionAuditCreateMock.mockResolvedValue({ id: "audit-1" });
    correctionSessionFindUniqueMock.mockResolvedValue(null);
    correctionSessionDeleteManyMock.mockResolvedValue({ count: 0 });
    batchFindFirstMock.mockImplementation(({ where }) => {
      if ((where.id === undefined || where.id === "batch-1") && where.siteId === "site-1" && where.userId === "user-1" && where.status === "active") {
        return Promise.resolve({
          id: "batch-1",
          siteId: "site-1",
          userId: "user-1",
          sourceMessageId: "wamid.original",
          originalText: "Original report",
          status: "active",
        });
      }
      return Promise.resolve(null);
    });
    batchCreateMock.mockResolvedValue({ id: "batch-2" });
    batchUpdateManyMock.mockResolvedValue({ count: 1 });
    siteDiaryFindManyMock.mockImplementation(({ where }) => {
      if (where.saveBatchId === "batch-1" && where.siteId === "site-1" && where.userId === "user-1" && where.archivedAt === null) {
        return Promise.resolve([originalRecord]);
      }
      return Promise.resolve([]);
    });
    createMock.mockImplementation(({ data }) => Promise.resolve(buildCreatedRow(data)));
    updateManyMock.mockResolvedValue({ count: 1 });
    transactionMock.mockImplementation((callback) =>
      callback({
        sitediaryrecords: {
          create: createMock,
          findMany: siteDiaryFindManyMock,
          updateMany: updateManyMock,
        },
        siteDiarySaveBatch: {
          create: batchCreateMock,
          findFirst: batchFindFirstMock,
          updateMany: batchUpdateManyMock,
        },
        siteDiaryCorrectionAudit: {
          create: correctionAuditCreateMock,
        },
        siteDiaryCorrectionSession: {
          deleteMany: correctionSessionDeleteManyMock,
        },
      }),
    );
  });

  it("locks and archives correction records by save batch, site, and user", async () => {
    const result = await archiveAndReplaceSiteDiaryBatch({
      siteId: "site-1",
      userId: "user-1",
      correctionMessageId: "wamid.correction",
      correctionText: "Izmaini daudzumu uz 10 gab.",
      rows: [{ Date: originalRecord.Date, Location: "Site A", Works: "Concrete pour", Amounts: 10 }],
    });

    expect(result).toEqual(expect.objectContaining({ ok: true, count: 1, oldCount: 1 }));
    expect(siteDiaryFindManyMock).toHaveBeenCalledWith({
      where: { saveBatchId: "batch-1", siteId: "site-1", userId: "user-1", archivedAt: null },
    });
    expect(updateManyMock).toHaveBeenCalledWith({
      where: { saveBatchId: "batch-1", siteId: "site-1", userId: "user-1", archivedAt: null },
      data: expect.objectContaining({ archiveReason: "whatsapp-correction" }),
    });
    expect(batchUpdateManyMock).toHaveBeenCalledWith({
      where: { id: "batch-1", siteId: "site-1", userId: "user-1", status: "active" },
      data: expect.objectContaining({ status: "archived", replacementBatchId: "batch-2" }),
    });
  });

  it("does not replace another report when the correction target changes during AI processing", async () => {
    const result = await archiveAndReplaceSiteDiaryBatch({
      siteId: "site-1",
      userId: "user-1",
      correctionMessageId: "wamid.correction-target-changed",
      correctionText: "Caurulei bija 24 metri.",
      expectedTargetBatchId: "the-batch-used-to-build-the-correction",
      rows: [{ Works: "Concrete pour", Amounts: 24, Units: "m" }],
    });
    expect(result).toEqual({ ok: false, reason: "target-changed" });
    expect(transactionMock).not.toHaveBeenCalled();
    expect(createMock).not.toHaveBeenCalled();
    expect(updateManyMock).not.toHaveBeenCalled();
  });

  it("preserves report photos and adds the verified correction photo", async () => {
    siteDiaryFindManyMock.mockResolvedValue([{ ...originalRecord, Photos: ["https://utfs.io/f/original"] }]);
    photosFindManyMock.mockResolvedValue([{ URL: "https://utfs.io/f/correction", fileUrl: null }]);
    const result = await runWithWhatsappSourceContext({ mediaPurpose: "site_diary_caption", diaryPhotoIds: ["photo-correction"] }, () => archiveAndReplaceSiteDiaryBatch({
      siteId: "site-1",
      userId: "user-1",
      correctionMessageId: "wamid.correction-photo",
      correctionText: "Update report",
      rows: [{ Date: originalRecord.Date, Works: "Concrete pour", Amounts: 10 }],
    }));
    expect(result.ok).toBe(true);
    expect(createMock).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ Photos: ["https://utfs.io/f/original", "https://utfs.io/f/correction"] }) }));
  });

  it("ignores a pending correction session whose target batch has no active records", async () => {
    const pending = pendingCorrection();
    correctionSessionFindUniqueMock.mockResolvedValue(pending);
    siteDiaryFindManyMock.mockResolvedValueOnce([]);

    const result = await getPendingSiteDiaryCorrection({
      siteId: "site-1",
      userId: "user-1",
    });

    expect(result).toBeNull();
    expect(batchFindFirstMock).toHaveBeenCalledWith({
      where: {
        id: "batch-1",
        siteId: "site-1",
        userId: "user-1",
        status: "active",
      },
      select: { id: true },
    });
    expect(siteDiaryFindManyMock).toHaveBeenCalledWith({
      where: {
        saveBatchId: "batch-1",
        siteId: "site-1",
        userId: "user-1",
        archivedAt: null,
      },
      select: { BISId: true },
    });
  });

  it("ignores correction sessions that are not pending", async () => {
    correctionSessionFindUniqueMock.mockResolvedValue({
      id: "pending-1",
      siteId: "site-1",
      userId: "user-1",
      targetBatchId: "batch-1",
      requestedByMessageId: "wamid.pending",
      replyToSourceMessageId: null,
      status: "completed",
      createdAt: new Date("2026-06-20T00:00:00.000Z"),
      updatedAt: new Date("2026-06-20T00:00:00.000Z"),
    });

    await expect(
      getPendingSiteDiaryCorrection({
        siteId: "site-1",
        userId: "user-1",
      }),
    ).resolves.toBeNull();
    expect(batchFindFirstMock).not.toHaveBeenCalled();
    expect(siteDiaryFindManyMock).not.toHaveBeenCalled();
  });

  it("keeps a pending correction session when its target has active records", async () => {
    const pending = pendingCorrection();
    correctionSessionFindUniqueMock.mockResolvedValue(pending);
    siteDiaryFindManyMock.mockResolvedValueOnce([{ BISId: null }]);

    await expect(
      getPendingSiteDiaryCorrection({
        siteId: "site-1",
        userId: "user-1",
      }),
    ).resolves.toEqual(pending);
  });

  it("expires a silent correction after fifteen minutes without looking up its target", async () => {
    correctionSessionFindUniqueMock.mockResolvedValue(
      pendingCorrection(new Date(Date.now() - 15 * 60 * 1000)),
    );

    await expect(getPendingSiteDiaryCorrection({
      siteId: "site-1",
      userId: "user-1",
    })).resolves.toBeNull();
    expect(batchFindFirstMock).not.toHaveBeenCalled();
    expect(siteDiaryFindManyMock).not.toHaveBeenCalled();
  });

  it("ignores a fresh pending correction if any active target row is linked to BIS", async () => {
    correctionSessionFindUniqueMock.mockResolvedValue(pendingCorrection());
    siteDiaryFindManyMock.mockResolvedValueOnce([{ BISId: null }, { BISId: "bis-1" }]);

    await expect(getPendingSiteDiaryCorrection({
      siteId: "site-1",
      userId: "user-1",
    })).resolves.toBeNull();
  });

  it("does not retarget a pending-only correction that expires during extraction", async () => {
    correctionSessionFindUniqueMock.mockResolvedValue(
      pendingCorrection(new Date(Date.now() - 16 * 60 * 1000)),
    );

    const result = await archiveAndReplaceSiteDiaryBatch({
      siteId: "site-1",
      userId: "user-1",
      correctionMessageId: "wamid.expired",
      correctionText: "10 gab.",
      requirePendingCorrection: true,
      expectedTargetBatchId: "batch-1",
      rows: [{ Works: "Concrete pour", Amounts: 10 }],
    });

    expect(result).toEqual({ ok: false, reason: "no-eligible-batch" });
    expect(batchFindFirstMock).not.toHaveBeenCalled();
    expect(transactionMock).not.toHaveBeenCalled();
  });

  it("refuses a correction target that no longer belongs to the trusted site and user", async () => {
    batchFindFirstMock.mockImplementation(({ where }) => {
      if (where.id === "batch-1") {
        return Promise.resolve({
          id: "batch-1",
          siteId: "other-site",
          userId: "other-user",
          sourceMessageId: "wamid.original",
          originalText: "Original report",
          status: "active",
        });
      }
      return Promise.resolve(null);
    });

    const result = await archiveAndReplaceSiteDiaryBatch({
      siteId: "site-1",
      userId: "user-1",
      correctionMessageId: "wamid.correction",
      correctionText: "Izmaini daudzumu uz 10 gab.",
      rows: [{ Date: originalRecord.Date, Location: "Site A", Works: "Concrete pour", Amounts: 10 }],
    });

    expect(result).toEqual({ ok: false, reason: "no-eligible-batch" });
    expect(createMock).not.toHaveBeenCalled();
  });

  it("keeps BIS-linked correction rows blocked", async () => {
    siteDiaryFindManyMock.mockResolvedValueOnce([{ ...originalRecord, BISId: "bis-1" }]);

    const result = await archiveAndReplaceSiteDiaryBatch({
      siteId: "site-1",
      userId: "user-1",
      correctionMessageId: "wamid.correction",
      correctionText: "Izmaini daudzumu uz 10 gab.",
      rows: [{ Date: originalRecord.Date, Location: "Site A", Works: "Concrete pour", Amounts: 10 }],
    });

    expect(result).toEqual({ ok: false, reason: "bis-linked" });
    expect(createMock).not.toHaveBeenCalled();
  });
});
