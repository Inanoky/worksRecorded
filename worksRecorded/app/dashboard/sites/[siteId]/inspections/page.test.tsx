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
  getSbStommeInspectionPage,
  reviewSbStommeInspection,
  setSbStommeInspectionWorkers,
} from "@/server/actions/sbstomme-inspections";
import SbStommeInspectionsPage from "./page";

const mockGetWorkspaceAccess = jest.fn();
const mockFindReports = jest.fn();
const mockCount = jest.fn();
const mockWorkers = jest.fn();
let mockSearchParams = new URLSearchParams();

jest.mock("next/navigation", () => ({
  useSearchParams: () => mockSearchParams,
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
    sbStommeInspection: {
      count: (...args: unknown[]) => mockCount(...args),
      findMany: (...args: unknown[]) => mockFindReports(...args),
    },
    sbStommeProjectMember: {
      findMany: (...args: unknown[]) => mockWorkers(...args),
    },
  },
}));
jest.mock("@/server/actions/sbstomme-inspections", () => ({
  ...jest.requireActual("@/server/actions/sbstomme-inspections"),
  reviewSbStommeInspection: jest.fn(),
  setSbStommeInspectionWorkers: jest.fn(),
}));

const scope = { siteId: "myorg-project", organizationId: "myorg" };
const week = "2026-12-14";
const owner = {
  organizationId: scope.organizationId,
  flowModuleKey: "sbstomme-construction",
  name: "Projekts",
};
const existing = {
  id: "inspection",
  number: 12,
  inspectionDate: new Date("2026-12-17T00:00:00Z"),
  updatedAt: new Date("2026-12-17T11:00:00Z"),
  supplier: "Piegādātājs A",
  submittedBy: "Anna Testa",
  problems: ["damage"],
  description: "Bojāta mala",
  approvedAt: null,
  photos: [],
};

function renderPage(
  query: Record<string, string> = { week },
  siteId = scope.siteId,
) {
  mockSearchParams = new URLSearchParams(query);
  return SbStommeInspectionsPage({
    params: Promise.resolve({ siteId }),
    searchParams: Promise.resolve(query),
  });
}

beforeEach(() => {
  jest.resetAllMocks();
  mockSearchParams = new URLSearchParams({ week });
  mockGetWorkspaceAccess.mockResolvedValue(owner);
  mockCount.mockResolvedValue(1);
  mockFindReports.mockResolvedValue([existing]);
  mockWorkers.mockResolvedValue([]);
});

afterEach(() => jest.restoreAllMocks());

it("restores a cached week immediately and refreshes it when the data becomes stale", async () => {
  const at = Date.now();
  jest.spyOn(Date, "now").mockReturnValue(at);
  const { rerender } = render(
    <SbStommeProjectCacheProvider>
      {await renderPage()}
    </SbStommeProjectCacheProvider>,
  );
  expect(await screen.findByText(existing.supplier)).toBeVisible();
  rerender(<SbStommeProjectCacheProvider>{null}</SbStommeProjectCacheProvider>);
  rerender(
    <SbStommeProjectCacheProvider>
      {await renderPage()}
    </SbStommeProjectCacheProvider>,
  );
  expect(screen.getByText(existing.supplier)).toBeVisible();
  await act(async () => {});
  expect(mockFindReports).toHaveBeenCalledTimes(1);

  rerender(<SbStommeProjectCacheProvider>{null}</SbStommeProjectCacheProvider>);
  jest.mocked(Date.now).mockReturnValue(at + 31_000);
  const fresh = Promise.withResolvers<(typeof existing)[]>();
  mockFindReports.mockReturnValueOnce(fresh.promise);
  rerender(
    <SbStommeProjectCacheProvider>
      {await renderPage()}
    </SbStommeProjectCacheProvider>,
  );
  expect(screen.getByText(existing.supplier)).toBeVisible();
  expect(
    screen.queryByRole("status", { name: "Ielādē pieņemšanas kontroli…" }),
  ).not.toBeInTheDocument();
  await waitFor(() => expect(mockFindReports).toHaveBeenCalledTimes(2));
  await act(async () =>
    fresh.resolve([{ ...existing, supplier: "Piegādātājs B" }]),
  );
  expect(await screen.findByText("Piegādātājs B")).toBeVisible();
  expect(mockWorkers).not.toHaveBeenCalled();
});

it("uses separate cached result sets for week, status, page and project", async () => {
  const { rerender } = render(
    <SbStommeProjectCacheProvider>
      {await renderPage()}
    </SbStommeProjectCacheProvider>,
  );
  await screen.findByText(existing.supplier);
  mockCount.mockResolvedValue(28);
  mockFindReports.mockResolvedValue([{ ...existing, supplier: "Otrā lapa" }]);
  rerender(
    <SbStommeProjectCacheProvider>
      {await renderPage({ week: "2026-12-21", status: "approved", page: "2" })}
    </SbStommeProjectCacheProvider>,
  );
  expect(screen.queryByText(existing.supplier)).not.toBeInTheDocument();
  expect(await screen.findByText("Otrā lapa")).toBeVisible();
  expect(mockFindReports).toHaveBeenLastCalledWith(
    expect.objectContaining({
      where: {
        ...scope,
        approvedAt: { not: null },
        inspectionDate: {
          gte: new Date("2026-12-21T00:00:00Z"),
          lt: new Date("2026-12-28T00:00:00Z"),
        },
      },
      skip: 25,
      take: 25,
    }),
  );
  rerender(
    <SbStommeProjectCacheProvider>
      {await renderPage()}
    </SbStommeProjectCacheProvider>,
  );
  expect(screen.getByText(existing.supplier)).toBeVisible();
  expect(mockFindReports).toHaveBeenCalledTimes(2);

  mockFindReports.mockResolvedValue([
    { ...existing, supplier: "Cits projekts" },
  ]);
  rerender(
    <SbStommeProjectCacheProvider>
      {await renderPage({ week }, "sibling-project")}
    </SbStommeProjectCacheProvider>,
  );
  expect(screen.queryByText(existing.supplier)).not.toBeInTheDocument();
  expect(await screen.findByText("Cits projekts")).toBeVisible();
  expect(mockFindReports).toHaveBeenLastCalledWith(
    expect.objectContaining({
      where: expect.objectContaining({
        siteId: "sibling-project",
        organizationId: scope.organizationId,
      }),
    }),
  );
});

it("reloads inspection data when a manager saves worker assignments", async () => {
  mockGetWorkspaceAccess.mockResolvedValue({
    ...owner,
    sbStommeRole: "project_manager",
  });
  const worker = {
    workerId: "worker-1",
    canSubmitInspection: false,
    worker: { name: "Anna", surname: "Testa", phone: "37112345678" },
  };
  mockWorkers.mockResolvedValue([worker]);
  jest.mocked(setSbStommeInspectionWorkers).mockImplementationOnce(async () => {
    mockWorkers.mockResolvedValue([{ ...worker, canSubmitInspection: true }]);
  });
  render(await renderPage());
  fireEvent.click(await screen.findByText("Norīkotie darbinieki (0/2)"));
  fireEvent.change(screen.getByLabelText("1. darbinieks"), {
    target: { value: worker.workerId },
  });
  const form = screen
    .getByRole("button", { name: "Saglabāt norīkojumu" })
    .closest("form");
  expect(form).not.toBeNull();
  await act(async () => {
    if (form) fireEvent.submit(form);
  });
  expect(setSbStommeInspectionWorkers).toHaveBeenCalledWith(
    scope.siteId,
    expect.any(FormData),
  );
  expect(await screen.findByText("Norīkotie darbinieki (1/2)")).toBeVisible();
  expect(mockFindReports).toHaveBeenCalledTimes(2);
});

it("passes the approval intent and record revision to the review action and refreshes the register", async () => {
  mockGetWorkspaceAccess.mockResolvedValue({
    ...owner,
    sbStommeRole: "foreman",
  });
  mockFindReports.mockResolvedValue([{ ...existing, problems: [] }]);
  render(await renderPage());
  fireEvent.click(await screen.findByText(existing.supplier));
  fireEvent.change(screen.getByLabelText("Piegādātājs"), {
    target: { value: "Piegādātājs B" },
  });
  mockFindReports.mockResolvedValue([
    {
      ...existing,
      supplier: "Piegādātājs B",
      problems: [],
      approvedAt: new Date(),
      updatedAt: new Date(),
    },
  ]);
  fireEvent.click(
    screen.getByRole("button", { name: "Saglabāt un apstiprināt" }),
  );
  await waitFor(() =>
    expect(reviewSbStommeInspection).toHaveBeenCalledTimes(1),
  );
  const [siteId, reportId, revision, reviewWeek, input] = jest.mocked(
    reviewSbStommeInspection,
  ).mock.calls[0];
  expect([siteId, reportId, revision, reviewWeek]).toEqual([
    scope.siteId,
    existing.id,
    existing.updatedAt.toISOString(),
    week,
  ]);
  expect(input.get("supplier")).toBe("Piegādātājs B");
  expect(input.get("intent")).toBe("approve");
  expect(await screen.findByText("Apstiprināta")).toBeVisible();
  expect(mockFindReports).toHaveBeenCalledTimes(2);
});

it("denies the inspection data action for a non-SB Stomme project", async () => {
  mockGetWorkspaceAccess.mockResolvedValue({
    ...owner,
    flowModuleKey: "default-construction",
  });
  await expect(
    getSbStommeInspectionPage(scope.siteId, { week }),
  ).rejects.toThrow("not found");
  expect(mockCount).not.toHaveBeenCalled();
  expect(mockFindReports).not.toHaveBeenCalled();
});

it("requires a project ID for inspection data and returns only phone eligibility for approved workers", async () => {
  await expect(getSbStommeInspectionPage("", { week })).rejects.toThrow(
    "not found",
  );
  expect(mockGetWorkspaceAccess).not.toHaveBeenCalled();
  mockGetWorkspaceAccess.mockResolvedValue({
    ...owner,
    sbStommeRole: "foreman",
  });
  mockWorkers.mockResolvedValue([
    {
      workerId: "worker",
      canSubmitInspection: false,
      worker: { name: "Anna", surname: "Testa", phone: "37112345678" },
    },
  ]);
  const result = await getSbStommeInspectionPage(scope.siteId, { week });
  expect(result.workers).toEqual([
    {
      workerId: "worker",
      canSubmitInspection: false,
      worker: { name: "Anna", surname: "Testa", hasPhone: true },
    },
  ]);
});

it("opens inspection photos within the register for a read-only owner", async () => {
  const photos = Array.from(
    { length: 10 },
    (_, index) => `https://utfs.io/f/inspection-${index + 1}`,
  );
  const report = { ...existing, photos };
  mockCount.mockResolvedValue(2);
  mockFindReports.mockResolvedValue([
    report,
    {
      ...report,
      id: "inspection-no-photos",
      supplier: "Piegādātājs B",
      number: 13,
      problems: [],
      photos: [],
    },
  ]);
  render(await renderPage());
  fireEvent.click(await screen.findByText(report.supplier));
  fireEvent.click(screen.getByText("Piegādātājs B"));
  expect(screen.getAllByRole("button", { name: /^Foto \d+$/ })).toHaveLength(
    10,
  );
  expect(screen.queryByRole("img")).toBeNull();

  fireEvent.click(screen.getByRole("button", { name: "Foto 10" }));
  const modal = within(screen.getByRole("dialog", { name: "Pārbaudes foto" }));
  expect(modal.getByRole("img")).toHaveAttribute("src", photos[9]);
  expect(modal.getByLabelText("Foto numurs")).toHaveTextContent("10 / 10");
  fireEvent.click(modal.getByRole("button", { name: "Iepriekšējais foto" }));
  expect(modal.getByRole("img")).toHaveAttribute("src", photos[8]);
  expect(mockFindReports).toHaveBeenCalledTimes(1);
});
