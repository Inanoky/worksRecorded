import { DEIVIDS_ORGANIZATION_ID } from "@/lib/client-flows/constants";
import { readSbStommeDiary } from "./diary-data";
import {
  getLocalSbStommePreviewHost,
  localSbStommePreviewCookieValue,
  readLocalSbStommeDiary,
} from "./local-preview";

const mockTx = {
  $executeRaw: jest.fn(),
  site: { findFirst: jest.fn() },
};
const mockTransaction = jest.fn();
const mockFindPreviewSite = jest.fn();
const mockGetHostHeader = jest.fn();
const mockGetCookie = jest.fn();
const mockRequireUser = jest.fn();

jest.mock("@/lib/utils/db", () => ({
  prisma: {
    $transaction: (...args: unknown[]) => mockTransaction(...args),
    site: { findFirst: (...args: unknown[]) => mockFindPreviewSite(...args) },
  },
}));
jest.mock("./diary-data", () => ({ readSbStommeDiary: jest.fn() }));
jest.mock("@/lib/utils/requireUser", () => ({
  requireUser: () => mockRequireUser(),
}));
jest.mock("next/headers", () => ({
  headers: () => ({ get: mockGetHostHeader }),
  cookies: () => ({ get: mockGetCookie }),
}));

const originalEnv = process.env;
const request = { host: "localhost:3000", siteId: "test-site", userId: "user" };

beforeEach(() => {
  process.env = { ...originalEnv, NODE_ENV: "development" };
  jest.resetAllMocks();
  mockTransaction.mockImplementation((fn) => fn(mockTx));
});

afterEach(() => {
  process.env = originalEnv;
});

it("allows only a local development host before opening a database connection", async () => {
  await expect(
    readLocalSbStommeDiary({ ...request, host: "www.worksrecorded.com" }),
  ).resolves.toBeNull();
  process.env = { ...originalEnv, NODE_ENV: "production" };
  await expect(readLocalSbStommeDiary(request)).resolves.toBeNull();
  expect(mockTransaction).not.toHaveBeenCalled();
});

it("loads an active Deivids member's project in a read-only transaction", async () => {
  const site = { id: request.siteId, name: "Pilot", siteDiaryRecordsMap: null };
  mockTx.site.findFirst.mockResolvedValue(site);
  jest
    .mocked(readSbStommeDiary)
    .mockResolvedValue({ projectName: "Pilot", tasks: [], entries: [] });

  await expect(readLocalSbStommeDiary(request)).resolves.toMatchObject({
    projectName: "Pilot",
  });
  expect(mockTx.$executeRaw.mock.calls[0][0][0]).toBe(
    "SET TRANSACTION READ ONLY",
  );
  expect(mockTx.site.findFirst).toHaveBeenCalledWith({
    where: {
      id: request.siteId,
      organizationId: DEIVIDS_ORGANIZATION_ID,
      organization: {
        users: { some: { id: request.userId, status: "active" } },
      },
    },
    select: { id: true, name: true, siteDiaryRecordsMap: true },
  });
  expect(readSbStommeDiary).toHaveBeenCalledWith(mockTx, {
    ...site,
    organizationId: DEIVIDS_ORGANIZATION_ID,
  });
});

it("reads no diary records when the project lookup denies access", async () => {
  mockTx.site.findFirst.mockResolvedValue(null);
  await expect(readLocalSbStommeDiary(request)).resolves.toBeNull();
  expect(readSbStommeDiary).not.toHaveBeenCalled();
});

it("previews any accessible project in the selected organization for the signed-in user", async () => {
  const { siteId, userId, host } = request;
  const workspace = { siteId, userId, organizationId: DEIVIDS_ORGANIZATION_ID };
  mockGetHostHeader.mockReturnValue(host);
  mockGetCookie.mockReturnValue({
    value: localSbStommePreviewCookieValue(userId),
  });
  mockFindPreviewSite.mockResolvedValue({ id: siteId });

  await expect(
    getLocalSbStommePreviewHost({ ...workspace, userId: "another-user" }),
  ).resolves.toBeNull();
  await expect(
    getLocalSbStommePreviewHost({
      ...workspace,
      organizationId: "another-org",
    }),
  ).resolves.toBeNull();
  expect(mockFindPreviewSite).not.toHaveBeenCalled();

  await expect(getLocalSbStommePreviewHost(workspace)).resolves.toBe(host);
  const secondSite = { ...workspace, siteId: "another-site" };
  await expect(getLocalSbStommePreviewHost(secondSite)).resolves.toBe(host);
  expect(mockFindPreviewSite).toHaveBeenLastCalledWith({
    where: {
      id: secondSite.siteId,
      organizationId: DEIVIDS_ORGANIZATION_ID,
      organization: { users: { some: { id: userId, status: "active" } } },
    },
    select: { id: true },
  });
  const project = { siteId, organizationId: workspace.organizationId };
  mockRequireUser.mockResolvedValue({ id: "another-user" });
  await expect(getLocalSbStommePreviewHost(project)).resolves.toBeNull();
  mockRequireUser.mockResolvedValue({ id: userId });
  await expect(getLocalSbStommePreviewHost({ ...project })).resolves.toBe(host);

  mockFindPreviewSite.mockResolvedValue(null);
  await expect(
    getLocalSbStommePreviewHost({ ...workspace }),
  ).resolves.toBeNull();
});
