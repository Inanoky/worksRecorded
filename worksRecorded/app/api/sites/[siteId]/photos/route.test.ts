/** @jest-environment node */
import { GET } from "./route";

const mockPhotoStore = { findMany: jest.fn(), count: jest.fn() };
const mockReadWeeks = jest.fn();
const mockPhotoContext = jest.fn();
const mockOrgCheck = jest.fn();

jest.mock("@kinde-oss/kinde-auth-nextjs/server", () => ({
  getKindeServerSession: () => ({ getUser: async () => ({ id: "foreman" }) }),
}));
jest.mock("@/server/actions/shared-actions", () => ({
  orgCheck: (...args: unknown[]) => mockOrgCheck(...args),
}));
jest.mock("@/lib/photos/flow-photo-store", () => ({
  getSitePhotoContext: (...args: unknown[]) => mockPhotoContext(...args),
}));
jest.mock("@/lib/utils/db", () => ({
  prisma: {
    $transaction: (read: (tx: unknown) => unknown) =>
      read({ photos: mockPhotoStore, $queryRaw: mockReadWeeks }),
  },
}));

const site = { id: "myorg-project", organizationId: "myorg" };
const photo = {
  id: "photo-1",
  fileUrl: "https://ut.test.ufs.sh/f/progress.jpg",
  Date: null,
  Comment: null,
  Location: null,
};

function readPage() {
  return GET(
    new Request(`http://localhost/api/sites/${site.id}/photos?page=2`),
    {
      params: Promise.resolve({ siteId: site.id }),
    },
  );
}

beforeEach(() => {
  jest.clearAllMocks();
  mockOrgCheck.mockResolvedValue(site);
  mockPhotoStore.count.mockResolvedValue(34);
});

it("returns the original worker name alongside each SB Stomme photo on the requested page", async () => {
  mockPhotoContext.mockResolvedValue({
    flowModuleKey: "sbstomme-construction",
    photoStore: mockPhotoStore,
  });
  const Worker = { name: "Jānis", surname: "Bērziņš" };
  const first = { ...photo, Worker, User: null, diaryRecord: null };
  const linked = { ...photo, id: "photo-linked" };
  const other = { ...photo, id: "photo-other" };
  mockPhotoStore.findMany.mockResolvedValue([
    first,
    {
      ...linked,
      Worker: null,
      User: null,
      diaryRecord: {
        siteId: site.id,
        organizationId: site.organizationId,
        Worker,
        User: null,
      },
    },
    {
      ...other,
      Worker: null,
      User: null,
      diaryRecord: {
        siteId: "other-project",
        organizationId: "other-org",
        Worker,
        User: null,
      },
    },
  ]);

  const result = await readPage();

  expect(result.status).toBe(200);
  expect(await result.json()).toEqual({
    photos: [
      { ...photo, submittedBy: "Jānis Bērziņš" },
      { ...linked, submittedBy: "Jānis Bērziņš" },
      { ...other, submittedBy: null },
    ],
    totalCount: 34,
  });
  expect(mockPhotoStore.findMany).toHaveBeenCalledTimes(1);
  expect(mockPhotoStore.findMany).toHaveBeenCalledWith(
    expect.objectContaining({
      skip: 30,
      take: 30,
      select: expect.objectContaining({
        Worker: { select: { name: true, surname: true } },
      }),
    }),
  );
});

it("returns all five photos from a manager's web diary entry with the manager's name", async () => {
  mockPhotoContext.mockResolvedValue({
    flowModuleKey: "sbstomme-construction",
    photoStore: mockPhotoStore,
  });
  const photos = Array.from({ length: 5 }, (_, index) => ({
    ...photo,
    id: `photo-${index + 1}`,
    fileUrl: `https://utfs.io/f/work-${index + 1}.jpg`,
    Date: new Date("2026-12-15T00:00:00.000Z"),
    Comment: "Darbs pabeigts",
    Location: "1. stāvs",
  }));
  mockPhotoStore.count.mockResolvedValue(5);
  mockPhotoStore.findMany.mockResolvedValue(
    photos.map((item) => ({
      ...item,
      Worker: null,
      User: { firstName: "Anna", lastName: "Vadītāja" },
      diaryRecord: null,
    })),
  );
  const response = await GET(
    new Request(`http://localhost/api/sites/${site.id}/photos?page=1`),
    {
      params: Promise.resolve({ siteId: site.id }),
    },
  );
  expect(response.status).toBe(200);
  expect(await response.json()).toEqual({
    photos: photos.map((item) => ({
      ...item,
      Date: item.Date.toISOString(),
      submittedBy: "Anna Vadītāja",
    })),
    totalCount: 5,
  });
});

it("counts the complete SB Stomme gallery by ISO addition week and pages within the requested week", async () => {
  mockPhotoContext.mockResolvedValue({
    flowModuleKey: "sbstomme-construction",
    photoStore: mockPhotoStore,
  });
  const weeks = [
    { start: "2027-01-04", year: 2027, week: 1, count: 4 },
    { start: "2026-12-14", year: 2026, week: 51, count: 34 },
    { start: "2026-12-07", year: 2026, week: 50, count: 8 },
  ];
  mockReadWeeks.mockResolvedValue(weeks);
  mockPhotoStore.findMany.mockResolvedValue([
    {
      ...photo,
      Worker: null,
      User: { firstName: "Anna", lastName: "Vadītāja" },
      diaryRecord: null,
    },
  ]);
  const response = await GET(
    new Request(
      `http://localhost/api/sites/${site.id}/photos?page=2&groupBy=week&week=2026-12-14`,
    ),
    {
      params: Promise.resolve({ siteId: site.id }),
    },
  );
  expect(response.status).toBe(200);
  expect(await response.json()).toEqual({
    photos: [{ ...photo, submittedBy: "Anna Vadītāja" }],
    totalCount: 46,
    weeks,
    activeWeek: "2026-12-14",
    page: 2,
  });
  expect(mockReadWeeks).toHaveBeenCalledTimes(1);
  const [sql, ...parameters] = mockReadWeeks.mock.calls[0];
  expect(sql.join(" ")).toContain('"createdAt"');
  expect(parameters).toEqual(
    expect.arrayContaining([site.id, site.organizationId]),
  );
  expect(mockPhotoStore.count).not.toHaveBeenCalled();
  expect(mockPhotoStore.findMany).toHaveBeenCalledWith(
    expect.objectContaining({
      skip: 30,
      take: 30,
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      where: expect.objectContaining({
        siteId: site.id,
        createdAt: {
          gte: new Date("2026-12-13T23:00:00Z"),
          lt: new Date("2026-12-20T23:00:00Z"),
        },
      }),
    }),
  );
});

it("reads only the requested week's count and page when the client already has the week summaries", async () => {
  mockPhotoContext.mockResolvedValue({
    flowModuleKey: "sbstomme-construction",
    photoStore: mockPhotoStore,
  });
  mockPhotoStore.count.mockResolvedValue(34);
  mockPhotoStore.findMany.mockResolvedValue([
    { ...photo, Worker: null, User: null, diaryRecord: null },
  ]);
  const response = await GET(
    new Request(
      `http://localhost/api/sites/${site.id}/photos?page=2&groupBy=week&week=2026-12-14&includeWeeks=0`,
    ),
    {
      params: Promise.resolve({ siteId: site.id }),
    },
  );
  expect(response.status).toBe(200);
  expect(await response.json()).toEqual({
    photos: [{ ...photo, submittedBy: null }],
    weekCount: 34,
    activeWeek: "2026-12-14",
    page: 2,
  });
  expect(mockReadWeeks).not.toHaveBeenCalled();
  const where = expect.objectContaining({
    siteId: site.id,
    OR: [{ organizationId: site.organizationId }, { organizationId: null }],
    createdAt: {
      gte: new Date("2026-12-13T23:00:00Z"),
      lt: new Date("2026-12-20T23:00:00Z"),
    },
  });
  expect(mockPhotoStore.count).toHaveBeenCalledWith({ where });
  expect(mockPhotoStore.findMany).toHaveBeenCalledWith(
    expect.objectContaining({ where, skip: 30, take: 30 }),
  );
});

it("reports an empty requested week without loading a page or aggregating the other weeks", async () => {
  mockPhotoContext.mockResolvedValue({
    flowModuleKey: "sbstomme-construction",
    photoStore: mockPhotoStore,
  });
  mockPhotoStore.count.mockResolvedValue(0);
  const response = await GET(
    new Request(
      `http://localhost/api/sites/${site.id}/photos?groupBy=week&week=2026-12-14&includeWeeks=0`,
    ),
    {
      params: Promise.resolve({ siteId: site.id }),
    },
  );
  expect(await response.json()).toEqual({
    photos: [],
    weekCount: 0,
    activeWeek: null,
    page: 1,
  });
  expect(mockReadWeeks).not.toHaveBeenCalled();
  expect(mockPhotoStore.findMany).not.toHaveBeenCalled();
});

it("falls back to the full overview when the requested week is not a valid Monday", async () => {
  mockPhotoContext.mockResolvedValue({
    flowModuleKey: "sbstomme-construction",
    photoStore: mockPhotoStore,
  });
  mockReadWeeks.mockResolvedValue([
    { start: "2026-12-14", year: 2026, week: 51, count: 1 },
  ]);
  mockPhotoStore.findMany.mockResolvedValue([]);
  const response = await GET(
    new Request(
      `http://localhost/api/sites/${site.id}/photos?groupBy=week&week=2026-12-15&includeWeeks=0`,
    ),
    {
      params: Promise.resolve({ siteId: site.id }),
    },
  );
  expect(await response.json()).toMatchObject({
    activeWeek: "2026-12-14",
    totalCount: 1,
  });
  expect(mockReadWeeks).toHaveBeenCalledTimes(1);
  expect(mockPhotoStore.count).not.toHaveBeenCalled();
});

it("selects the newest available week after a week is removed, with a bounded page", async () => {
  mockPhotoContext.mockResolvedValue({
    flowModuleKey: "sbstomme-construction",
    photoStore: mockPhotoStore,
  });
  mockReadWeeks.mockResolvedValue([
    { start: "2026-12-28", year: 2026, week: 53, count: 2 },
  ]);
  mockPhotoStore.findMany.mockResolvedValue([]);
  const response = await GET(
    new Request(
      `http://localhost/api/sites/${site.id}/photos?page=8&groupBy=week&week=2026-12-21`,
    ),
    {
      params: Promise.resolve({ siteId: site.id }),
    },
  );
  expect(await response.json()).toMatchObject({
    activeWeek: "2026-12-28",
    page: 1,
    totalCount: 2,
  });
  expect(mockPhotoStore.findMany).toHaveBeenCalledWith(
    expect.objectContaining({
      skip: 0,
      where: expect.objectContaining({
        createdAt: {
          gte: new Date("2026-12-27T23:00:00Z"),
          lt: new Date("2027-01-03T23:00:00Z"),
        },
      }),
    }),
  );
});

it("keeps ISO week boundaries in Stockholm time across the daylight-saving change", async () => {
  mockPhotoContext.mockResolvedValue({
    flowModuleKey: "sbstomme-construction",
    photoStore: mockPhotoStore,
  });
  mockReadWeeks.mockResolvedValue([
    { start: "2026-03-23", year: 2026, week: 13, count: 1 },
  ]);
  mockPhotoStore.findMany.mockResolvedValue([]);
  const response = await GET(
    new Request(`http://localhost/api/sites/${site.id}/photos?groupBy=week`),
    {
      params: Promise.resolve({ siteId: site.id }),
    },
  );
  expect(response.status).toBe(200);
  expect(mockPhotoStore.findMany).toHaveBeenCalledWith(
    expect.objectContaining({
      where: expect.objectContaining({
        createdAt: {
          gte: new Date("2026-03-22T23:00:00Z"),
          lt: new Date("2026-03-29T22:00:00Z"),
        },
      }),
    }),
  );
});

it("returns an empty grouped gallery without fetching a photo page", async () => {
  mockPhotoContext.mockResolvedValue({
    flowModuleKey: "sbstomme-construction",
    photoStore: mockPhotoStore,
  });
  mockReadWeeks.mockResolvedValue([]);
  const response = await GET(
    new Request(`http://localhost/api/sites/${site.id}/photos?groupBy=week`),
    {
      params: Promise.resolve({ siteId: site.id }),
    },
  );
  expect(await response.json()).toEqual({
    photos: [],
    totalCount: 0,
    weeks: [],
    activeWeek: null,
    page: 1,
  });
  expect(mockPhotoStore.findMany).not.toHaveBeenCalled();
});

it("keeps the existing gallery query and response for other project flows", async () => {
  mockPhotoContext.mockResolvedValue({
    flowModuleKey: "default-construction",
    photoStore: mockPhotoStore,
  });
  mockPhotoStore.findMany.mockResolvedValue([photo]);

  const result = await readPage();

  expect(await result.json()).toEqual({ photos: [photo], totalCount: 34 });
  expect(mockPhotoStore.findMany.mock.calls[0][0].select).not.toHaveProperty(
    "Worker",
  );
  expect(mockReadWeeks).not.toHaveBeenCalled();
});
