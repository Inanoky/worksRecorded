import { fireEvent, render, screen, within } from "@testing-library/react";
import SbStommeInspectionsPage from "./page";

const mockGetWorkspaceAccess = jest.fn();
const mockFindReports = jest.fn();

jest.mock("next/navigation", () => ({
  notFound: () => {
    throw new Error("not found");
  },
}));
jest.mock("@/components/projects/workspace-access", () => ({
  getWorkspaceAccess: (...args: unknown[]) => mockGetWorkspaceAccess(...args),
}));
jest.mock("@/lib/utils/db", () => ({
  prisma: {
    sbStommeInspection: {
      count: async () => 2,
      findMany: (...args: unknown[]) => mockFindReports(...args),
    },
  },
}));
jest.mock("@/server/actions/sbstomme-inspections", () => ({
  reviewSbStommeInspection: jest.fn(),
  setSbStommeInspectionWorkers: jest.fn(),
}));

it("opens inspection photos within the register for a read-only owner", async () => {
  const photos = Array.from(
    { length: 10 },
    (_, index) => `https://utfs.io/f/inspection-${index + 1}`,
  );
  const report = {
    id: "inspection",
    number: 12,
    inspectionDate: new Date("2026-12-17T00:00:00Z"),
    supplier: "Piegādātājs A",
    submittedBy: "Anna Testa",
    problems: ["damage"],
    description: "Bojāta mala",
    approvedAt: null,
    photos,
  };
  mockGetWorkspaceAccess.mockResolvedValue({
    organizationId: "myorg",
    flowModuleKey: "sbstomme-construction",
    name: "Projekts",
  });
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
  render(
    await SbStommeInspectionsPage({
      params: Promise.resolve({ siteId: "myorg-project" }),
      searchParams: Promise.resolve({ week: "2026-12-17" }),
    }),
  );
  fireEvent.click(screen.getByText(report.supplier));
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
