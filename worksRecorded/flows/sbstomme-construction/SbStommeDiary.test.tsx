import { fireEvent, render, screen, within } from "@testing-library/react";
import { getSbStommeDiary } from "@/server/actions/sbstomme-diary";
import type { DiarySnapshot } from "./diary-analysis";
import { SbStommeDiary } from "./SbStommeDiary";

jest.mock("@/server/actions/sbstomme-diary", () => ({
  getSbStommeDiary: jest.fn(),
}));
jest.mock("./SbStommeAccess", () => ({
  SbStommeAccess: () => <h2>Projekta piekļuve</h2>,
}));

const snapshot: DiarySnapshot = {
  projectName: "Testa projekts",
  tasks: [
    {
      id: "task",
      code: "01",
      name: "Veidņu montāža",
      unit: "gab",
      plannedQuantity: 20,
      hoursPerUnit: 2,
    },
  ],
  entries: [
    {
      id: "live",
      number: 123,
      date: "2026-12-14",
      work: "Veidņu montāža",
      taskId: "task",
      location: "1. stāvs",
      workerName: "Jānis Testa",
      crewCount: null,
      minutes: 150,
      quantity: 2,
      unit: "gab",
      status: "approved",
      sharedQuantity: false,
    },
    {
      id: "historic",
      number: 124,
      date: "2026-12-13",
      work: "Cits darbs",
      taskId: null,
      location: "2. stāvs",
      workerName: null,
      crewCount: 3,
      minutes: 600,
      quantity: null,
      unit: null,
      status: "historical",
      sharedQuantity: false,
    },
  ],
};

beforeEach(() => {
  jest.clearAllMocks();
  jest.mocked(getSbStommeDiary).mockResolvedValue({
    snapshot,
    canManageTeam: true,
  });
});

it("drills into one task, switches to the diary rows and still provides team access", async () => {
  render(<SbStommeDiary siteId="pilot" />);
  const task = await screen.findByRole("button", { name: /Veidņu montāža/ });
  expect(screen.getByText("2 h 30 min / 4 h")).toBeInTheDocument();
  fireEvent.click(task);
  expect(task).toHaveAttribute("aria-expanded", "true");
  expect(screen.getByText("Jānis Testa")).toBeInTheDocument();
  expect(screen.queryByText("Cits darbs")).toBeNull();

  fireEvent.click(screen.getByRole("button", { name: "Ieraksti" }));
  fireEvent.change(screen.getByLabelText("Forma 2 pozīcija"), {
    target: { value: "unlinked" },
  });
  const entries = screen.getByRole("table");
  expect(within(entries).getByText("Cits darbs")).toBeInTheDocument();
  expect(within(entries).getByText("10 h")).toBeInTheDocument();
  expect(within(entries).getByText("Vēsturisks")).toBeInTheDocument();
  expect(within(entries).queryByText("Jānis Testa")).toBeNull();

  fireEvent.click(screen.getByRole("button", { name: "Komanda" }));
  expect(
    screen.getByRole("heading", { name: "Projekta piekļuve" }),
  ).toBeInTheDocument();
});

it("uses the chosen period for both displayed rows and the summary", async () => {
  render(<SbStommeDiary siteId="pilot" initialView="entries" />);
  expect(await screen.findByText("Jānis Testa")).toBeInTheDocument();
  fireEvent.change(screen.getByLabelText("Līdz datumam"), {
    target: { value: "2026-12-13" },
  });
  expect(screen.queryByText("Jānis Testa")).toBeNull();
  expect(screen.getByText("Cits darbs")).toBeInTheDocument();
  expect(screen.queryByText("2 h 30 min")).toBeNull();
});

it("renders the preview snapshot with journal views and leaves the live actions untouched", () => {
  render(<SbStommeDiary siteId="pilot" previewSnapshot={snapshot} />);
  expect(screen.getByText(snapshot.projectName)).toBeInTheDocument();
  expect(screen.getByRole("button", { name: /Veidņu montāža/ })).toBeVisible();
  expect(screen.queryByRole("button", { name: "Komanda" })).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Ieraksti" }));
  expect(screen.getByText("Cits darbs")).toBeInTheDocument();
  expect(getSbStommeDiary).not.toHaveBeenCalled();
});

it("opens the standard diary from the secondary menu", async () => {
  render(<SbStommeDiary siteId="pilot" />);
  await screen.findByText(snapshot.projectName);
  expect(
    screen.queryByRole("menuitem", { name: "Standarta būvdarbu žurnāls" }),
  ).toBeNull();
  fireEvent.keyDown(screen.getByRole("button", { name: "Vairāk" }), {
    key: "Enter",
  });
  expect(
    screen.getByRole("menuitem", { name: "Standarta būvdarbu žurnāls" }),
  ).toHaveAttribute("href", "/dashboard/sites/pilot/legacy-diary");
  expect(
    screen.queryByRole("menuitem", { name: "Beigt priekšskatījumu" }),
  ).toBeNull();
});

it("shows the same task and entry views for a project outside the WhatsApp pilot", async () => {
  jest.mocked(getSbStommeDiary).mockResolvedValueOnce({
    snapshot,
    canManageTeam: false,
  });
  render(<SbStommeDiary siteId="another-project" />);

  expect(await screen.findByText(snapshot.projectName)).toBeVisible();
  expect(screen.getByRole("button", { name: "Pa darbiem" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  expect(screen.getByRole("button", { name: "Ieraksti" })).toBeVisible();
  expect(screen.queryByRole("button", { name: "Komanda" })).toBeNull();
  expect(getSbStommeDiary).toHaveBeenCalledWith("another-project");
});
