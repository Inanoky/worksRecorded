/** @jest-environment node */
import { GET } from "./route";

const mockPhotoStore = { findMany: jest.fn(), count: jest.fn() };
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
});
