import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { saveSbStommeForma2AdditionalWork } from "@/flows/default-construction/backend/forma2-analytics-actions";
import { FORMA2_CHANGED } from "@/flows/default-construction/frontend/forma2-client-refresh";
import {
  approveSbStommeDiaryEntry,
  getSbStommeDiary,
  getSbStommeDiaryEditor,
  getSbStommeDiaryWeather,
  pollSbStommeDiary,
  saveSbStommeDiaryEntry,
} from "@/server/actions/sbstomme-diary";
import type { DiarySnapshot } from "./diary-analysis";
import { SbStommeDiary } from "./SbStommeDiary";
import { SbStommeProjectCacheProvider } from "./SbStommeProjectCache";

jest.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: jest.fn() }),
}));
jest.mock("@/flows/default-construction/backend/forma2-analytics-actions", () => ({
  saveSbStommeForma2AdditionalWork: jest.fn(),
}));
jest.mock("@/server/actions/sbstomme-diary", () => ({
  approveSbStommeDiaryEntry: jest.fn(),
  getSbStommeDiary: jest.fn(),
  getSbStommeDiaryEditor: jest.fn(),
  getSbStommeDiaryWeather: jest.fn(),
  pollSbStommeDiary: jest.fn(),
  saveSbStommeDiaryEntry: jest.fn(),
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

const snapshotWithNewReport: DiarySnapshot = {
  ...snapshot,
  entries: [
    {
      ...snapshot.entries[0],
      id: "new-whatsapp-report",
      number: 125,
      workerName: "Anna Testa",
      status: "pending",
    },
    ...snapshot.entries,
  ],
};

beforeEach(() => {
  jest.clearAllMocks();
  jest.mocked(getSbStommeDiary).mockResolvedValue({
    snapshot,
    canManageTeam: true,
  });
  jest.mocked(pollSbStommeDiary).mockResolvedValue(null);
});

it("shows the worker's saved changes in the journal", async () => {
  const at = "2026-12-15T12:00:00.000Z";
  jest.mocked(getSbStommeDiary).mockResolvedValueOnce({
    snapshot: {
      ...snapshot,
      entries: [
        {
          ...snapshot.entries[0],
          editedAt: at,
          editHistory: [
            {
              at,
              actor: { kind: "worker", id: "worker" },
              changes: [{ field: "quantity", before: "1 gab", after: "2 gab" }],
            },
          ],
        },
        snapshot.entries[1],
      ],
    },
    canManageTeam: true,
  });
  render(<SbStommeDiary siteId="pilot" />);
  fireEvent.click(await screen.findByRole("button", { name: "Ieraksti" }));
  const row = await screen.findByRole("row", { name: /Jānis Testa/ });
  fireEvent.click(within(row).getByText(/Labots/));
  expect(within(row).getByText("Apjoms 1 gab → 2 gab")).toBeInTheDocument();
});

it.each(["entries", "tasks"] as const)(
  "opens the selected report photo inside the %s report view",
  async (initialView) => {
    const photos = ["https://utfs.io/f/first", "https://utfs.io/f/second"];
    jest.mocked(getSbStommeDiary).mockResolvedValueOnce({
      snapshot: {
        ...snapshot,
        entries: [
          { ...snapshot.entries[0], photoUrls: photos },
          snapshot.entries[1],
        ],
      },
      canManageTeam: true,
    });
    render(
      <SbStommeDiary siteId="reports-with-photos" initialView={initialView} />,
    );
    if (initialView === "tasks") {
      fireEvent.click(
        await screen.findByRole("button", { name: /Veidņu montāža/ }),
      );
    }
    const row = within(await screen.findByRole("row", { name: /Jānis Testa/ }));
    fireEvent.click(row.getByRole("button", { name: "Foto 2" }));
    const modal = within(screen.getByRole("dialog", { name: "Ziņojuma foto" }));
    expect(modal.getByRole("img")).toHaveAttribute("src", photos[1]);
    fireEvent.click(modal.getByRole("button", { name: "Iepriekšējais foto" }));
    expect(modal.getByRole("img")).toHaveAttribute("src", photos[0]);
  },
);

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

it("creates an additional position from the SB Stomme diary and refreshes the cached tasks", async () => {
  const task = {
    id: "extra",
    code: "PD-1",
    name: "Papildu darbs",
    unit: "gab",
    plannedQuantity: null,
    hoursPerUnit: null,
  };
  jest.mocked(saveSbStommeForma2AdditionalWork).mockImplementation(async () => {
    jest.mocked(getSbStommeDiary).mockResolvedValue({
      snapshot: { ...snapshot, tasks: [...snapshot.tasks, task] },
      canManageTeam: true,
    });
    return {} as never;
  });
  render(
    <SbStommeProjectCacheProvider>
      <SbStommeDiary siteId="pilot" role="foreman" />
    </SbStommeProjectCacheProvider>,
  );
  fireEvent.click(
    await screen.findByRole("button", { name: "Pievienot papildu darbu" }),
  );
  const dialog = within(
    screen.getByRole("dialog", { name: "Pievienot papildu darbu" }),
  );
  fireEvent.change(dialog.getByLabelText("Darba nosaukums"), {
    target: { value: task.name },
  });
  fireEvent.change(dialog.getByLabelText("Mērvienība"), {
    target: { value: task.unit },
  });
  fireEvent.click(dialog.getByRole("button", { name: "Saglabāt" }));
  expect(
    await screen.findByRole("button", { name: /Papildu darbs/ }),
  ).toBeVisible();
  expect(getSbStommeDiary).toHaveBeenCalledTimes(2);
});

it("refreshes entries from the table header and keeps the selected filter", async () => {
  render(<SbStommeDiary siteId="pilot" initialView="entries" />);
  await screen.findByText("Jānis Testa");
  fireEvent.change(screen.getByLabelText("Forma 2 pozīcija"), {
    target: { value: "task" },
  });
  const heading = screen.getByRole("heading", { name: /Darbu ieraksti/ });
  if (!heading.parentElement) throw new Error("Missing diary table header");
  const header = within(heading.parentElement);
  expect(header.getByRole("button", { name: "Jauns ieraksts" })).toBeVisible();
  const refresh = header.getByRole("button", { name: "Atjaunot ierakstus" });
  let release = (_value: Awaited<ReturnType<typeof getSbStommeDiary>>) => {};
  jest.mocked(getSbStommeDiary).mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        release = resolve;
      }),
  );
  fireEvent.click(refresh);
  await waitFor(() => expect(getSbStommeDiary).toHaveBeenCalledTimes(2));
  expect(refresh).toBeDisabled();
  expect(screen.getByText("Jānis Testa")).toBeVisible();
  expect(screen.queryByText("Cits darbs")).toBeNull();

  await act(async () =>
    release({ snapshot: snapshotWithNewReport, canManageTeam: true }),
  );
  expect(await screen.findByText("Anna Testa")).toBeVisible();
  expect(screen.getByLabelText("Forma 2 pozīcija")).toHaveValue("task");
  expect(refresh).toBeEnabled();
  expect(pollSbStommeDiary).not.toHaveBeenCalled();
});

it("checks for new entries every 30 seconds in the visible diary without another full read", async () => {
  jest.useFakeTimers();
  const visibility = jest.spyOn(document, "visibilityState", "get");
  try {
    visibility.mockReturnValue("visible");
    const app = render(<SbStommeDiary siteId="pilot" initialView="entries" />);
    await screen.findByText("Jānis Testa");
    expect(pollSbStommeDiary).not.toHaveBeenCalled();

    await act(async () => jest.advanceTimersByTimeAsync(30_000));
    expect(pollSbStommeDiary).toHaveBeenCalledWith("pilot", {
      entryCount: 2,
      entryNumberTotal: 247,
      canManageTeam: true,
    });
    expect(screen.getByText("Jānis Testa")).toBeVisible();

    visibility.mockReturnValue("hidden");
    await act(async () => jest.advanceTimersByTimeAsync(30_000));
    expect(pollSbStommeDiary).toHaveBeenCalledTimes(1);

    visibility.mockReturnValue("visible");
    jest.mocked(pollSbStommeDiary).mockResolvedValueOnce({
      snapshot: snapshotWithNewReport,
      canManageTeam: true,
    });
    await act(async () => jest.advanceTimersByTimeAsync(30_000));
    const newRow = screen.getByRole("row", { name: /Anna Testa/ });
    expect(within(newRow).getByText("Gaida apstiprinājumu")).toBeVisible();
    expect(getSbStommeDiary).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole("button", { name: "Komanda" }));
    await act(async () => jest.advanceTimersByTimeAsync(30_000));
    expect(pollSbStommeDiary).toHaveBeenCalledTimes(2);
    app.unmount();
    await act(async () => jest.advanceTimersByTimeAsync(30_000));
    expect(pollSbStommeDiary).toHaveBeenCalledTimes(2);
  } finally {
    visibility.mockRestore();
    jest.useRealTimers();
  }
});

it("shares an in-flight poll and still revalidates the full cached snapshot when returning to the tab", async () => {
  jest.useFakeTimers();
  try {
    let finishPoll = () => {};
    jest.mocked(pollSbStommeDiary).mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finishPoll = () => resolve(null);
        }),
    );
    render(<SbStommeDiary siteId="pilot" initialView="entries" />);
    await screen.findByText("Jānis Testa");
    await act(async () => jest.advanceTimersByTimeAsync(60_000));
    expect(pollSbStommeDiary).toHaveBeenCalledTimes(1);
    expect(getSbStommeDiary).toHaveBeenCalledTimes(1);
    await act(async () => finishPoll());
    await act(async () => window.dispatchEvent(new Event("focus")));
    expect(getSbStommeDiary).toHaveBeenCalledTimes(2);
  } finally {
    jest.useRealTimers();
  }
});

it("renders the preview snapshot with journal views and leaves the live actions untouched", () => {
  render(<SbStommeDiary siteId="pilot" previewSnapshot={snapshot} />);
  expect(screen.getByText(snapshot.projectName)).toBeInTheDocument();
  expect(screen.getByRole("button", { name: /Veidņu montāža/ })).toBeVisible();
  expect(screen.queryByRole("button", { name: "Komanda" })).toBeNull();
  expect(screen.queryByRole("button", { name: "Jauns ieraksts" })).toBeNull();
  expect(screen.queryByRole("button", { name: "Pievienot papildu darbu" })).toBeNull();
  expect(screen.queryByRole("button", { name: "Atjaunot ierakstus" })).toBeNull();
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
  ).toHaveAttribute("href", "/dashboard/sites/pilot/dashboard");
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

it("updates the approved report and totals without reloading the diary", async () => {
  jest.mocked(getSbStommeDiary).mockResolvedValueOnce({
    snapshot: {
      ...snapshot,
      entries: [
        {
          ...snapshot.entries[0],
          status: "pending",
          revision: "pending-revision",
        },
      ],
    },
    canManageTeam: true,
  });
  jest
    .mocked(approveSbStommeDiaryEntry)
    .mockResolvedValue({ ok: true, revision: "saved-revision" });
  render(<SbStommeDiary siteId="pilot" initialView="entries" />);

  const row = await screen.findByRole("row", { name: /Jānis Testa/ });
  fireEvent.click(within(row).getByRole("button", { name: "Apstiprināt" }));
  await waitFor(() =>
    expect(approveSbStommeDiaryEntry).toHaveBeenCalledWith(
      "pilot",
      "live",
      "pending-revision",
    ),
  );
  expect(await within(row).findByText("Apstiprināts")).toBeInTheDocument();
  expect(
    screen.getByText("Apstiprinātais laiks").parentElement?.textContent,
  ).toContain("2 h 30 min");
  expect(getSbStommeDiary).toHaveBeenCalledTimes(1);
});

const newDiaryOptions: Awaited<ReturnType<typeof getSbStommeDiaryEditor>> = {
  works: [
    {
      id: "default:Apsekošana",
      name: "Apsekošana",
      label: "Apsekošana",
      unit: "h",
      kind: "default",
      cap: null,
      position: null,
    },
  ],
  locations: ["1. stāvs"],
  today: "2026-12-15",
  requestId: "02f00dad-bdb1-44d1-b281-86e4c381553c",
  entry: null,
  hasWeatherLocation: false,
};

async function openNewDiaryForm() {
  fireEvent.click(
    await screen.findByRole("button", { name: "Jauns ieraksts" }),
  );
  return within(
    await screen.findByRole("dialog", { name: "Jauns darba ieraksts" }),
  );
}

async function chooseDiaryWork(form: ReturnType<typeof within>, label: string) {
  fireEvent.click(await form.findByRole("combobox", { name: "Darbs" }));
  fireEvent.click(await screen.findByRole("button", { name: label, exact: true }));
}

it("keeps the new diary draft editable while project options load", async () => {
  let resolveOptions!: (options: typeof newDiaryOptions) => void;
  const pending = new Promise<typeof newDiaryOptions>((resolve) => {
    resolveOptions = resolve;
  });
  jest.mocked(getSbStommeDiaryEditor).mockReturnValueOnce(pending);
  render(<SbStommeDiary siteId="pilot" />);

  await screen.findByRole("button", { name: "Jauns ieraksts" });
  expect(getSbStommeDiaryEditor).not.toHaveBeenCalled();
  const form = await openNewDiaryForm();
  expect(
    (form.getByLabelText("Darba datums") as HTMLInputElement).value,
  ).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  fireEvent.change(form.getByLabelText("Darba datums"), {
    target: { value: "2026-12-10" },
  });
  fireEvent.change(form.getByLabelText("Stundas"), { target: { value: "2" } });
  fireEvent.change(form.getByLabelText("Komentāri"), {
    target: { value: "Pārbaudīju objektu" },
  });
  expect(form.getByRole("button", { name: "Saglabāt" })).toBeDisabled();

  await act(async () => resolveOptions(newDiaryOptions));
  await chooseDiaryWork(form, "Apsekošana");
  expect(form.getByRole("combobox", { name: "Darbs" })).toHaveTextContent("Apsekošana");
  expect(form.getByLabelText("Darba datums")).toHaveValue("2026-12-10");
  expect(form.getByLabelText("Stundas")).toHaveValue(2);
  expect(form.getByLabelText("Komentāri")).toHaveValue("Pārbaudīju objektu");
  expect(getSbStommeDiaryEditor).toHaveBeenCalledTimes(1);
  expect(getSbStommeDiaryWeather).not.toHaveBeenCalled();
});

it("reopens a fresh new diary form without a server read and gives each draft its own ID", async () => {
  jest.mocked(getSbStommeDiaryEditor).mockResolvedValue(newDiaryOptions);
  jest
    .mocked(saveSbStommeDiaryEntry)
    .mockResolvedValue({ ok: false, message: "Pārbaudiet ievadi." });
  render(
    <SbStommeProjectCacheProvider>
      <SbStommeDiary siteId="pilot" />
    </SbStommeProjectCacheProvider>,
  );

  const first = await openNewDiaryForm();
  await chooseDiaryWork(first, "Apsekošana");
  fireEvent.change(first.getByLabelText("Komentāri"), {
    target: { value: "Pirmais melnraksts" },
  });
  fireEvent.click(first.getByRole("button", { name: "Saglabāt" }));
  await first.findByRole("alert");
  fireEvent.click(first.getByRole("button", { name: "Atcelt" }));

  const second = await openNewDiaryForm();
  expect(second.getByLabelText("Komentāri")).toHaveValue("");
  await chooseDiaryWork(second, "Apsekošana");
  fireEvent.click(second.getByRole("button", { name: "Saglabāt" }));
  await second.findByRole("alert");

  expect(getSbStommeDiaryEditor).toHaveBeenCalledTimes(1);
  const requestIds = jest
    .mocked(saveSbStommeDiaryEntry)
    .mock.calls.map(([, input]) => input.requestId);
  expect(requestIds).toEqual([expect.any(String), expect.any(String)]);
  expect(requestIds[0]).not.toBe(requestIds[1]);
});

it("refreshes the new diary options on the next open after a Forma 2 change", async () => {
  jest
    .mocked(getSbStommeDiaryEditor)
    .mockResolvedValueOnce(newDiaryOptions)
    .mockResolvedValueOnce({ ...newDiaryOptions, works: [] });
  render(
    <SbStommeProjectCacheProvider>
      <SbStommeDiary siteId="pilot" />
    </SbStommeProjectCacheProvider>,
  );

  const first = await openNewDiaryForm();
  await chooseDiaryWork(first, "Apsekošana");
  fireEvent.click(first.getByRole("button", { name: "Atcelt" }));
  await act(async () =>
    window.dispatchEvent(
      new CustomEvent(FORMA2_CHANGED, { detail: { siteId: "pilot" } }),
    ),
  );
  expect(getSbStommeDiaryEditor).toHaveBeenCalledTimes(1);

  const second = await openNewDiaryForm();
  fireEvent.click(await second.findByRole("combobox", { name: "Darbs" }));
  const choices = await screen.findByRole("dialog", { name: "Darbs" });
  expect(within(choices).queryByRole("button", { name: "Apsekošana" })).toBeNull();
  expect(getSbStommeDiaryEditor).toHaveBeenCalledTimes(2);
});

it("links to project coordinates before weather lookup when no location is set", async () => {
  jest.mocked(getSbStommeDiaryEditor).mockResolvedValue({
    works: [],
    locations: [],
    today: "2026-12-15",
    requestId: "02f00dad-bdb1-44d1-b281-86e4c381553c",
    entry: null,
    hasWeatherLocation: false,
  });
  render(<SbStommeDiary siteId="pilot" initialView="entries" />);

  const heading = await screen.findByRole("heading", {
    name: /Darbu ieraksti/,
  });
  if (!heading.parentElement) throw new Error("Missing diary table header");
  fireEvent.click(
    within(heading.parentElement).getByRole("button", {
      name: "Jauns ieraksts",
    }),
  );
  const dialog = await screen.findByRole("dialog", {
    name: "Jauns darba ieraksts",
  });
  expect(
    await within(dialog).findByRole("link", {
      name: "Pievienot projekta koordinātas",
    }),
  ).toHaveAttribute("href", "/dashboard/sites/pilot/settings#weather-location");
  expect(
    within(dialog).getByRole("button", { name: "Ielasīt laikapstākļus" }),
  ).toBeDisabled();
  expect(getSbStommeDiaryWeather).not.toHaveBeenCalled();
});

it("lets a foreman correct an approved entry from its Forma 2 work", async () => {
  const [submitted, historical] = snapshot.entries;
  const approved = { ...submitted, revision: "approved-revision" };
  jest
    .mocked(getSbStommeDiary)
    .mockResolvedValueOnce({
      snapshot: { ...snapshot, entries: [approved, historical] },
      canManageTeam: true,
    })
    .mockResolvedValueOnce({
      snapshot: {
        ...snapshot,
        entries: [
          {
            ...approved,
            status: "pending",
            minutes: 210,
            comments: "Pārbaudīts objektā",
          },
          historical,
        ],
      },
      canManageTeam: true,
    });
  jest.mocked(getSbStommeDiaryEditor).mockResolvedValue({
    works: [],
    locations: [],
    today: "2026-12-15",
    requestId: "02f00dad-bdb1-44d1-b281-86e4c381553c",
    hasWeatherLocation: true,
    entry: {
      date: "2026-12-14",
      workId: "current",
      currentWork: "Veidņu montāža",
      location: "1. stāvs",
      minutes: 150,
      amount: "2",
      unit: "gab",
      comments: "",
      weather: "",
      photoUrls: [],
      revision: "approved-revision",
    },
  });
  jest
    .mocked(saveSbStommeDiaryEntry)
    .mockResolvedValue({ ok: true, id: "live" });
  render(<SbStommeDiary siteId="pilot" />);

  fireEvent.click(
    await screen.findByRole("button", { name: /Veidņu montāža/ }),
  );
  const row = screen.getByRole("row", { name: /Jānis Testa/ });
  fireEvent.click(within(row).getByRole("button", { name: "Labot" }));
  const dialog = await screen.findByRole("dialog", {
    name: "Labot darba ierakstu",
  });
  expect(getSbStommeDiaryEditor).toHaveBeenCalledWith("pilot", "live");
  fireEvent.change(await within(dialog).findByLabelText("Stundas"), {
    target: { value: "3" },
  });
  expect(within(dialog).getByLabelText("Mērvienība")).toBeEnabled();
  expect(within(dialog).getByLabelText("Mērvienība")).toHaveValue("gab");
  fireEvent.change(within(dialog).getByLabelText("Komentāri"), {
    target: { value: "Pārbaudīts objektā" },
  });
  fireEvent.click(within(dialog).getByRole("button", { name: "Saglabāt" }));

  expect(
    await within(row).findByText("Pārbaudīts objektā"),
  ).toBeInTheDocument();
  expect(saveSbStommeDiaryEntry).toHaveBeenCalledWith(
    "pilot",
    expect.objectContaining({
      entryId: "live",
      workId: "current",
      minutes: 210,
      revision: "approved-revision",
    }),
  );
  expect(screen.getByRole("button", { name: "Apstiprināt" })).toBeVisible();
});

it("records own hours, a default work, comments and project weather from the same form", async () => {
  jest.mocked(getSbStommeDiaryEditor).mockResolvedValue({
    works: [
      {
        id: "forma2:task",
        name: "Montāža",
        label: "01 · Montāža",
        unit: "gab",
        kind: "forma2",
        cap: 20,
        position: { documentId: "doc", positionId: "task" },
      },
      {
        id: "default:Apsekošana",
        name: "Apsekošana",
        label: "Apsekošana",
        unit: "",
        kind: "default",
        cap: null,
        position: null,
      },
    ],
    locations: [],
    today: "2026-12-15",
    requestId: "02f00dad-bdb1-44d1-b281-86e4c381553c",
    hasWeatherLocation: true,
    entry: null,
  });
  jest
    .mocked(getSbStommeDiaryWeather)
    .mockResolvedValueOnce({ ok: true, weather: "−2 °C" });
  jest
    .mocked(saveSbStommeDiaryEntry)
    .mockResolvedValue({ ok: true, id: "saved" });
  render(<SbStommeDiary siteId="pilot" />);

  fireEvent.click(
    await screen.findByRole("button", { name: "Jauns ieraksts" }),
  );
  const dialog = await screen.findByRole("dialog", {
    name: "Jauns darba ieraksts",
  });
  await chooseDiaryWork(within(dialog), "Apsekošana");
  fireEvent.change(within(dialog).getByLabelText("Darba datums"), {
    target: { value: "2026-12-15" },
  });
  expect(within(dialog).getByLabelText("Mērvienība")).toBeEnabled();
  expect(within(dialog).getByLabelText("Mērvienība")).toHaveValue("");
  fireEvent.change(within(dialog).getByLabelText("Stundas"), {
    target: { value: "7" },
  });
  fireEvent.change(within(dialog).getByLabelText("Minūtes"), {
    target: { value: "30" },
  });
  fireEvent.change(within(dialog).getByLabelText("Komentāri"), {
    target: { value: "Pārbaudīju objektu" },
  });
  fireEvent.click(
    within(dialog).getByRole("button", { name: "Ielasīt laikapstākļus" }),
  );
  await waitFor(() =>
    expect(within(dialog).getByLabelText("Laikapstākļi")).toHaveValue("−2 °C"),
  );
  expect(getSbStommeDiaryWeather).toHaveBeenLastCalledWith(
    "pilot",
    "2026-12-15",
  );
  fireEvent.click(within(dialog).getByRole("button", { name: "Saglabāt" }));
  await waitFor(() =>
    expect(saveSbStommeDiaryEntry).toHaveBeenCalledWith(
      "pilot",
      expect.objectContaining({
        date: "2026-12-15",
        workId: "default:Apsekošana",
        minutes: 450,
        comments: "Pārbaudīju objektu",
        weather: "−2 °C",
      }),
    ),
  );
});
