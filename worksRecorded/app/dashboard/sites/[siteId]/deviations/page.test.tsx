import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { SbStommeProjectCacheProvider } from "@/flows/sbstomme-construction/SbStommeProjectCache";
import {
  getSbStommeDeviationPage,
  getSbStommeDeviationRevision,
  resolveSbStommeDeviation,
  updateSbStommeDeviationSettings,
} from "@/server/actions/sbstomme-deviations";
import SbStommeDeviationsPage from "./page";

let mockSearchParams = new URLSearchParams();
const mockGetWorkspaceAccess = jest.fn();
const mockAggregate = jest.fn();
const mockCount = jest.fn();
const mockFindReports = jest.fn();
const mockSettings = jest.fn();

jest.mock("next/navigation", () => ({
  useSearchParams: () => mockSearchParams,
  notFound: () => {
    throw new Error("not found");
  },
}));
jest.mock("next/cache", () => ({ revalidatePath: jest.fn() }));
jest.mock("@/lib/utils/requireUser", () => ({ requireUser: jest.fn() }));
jest.mock("@/server/actions/sbstomme-deviations", () => ({
  ...jest.requireActual("@/server/actions/sbstomme-deviations"),
  resolveSbStommeDeviation: jest.fn(),
  updateSbStommeDeviationSettings: jest.fn(),
}));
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
    site: { findUnique: (...args: unknown[]) => mockSettings(...args) },
  },
}));

const scope = { siteId: "myorg-project", organizationId: "myorg" };
const existing = {
  id: "report-1",
  number: 1,
  createdAt: new Date("2026-12-17T08:00:00Z"),
  description: "Bojāta paneļa mala",
  estimatedCost: null,
  reportedBy: "Jānis",
  currency: "SEK",
  projectAddress: null,
  proposedFix: "Salabot",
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

async function renderPage(status?: string) {
  mockSearchParams = new URLSearchParams(status ? { status } : {});
  return SbStommeDeviationsPage({
    params: Promise.resolve({ siteId: scope.siteId }),
    searchParams: Promise.resolve({ status }),
  });
}

beforeEach(() => {
  jest.resetAllMocks();
  mockSearchParams = new URLSearchParams();
  mockGetWorkspaceAccess.mockResolvedValue({
    organizationId: scope.organizationId,
    flowModuleKey: "sbstomme-construction",
    name: "MyOrg projekts",
  });
  mockAggregate.mockResolvedValue(initialSummary);
  mockCount.mockResolvedValue(1);
  mockFindReports.mockResolvedValue([existing]);
  mockSettings.mockResolvedValue({
    sbStommeDeviationAddress: "Adrese A",
    sbStommeDeviationCurrency: "SEK",
  });
});

it("refreshes the cached page on open when a new WhatsApp deviation has arrived", async () => {
  const page = await renderPage("open");
  const { rerender } = render(
    <SbStommeProjectCacheProvider>{page}</SbStommeProjectCacheProvider>,
  );
  expect(await screen.findByText("Kopā 1")).toBeVisible();
  rerender(<SbStommeProjectCacheProvider>{null}</SbStommeProjectCacheProvider>);

  mockAggregate.mockResolvedValue(nextSummary);
  mockCount.mockResolvedValue(2);
  mockFindReports.mockResolvedValue([newReport, existing]);
  rerender(
    <SbStommeProjectCacheProvider>
      {await renderPage("open")}
    </SbStommeProjectCacheProvider>,
  );

  expect(screen.getByText("Kopā 1")).toBeVisible();
  expect(await screen.findByText("Kopā 2")).toBeVisible();
  expect(mockAggregate).toHaveBeenLastCalledWith(
    expect.objectContaining({ where: scope }),
  );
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

it("checks the register on cached open and keeps the rendered list when it is current", async () => {
  const { rerender } = render(
    <SbStommeProjectCacheProvider>
      {await renderPage()}
    </SbStommeProjectCacheProvider>,
  );
  expect(await screen.findByText("Kopā 1")).toBeVisible();
  expect(mockAggregate).toHaveBeenCalledTimes(1);
  rerender(<SbStommeProjectCacheProvider>{null}</SbStommeProjectCacheProvider>);
  rerender(
    <SbStommeProjectCacheProvider>
      {await renderPage()}
    </SbStommeProjectCacheProvider>,
  );
  expect(screen.getByText("Kopā 1")).toBeVisible();
  await waitFor(() => expect(mockAggregate).toHaveBeenCalledTimes(2));
  expect(mockFindReports).toHaveBeenCalledTimes(1);
});

it("updates statuses after the browser restores the page from history", async () => {
  render(await renderPage());
  await screen.findByText("Atvērts");
  mockAggregate.mockResolvedValue({
    ...initialSummary,
    _count: { _all: 1, resolvedAt: 1 },
  });
  mockFindReports.mockResolvedValue([{ ...existing, resolvedAt: new Date() }]);
  fireEvent(window, new PageTransitionEvent("pageshow", { persisted: true }));
  expect(await screen.findByText("Atrisināts")).toBeVisible();
  expect(mockFindReports).toHaveBeenCalledTimes(2);
});

it("refreshes the current register after resolving a deviation", async () => {
  mockGetWorkspaceAccess.mockResolvedValue({
    organizationId: scope.organizationId,
    flowModuleKey: "sbstomme-construction",
    sbStommeRole: "foreman",
    name: "MyOrg projekts",
  });
  jest.mocked(resolveSbStommeDeviation).mockImplementationOnce(async () => {
    mockAggregate.mockResolvedValue({
      ...initialSummary,
      _count: { _all: 1, resolvedAt: 1 },
    });
    mockFindReports.mockResolvedValue([
      { ...existing, resolvedAt: new Date() },
    ]);
  });
  render(await renderPage());
  fireEvent.click(
    await screen.findByText(existing.description, { selector: "summary span" }),
  );
  const form = screen
    .getByRole("button", { name: "Atzīmēt kā atrisinātu" })
    .closest("form");
  expect(form).not.toBeNull();
  await act(async () => {
    if (form) fireEvent.submit(form);
  });
  expect(resolveSbStommeDeviation).toHaveBeenCalledWith(
    scope.siteId,
    existing.id,
  );
  expect(await screen.findByText("Atrisināts")).toBeVisible();
  expect(mockFindReports).toHaveBeenCalledTimes(2);
});

it("revalidates cached filters after changing report settings, even when the report revision is unchanged", async () => {
  mockGetWorkspaceAccess.mockResolvedValue({
    organizationId: scope.organizationId,
    flowModuleKey: "sbstomme-construction",
    sbStommeRole: "project_manager",
    name: "MyOrg projekts",
  });
  const { rerender } = render(
    <SbStommeProjectCacheProvider>
      {await renderPage()}
    </SbStommeProjectCacheProvider>,
  );
  expect(await screen.findByText("Kopā 1")).toBeVisible();
  rerender(
    <SbStommeProjectCacheProvider>
      {await renderPage("open")}
    </SbStommeProjectCacheProvider>,
  );
  fireEvent.click(await screen.findByText("Ziņojuma iestatījumi"));
  jest
    .mocked(updateSbStommeDeviationSettings)
    .mockImplementationOnce(async () => {
      mockSettings.mockResolvedValue({
        sbStommeDeviationAddress: "Adrese B",
        sbStommeDeviationCurrency: "EUR",
      });
    });
  fireEvent.change(
    screen.getByLabelText("Projekta adrese", { selector: "input" }),
    { target: { value: "Adrese B" } },
  );
  const form = screen
    .getByRole("button", { name: "Saglabāt iestatījumus" })
    .closest("form");
  expect(form).not.toBeNull();
  await act(async () => {
    if (form) fireEvent.submit(form);
  });
  expect(await screen.findByDisplayValue("EUR")).toBeVisible();
  rerender(
    <SbStommeProjectCacheProvider>
      {await renderPage()}
    </SbStommeProjectCacheProvider>,
  );
  fireEvent.click(screen.getByText("Ziņojuma iestatījumi"));
  expect(await screen.findByDisplayValue("Adrese B")).toBeVisible();
  expect(mockFindReports).toHaveBeenCalledTimes(4);
});

it("uses the SB Stomme project access guard on background requests", async () => {
  mockGetWorkspaceAccess.mockResolvedValue({
    organizationId: scope.organizationId,
    flowModuleKey: "default-construction",
  });

  await expect(getSbStommeDeviationRevision(scope.siteId)).rejects.toThrow(
    "not found",
  );
  await expect(getSbStommeDeviationPage(scope.siteId, {})).rejects.toThrow(
    "not found",
  );
  expect(mockAggregate).not.toHaveBeenCalled();
  expect(mockFindReports).not.toHaveBeenCalled();
});

it("opens a deviation attachment at the selected image and browses the report photos", async () => {
  const photos = [
    "https://utfs.io/f/deviation-1",
    "https://utfs.io/f/deviation-2",
  ];
  mockFindReports.mockResolvedValue([{ ...existing, photos }, newReport]);
  render(await renderPage());
  fireEvent.click(
    await screen.findByText(existing.description, { selector: "summary span" }),
  );
  expect(screen.queryByRole("img")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Foto 2" }));
  const modal = within(screen.getByRole("dialog", { name: "Novirzes foto" }));
  expect(modal.getByRole("img")).toHaveAttribute("src", photos[1]);
  fireEvent.click(modal.getByRole("button", { name: "Iepriekšējais foto" }));
  expect(modal.getByRole("img")).toHaveAttribute("src", photos[0]);
  expect(mockFindReports).toHaveBeenCalledTimes(1);
});
