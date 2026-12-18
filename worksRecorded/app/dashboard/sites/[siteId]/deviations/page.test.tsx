import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { getSbStommeDeviationRevision } from "@/server/actions/sbstomme-deviations";
import SbStommeDeviationsPage from "./page";

const mockRefresh = jest.fn();
const mockRouter = { refresh: mockRefresh };
const mockGetWorkspaceAccess = jest.fn();
const mockAggregate = jest.fn();
const mockCount = jest.fn();
const mockFindReports = jest.fn();

jest.mock("next/navigation", () => ({
  useRouter: () => mockRouter,
  notFound: () => {
    throw new Error("not found");
  },
}));
jest.mock("next/cache", () => ({ revalidatePath: jest.fn() }));
jest.mock("@/lib/utils/requireUser", () => ({ requireUser: jest.fn() }));
jest.mock("@/components/projects/workspace-access", () => ({
  getWorkspaceAccess: (...args: unknown[]) => mockGetWorkspaceAccess(...args),
}));
jest.mock("@/lib/utils/db", () => ({
  prisma: {
    sbStommeDeviation: {
      aggregate: (...args: unknown[]) => mockAggregate(...args),
      count: (...args: unknown[]) => mockCount(...args),
      findMany: (...args: unknown[]) => mockFindReports(...args),
    },
    site: { findUnique: async () => ({}) },
  },
}));

const scope = { siteId: "myorg-project", organizationId: "myorg" };
const existing = {
  id: "report-1",
  number: 1,
  createdAt: new Date("2026-12-17T08:00:00Z"),
  description: "Bojāta paneļa mala",
  estimatedCost: null,
  photos: [],
  resolvedAt: null,
};
const newReport = {
  ...existing,
  id: "report-2",
  number: 2,
  description: "Plaisa sienā",
};
const initialSummary = {
  _count: { _all: 1, resolvedAt: 0 },
  _max: { number: 1 },
};
const nextSummary = {
  _count: { _all: 2, resolvedAt: 0 },
  _max: { number: 2 },
};

function renderPage(status?: string) {
  return SbStommeDeviationsPage({
    params: Promise.resolve({ siteId: scope.siteId }),
    searchParams: Promise.resolve({ status }),
  });
}

beforeEach(() => {
  jest.resetAllMocks();
  mockGetWorkspaceAccess.mockResolvedValue({
    organizationId: scope.organizationId,
    flowModuleKey: "sbstomme-construction",
    name: "MyOrg projekts",
  });
  mockAggregate.mockResolvedValue(initialSummary);
  mockCount.mockResolvedValue(1);
  mockFindReports.mockResolvedValue([existing]);
});

it("refreshes the saved page on open when a new WhatsApp deviation has arrived", async () => {
  const savedPage = await renderPage("open");
  mockAggregate.mockResolvedValue(nextSummary);
  mockCount.mockResolvedValue(2);
  mockFindReports.mockResolvedValue([newReport, existing]);

  const { rerender } = render(savedPage);

  expect(screen.getByText("Kopā 1")).toBeVisible();
  await waitFor(() => expect(mockRefresh).toHaveBeenCalledTimes(1));
  expect(mockAggregate).toHaveBeenLastCalledWith(
    expect.objectContaining({ where: scope }),
  );

  rerender(await renderPage("open"));
  expect(screen.getByText("Kopā 2")).toBeVisible();
  expect(screen.getByRole("link", { name: "Atvērtas" })).toHaveAttribute(
    "aria-current",
    "page",
  );
  expect(mockFindReports).toHaveBeenLastCalledWith(
    expect.objectContaining({
      where: { ...scope, resolvedAt: null },
      orderBy: [{ createdAt: "desc" }, { number: "desc" }],
    }),
  );
});

it("checks the register on open and keeps the rendered list when it is current", async () => {
  const page = await renderPage();

  await act(async () => render(page));

  expect(mockAggregate).toHaveBeenCalledTimes(2);
  expect(mockFindReports).toHaveBeenCalledTimes(1);
  expect(mockRefresh).not.toHaveBeenCalled();
});

it("updates statuses after the browser restores the page from history", async () => {
  const page = await renderPage();
  await act(async () => render(page));
  mockAggregate.mockResolvedValue({
    ...initialSummary,
    _count: { _all: 1, resolvedAt: 1 },
  });

  fireEvent(window, new PageTransitionEvent("pageshow", { persisted: true }));

  await waitFor(() => expect(mockRefresh).toHaveBeenCalledTimes(1));
});

it("uses the SB Stomme project access guard on the background request", async () => {
  mockGetWorkspaceAccess.mockResolvedValue({
    organizationId: scope.organizationId,
    flowModuleKey: "default-construction",
  });

  await expect(getSbStommeDeviationRevision(scope.siteId)).rejects.toThrow(
    "not found",
  );
  expect(mockAggregate).not.toHaveBeenCalled();
});

it("opens a deviation attachment at the selected image and browses the report photos", async () => {
  const photos = [
    "https://utfs.io/f/deviation-1",
    "https://utfs.io/f/deviation-2",
  ];
  mockFindReports.mockResolvedValue([{ ...existing, photos }, newReport]);
  const page = await renderPage();
  await act(async () => render(page));
  fireEvent.click(
    screen.getByText(existing.description, { selector: "summary span" }),
  );
  expect(screen.queryByRole("img")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Foto 2" }));
  const modal = within(screen.getByRole("dialog", { name: "Novirzes foto" }));
  expect(modal.getByRole("img")).toHaveAttribute("src", photos[1]);
  fireEvent.click(modal.getByRole("button", { name: "Iepriekšējais foto" }));
  expect(modal.getByRole("img")).toHaveAttribute("src", photos[0]);
  expect(mockFindReports).toHaveBeenCalledTimes(1);
});
