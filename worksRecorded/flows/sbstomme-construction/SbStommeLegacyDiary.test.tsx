import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { utils, writeFile } from "xlsx";
import constructionConfig from "@/components/sitediary/configs/defaultConfig.json";
import { saveSbStommeForma2AdditionalWork } from "@/flows/default-construction/backend/forma2-analytics-actions";
import { FORMA2_CHANGED } from "@/flows/default-construction/frontend/forma2-client-refresh";
import { resolveSbStommeDeviation } from "@/server/actions/sbstomme-deviations";
import {
  approveSbStommeDiaryEntry,
  getSbStommeDiaryEditor,
  getSbStommeDiaryHistory,
  saveSbStommeDiaryEntry,
} from "@/server/actions/sbstomme-diary";
import {
  mockConstructionFilterOptions,
  mockExcelRecords,
  mockFilledDays,
  mockGetConfig,
  mockMedia,
  mockPage,
  SiteDiaryList,
} from "@/test/fixtures/site-diary-list";

const mockRefreshRoute = jest.fn();
jest.mock("next/navigation", () => ({
  ...jest.requireActual("next/navigation"),
  useRouter: () => ({ refresh: mockRefreshRoute }),
}));
jest.mock("@/flows/default-construction/backend/forma2-analytics-actions", () => ({
  saveSbStommeForma2AdditionalWork: jest.fn(),
}));
jest.mock("@/flows/ztc-production/backend/actions", () => ({}));
jest.mock("@/server/actions/sbstomme-deviations", () => ({ resolveSbStommeDeviation: jest.fn() }));
jest.mock("xlsx", () => ({
  utils: {
    json_to_sheet: jest.fn(),
    book_new: jest.fn(),
    book_append_sheet: jest.fn(),
  },
  writeFile: jest.fn(),
}));
jest.mock("@/server/actions/sbstomme-diary", () => ({
  approveSbStommeDiaryEntry: jest.fn(),
  getSbStommeDiaryEditor: jest.fn(),
  getSbStommeDiaryHistory: jest.fn(),
  saveSbStommeDiaryEntry: jest.fn(),
}));

beforeEach(() => {
  jest.clearAllMocks();
  mockGetConfig.mockResolvedValue(constructionConfig);
  mockMedia.mockResolvedValue([]);
});

it.each(["desktop", "mobile"] as const)("shows a nonconformity on its diary date with its own details and resolution action in %s", async (layout) => {
  const report = {
    id: "dev-1", number: 7, createdAt: new Date("2026-12-17T09:00:00Z"),
    description: "Bojāta paneļa mala", reportedBy: "Anna Testa", projectAddress: "Objekts A",
    estimatedCost: 125, currency: "SEK", resolvedAt: null, proposedFix: "Salabot paneli",
    photos: ["https://utfs.io/f/deviation-photo"], canResolve: true,
  };
  mockPage.mockResolvedValue({ rows: [
    { id: "work-record", Date: "2026-12-17T00:00:00Z", Works: "Betonēšana", createdBy: "Jānis Testa" },
    { id: "deviation:dev-1", Date: "2026-12-17T00:00:00Z", createdAt: report.createdAt, Works: "Neatbilstības", Comments: report.description, createdBy: report.reportedBy, Photos: report.photos, sbStommeDeviation: report },
  ], totalCount: 2, totalPages: 1, page: 1 });
  jest.mocked(resolveSbStommeDeviation).mockResolvedValue({ resolvedAt: new Date("2026-12-18T10:00:00Z") });
  render(<SiteDiaryList siteId="myorg-project" showRecordIds sbStommeReview sbStommeRole="foreman" bisEnabled={false} organizationLanguage="lv" />);

  const table = await screen.findByRole("table");
  const desktop = within(table);
  expect(desktop.getByText("Betonēšana")).toBeVisible();
  const row = desktop.getByRole("row", { name: /Neatbilstības/ });
  expect(within(row).getByText("N-0007")).toBeVisible();
  expect(within(row).getByText(report.description)).toBeVisible();
  expect(within(row).queryByRole("checkbox")).not.toBeInTheDocument();
  expect(within(row).queryByRole("button", { name: "Ieraksta darbības" })).not.toBeInTheDocument();
  const actions = await screen.findAllByRole("button", { name: "Skatīt neatbilstību" });
  const action = actions.find((button) => table.contains(button) === (layout === "desktop"));
  if (!action) throw new Error("Missing nonconformity action");
  const before = mockPage.mock.calls.length;
  fireEvent.click(action);
  const dialog = within(screen.getByRole("dialog", { name: /Neatbilstība N-0007/ }));
  expect(dialog.getByText("Salabot paneli")).toBeVisible();
  expect(dialog.getByText("Objekts A")).toBeVisible();
  expect(dialog.getByText(/125,00/)).toBeVisible();
  expect(dialog.getByRole("button", { name: "Foto 1" })).toBeVisible();
  fireEvent.click(dialog.getByRole("button", { name: "Atzīmēt kā atrisinātu" }));
  await waitFor(() => expect(resolveSbStommeDeviation).toHaveBeenCalledWith("myorg-project", "dev-1"));
  await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  expect(within(row).getByText("Atrisināta")).toBeVisible();
  expect(mockPage).toHaveBeenCalledTimes(before);
});

it("filters to open nonconformities and lets a read-only owner browse their photos", async () => {
  const report = {
    id: "dev-1", number: 7, createdAt: new Date("2026-12-17T09:00:00Z"),
    description: "Bojāta paneļa mala", reportedBy: "Anna Testa", projectAddress: null,
    estimatedCost: null, currency: "SEK", resolvedAt: null, proposedFix: "Salabot paneli",
    photos: ["https://utfs.io/f/first", "https://utfs.io/f/second"], canResolve: false,
  };
  const row = { id: "deviation:dev-1", Date: "2026-12-17T00:00:00Z", Works: "Neatbilstības", Comments: report.description, createdBy: report.reportedBy, sbStommeDeviation: report };
  mockPage.mockResolvedValue({ rows: [row], totalCount: 1, totalPages: 1, page: 1 });
  render(<SiteDiaryList siteId="myorg-project" showRecordIds sbStommeReview initialDeviationStatus="open" bisEnabled={false} organizationLanguage="lv" />);

  const table = await screen.findByRole("table");
  expect(mockPage).toHaveBeenCalledWith("myorg-project", expect.objectContaining({ sbStommeReview: true, workFilter: "Neatbilstības", sbStommeDeviationStatus: "open" }));
  expect(screen.getByRole("combobox", { name: "Neatbilstību statuss" })).toHaveTextContent("Atvērtas");
  fireEvent.click(await within(table).findByRole("button", { name: "Skatīt neatbilstību" }));
  const details = within(screen.getByRole("dialog", { name: /Neatbilstība N-0007/ }));
  expect(details.queryByRole("button", { name: "Atzīmēt kā atrisinātu" })).not.toBeInTheDocument();
  fireEvent.click(details.getByRole("button", { name: "Foto 2" }));
  const photos = within(screen.getByRole("dialog", { name: "Neatbilstības foto" }));
  expect(photos.getByRole("img")).toHaveAttribute("src", report.photos[1]);
  fireEvent.click(photos.getByRole("button", { name: "Iepriekšējais foto" }));
  expect(photos.getByRole("img")).toHaveAttribute("src", report.photos[0]);
  expect(photos.getByText("Atskaiti iesniedza Anna Testa")).toBeVisible();
  expect(resolveSbStommeDeviation).not.toHaveBeenCalled();
});

it("exports the filtered nonconformity with its readable number and report fields", async () => {
  const report = {
    id: "dev-1", number: 7, createdAt: new Date("2026-12-17T09:00:00Z"),
    description: "Bojāta paneļa mala", reportedBy: "Anna Testa", projectAddress: "Objekts A",
    estimatedCost: 125, currency: "SEK", resolvedAt: null, proposedFix: "Salabot paneli",
    photos: [], canResolve: true,
  };
  const row = { id: "deviation:dev-1", Date: "2026-12-17T00:00:00Z", Works: "Neatbilstības", Comments: report.description, createdBy: report.reportedBy, sbStommeDeviation: report };
  mockPage.mockResolvedValue({ rows: [row], totalCount: 1, totalPages: 1, page: 1 });
  mockExcelRecords.mockResolvedValue([row]);
  render(<SiteDiaryList siteId="myorg-project" showRecordIds sbStommeReview sbStommeRole="foreman" initialDeviationStatus="open" bisEnabled={false} organizationLanguage="lv" />);

  await screen.findByRole("table");
  fireEvent.click(screen.getByRole("button", { name: "Eksportēt uz Excel" }));
  await waitFor(() => expect(writeFile).toHaveBeenCalledTimes(1));
  expect(mockExcelRecords).toHaveBeenCalledWith("myorg-project", expect.objectContaining({ sbStommeReview: true, workFilter: "Neatbilstības", sbStommeDeviationStatus: "open" }));
  const [exportRows] = jest.mocked(utils.json_to_sheet).mock.calls[0];
  expect(exportRows).toMatchObject([{ ID: "N-0007", Works: "Neatbilstības", "Neatbilstības statuss": "Atvērta", "Iespējamais risinājums": "Salabot paneli", "Aptuvenās izmaksas": 125 }]);
  expect(exportRows[0]).not.toHaveProperty("sbStommeDeviation");
});

it.each(["foreman", "project_manager"] as const)(
  "adds a new additional work directly from the standard diary as %s",
  async (role) => {
    const report = {
      id: "record",
      Date: "2026-12-17T00:00:00Z",
      Works: "Betonēšana",
    };
    mockPage.mockResolvedValue({
      rows: [report],
      totalCount: 1,
      totalPages: 1,
      page: 1,
    });
    jest
      .mocked(saveSbStommeForma2AdditionalWork)
      .mockResolvedValue({} as never);
    render(
      <SiteDiaryList
        siteId="myorg-project"
        showRecordIds
        sbStommeReview
        sbStommeRole={role}
        bisEnabled={false}
        organizationLanguage="lv"
      />,
    );
    await screen.findByRole("table");
    const configLoads = mockGetConfig.mock.calls.length;
    await act(async () => {
      window.dispatchEvent(
        new CustomEvent(FORMA2_CHANGED, {
          detail: { siteId: "myorg-project" },
        }),
      );
      window.dispatchEvent(
        new CustomEvent(FORMA2_CHANGED, {
          detail: { siteId: "other-project", workCatalogChanged: true },
        }),
      );
    });
    expect(mockGetConfig).toHaveBeenCalledTimes(configLoads);
    fireEvent.click(
      await screen.findByRole("button", { name: "Pievienot papildu darbu" }),
    );
    const dialog = within(
      screen.getByRole("dialog", { name: "Pievienot papildu darbu" }),
    );
    fireEvent.change(dialog.getByLabelText("Darba nosaukums"), {
      target: { value: "Papildu paneļu izzāģēšana" },
    });
    fireEvent.change(dialog.getByLabelText("Mērvienība"), {
      target: { value: "m²" },
    });
    if (role === "project_manager") {
      fireEvent.change(dialog.getByLabelText("Līguma daudzums"), {
        target: { value: "10" },
      });
      fireEvent.change(dialog.getByLabelText("Līguma darbi"), {
        target: { value: "250" },
      });
    } else {
      expect(
        dialog.queryByLabelText("Līguma daudzums"),
      ).not.toBeInTheDocument();
      expect(dialog.queryByLabelText("Līguma darbi")).not.toBeInTheDocument();
    }
    fireEvent.click(dialog.getByRole("button", { name: "Saglabāt" }));
    await waitFor(() =>
      expect(saveSbStommeForma2AdditionalWork).toHaveBeenCalledWith({
        siteId: "myorg-project",
        requestId: expect.any(String),
        name: "Papildu paneļu izzāģēšana",
        unit: "m²",
        plannedQuantity: role === "project_manager" ? 10 : null,
        plannedWorkCost: role === "project_manager" ? 250 : 0,
        plannedMaterialCost: 0,
        plannedMechanismCost: 0,
        plannedTotalCost: role === "project_manager" ? 250 : 0,
      }),
    );
    await waitFor(() =>
      expect(mockGetConfig.mock.calls.length).toBeGreaterThan(configLoads),
    );
    expect(mockRefreshRoute).not.toHaveBeenCalled();
    expect(
      within(screen.getByRole("table")).getByText(report.Works),
    ).toBeVisible();
  },
);

it("gives SB Stomme diary actions room and shows the submitter in both layouts", async () => {
  const report = {
    id: "whatsapp-report",
    Date: "2026-12-17T00:00:00Z",
    Works: "Betonēšana",
    createdBy: "Jānis Testa",
    sbStommeReview: { status: "pending", revision: "pending-revision" },
  };
  mockPage.mockResolvedValue({
    rows: [report],
    totalCount: 1,
    totalPages: 1,
    page: 1,
  });
  render(
    <SiteDiaryList
      siteId="myorg-project"
      showRecordIds
      sbStommeReview
      bisEnabled={false}
      organizationLanguage="lv"
    />,
  );

  const table = await screen.findByRole("table");
  const desktop = within(table);
  expect(desktop.getByRole("columnheader", { name: "Darbība" })).toHaveStyle({
    width: "200px",
  });
  expect(table.querySelector('col[style="width: 200px;"]')).toBeInTheDocument();
  expect(desktop.getByText(report.createdBy)).toBeVisible();
  expect(screen.getAllByText(report.createdBy)).toHaveLength(2);
});

it("shows Forma 2 position prefixes for recorded works in both SB Stomme diary layouts", async () => {
  const date = "2026-12-17T00:00:00Z";
  mockPage.mockResolvedValue({
    rows: [
      { id: "first", Date: date, Works: "Betonēšana", sbStommePositionCode: "1.1" },
      { id: "second", Date: date, Works: "Betonēšana", sbStommePositionCode: "2.16" },
      { id: "numbered", Date: date, Works: "1.1 Veidņi", sbStommePositionCode: "1.1" },
      { id: "unlinked", Date: date, Works: "Objekta sagatavošana" },
    ],
    totalCount: 4,
    totalPages: 1,
    page: 1,
  });
  render(
    <SiteDiaryList siteId="myorg-positions" sbStommeReview bisEnabled={false} organizationLanguage="lv" />,
  );
  const table = within(await screen.findByRole("table"));
  for (const work of ["1.1 · Betonēšana", "2.16 · Betonēšana", "1.1 Veidņi", "Objekta sagatavošana"]) {
    expect(table.getByRole("button", { name: work })).toBeVisible();
    expect(screen.getAllByRole("button", { name: work })).toHaveLength(2);
  }
});

it.each([
  { inlineDiaryPhotos: false, fitDiaryTableToWidth: false, usesColgroup: true },
  { inlineDiaryPhotos: true, fitDiaryTableToWidth: true, usesColgroup: true },
  { inlineDiaryPhotos: true, fitDiaryTableToWidth: false, usesColgroup: false },
])("keeps the SB Stomme quantity header intact with diary layout %o", async ({ inlineDiaryPhotos, fitDiaryTableToWidth, usesColgroup }) => {
  mockGetConfig.mockResolvedValue({
    ...constructionConfig,
    Works: {
      ...constructionConfig.Works,
      DisplayName: "Darbi",
      customSettings: {
        ...constructionConfig.Works.customSettings,
        forceDisplayName: true,
      },
    },
    Amounts: {
      ...constructionConfig.Amounts,
      DisplayName: "Daudzums",
      customSettings: {
        ...constructionConfig.Amounts.customSettings,
        displayinSiteListWidth: 70,
      },
    },
    otherSettings: {
      ...constructionConfig.otherSettings,
      inlineDiaryPhotos,
      fitDiaryTableToWidth,
    },
  });
  mockPage.mockResolvedValue({
    rows: [{
      id: "quantity-row",
      Date: "2026-12-17T00:00:00Z",
      Works: "Betonēšana",
      Amounts: "12.5",
      Units: "m2",
    }],
    totalCount: 1,
    totalPages: 1,
    page: 1,
  });
  render(
    <SiteDiaryList
      siteId="myorg-quantity-layout"
      showRecordIds
      sbStommeReview
      bisEnabled={false}
      organizationLanguage="lv"
    />,
  );
  const header = await screen.findByRole<HTMLTableCellElement>("columnheader", { name: "Apjoms" });
  expect(screen.getByRole("columnheader", { name: "Darba veids" })).toBeVisible();
  expect(header).toHaveStyle({ width: "104px" });
  expect(within(header).getByText("Apjoms")).toHaveClass("[overflow-wrap:normal]", "[word-break:normal]");
  const columns = header.closest("table")?.querySelectorAll("colgroup > col");
  if (usesColgroup) {
    expect(columns?.[header.cellIndex]).toHaveStyle({ width: "104px" });
  } else {
    expect(columns).toHaveLength(0);
  }
});

it.each(["desktop", "mobile"] as const)("approves and edits a WhatsApp report from the same three-dot menu in the %s MyOrg diary", async (layout) => {
  const report = {
    id: "whatsapp-report",
    Date: "2026-12-17T00:00:00Z",
    Works: "Betonēšana",
    Location: "1. stāvs",
    createdBy: "Jānis Testa",
    TimeInvolved: "2.5",
    Amounts: "2",
    Units: "m3",
    Photos: [],
    sbStommePlan: { laborNormHoursPerUnit: 0.75, hourlyCost: 21.5 },
    sbStommeReview: { status: "pending", revision: "pending-revision" },
  };
  const page = { rows: [report], totalCount: 1, totalPages: 1, page: 1 };
  mockPage.mockResolvedValue(page);
  jest
    .mocked(approveSbStommeDiaryEntry)
    .mockResolvedValue({ ok: true, revision: "approved-revision" });
  jest.mocked(getSbStommeDiaryEditor).mockResolvedValue({
    works: [],
    locations: [],
    today: "2026-12-17",
    requestId: "02f00dad-bdb1-44d1-b281-86e4c381553c",
    hasWeatherLocation: true,
    entry: {
      date: "2026-12-17",
      workId: "current",
      currentWork: report.Works,
      location: report.Location,
      minutes: 150,
      amount: "2",
      unit: "m3",
      comments: "",
      weather: "",
      revision: "approved-revision",
    },
  });
  jest.mocked(saveSbStommeDiaryEntry).mockImplementation(async () => {
    mockPage.mockResolvedValue({
      ...page,
      rows: [
        {
          ...report,
          Comments: "Pārbaudīts objektā",
          TimeInvolved: "3.5",
          sbStommeReview: { status: "pending", revision: "edited-revision" },
        },
      ],
    });
    return { ok: true, id: report.id };
  });

  render(
    <SiteDiaryList
      siteId="myorg-project"
      showRecordIds
      sbStommeReview
      bisEnabled={false}
      organizationLanguage="lv"
    />,
  );
  const table = await screen.findByRole("table");
  const desktop = within(table);
  const headers = desktop
    .getAllByRole("columnheader")
    .map(({ textContent }) => textContent);
  const commentsIndex = headers.indexOf("Komentāri");
  expect(headers.slice(commentsIndex, commentsIndex + 3)).toEqual([
    "Komentāri",
    "Laika norma",
    "Plānotā stundas izmaksa",
  ]);
  expect(headers).not.toContain("Avots");
  expect(table.querySelectorAll("colgroup > col")).toHaveLength(headers.length);
  expect(desktop.getByText("0,75")).toBeVisible();
  expect(desktop.getByText(/21,50\s*€/)).toBeVisible();
  expect(await desktop.findByText("Gaida apstiprinājumu")).toBeVisible();
  expect(screen.getAllByText("Gaida apstiprinājumu")).toHaveLength(2);
  expect(screen.queryAllByRole("button", { name: "Apstiprināt" })).toHaveLength(0);
  expect(screen.queryAllByRole("button", { name: "Labot" })).toHaveLength(0);
  expect(screen.queryAllByRole("button", { name: "Kopēt uz datumu" })).toHaveLength(0);
  expect(table.querySelectorAll('[data-slot="dropdown-menu-trigger"]')).toHaveLength(1);
  const menuTriggers = screen.getAllByRole("button", { name: "Ieraksta darbības" });
  expect(menuTriggers).toHaveLength(2);
  const trigger = layout === "desktop"
    ? desktop.getByRole("button", { name: "Ieraksta darbības" })
    : menuTriggers.find((button) => !table.contains(button));
  if (!trigger) throw new Error("Missing diary record actions");
  expect(trigger.parentElement).toHaveClass("flex-col");
  expect(trigger.parentElement?.firstElementChild).toHaveTextContent("Gaida apstiprinājumu");
  async function openMenu(button: HTMLElement) {
    fireEvent.keyDown(button, { key: "Enter" });
    return within(await screen.findByRole("menu"));
  }
  expect(mockPage).toHaveBeenLastCalledWith(
    "myorg-project",
    expect.objectContaining({ sbStommeReview: true, page: 1 }),
  );
  const pendingRefresh = Promise.withResolvers<typeof page>();
  mockPage.mockReturnValueOnce(pendingRefresh.promise);
  fireEvent.click(screen.getByRole("button", { name: "Atjaunot ierakstus" }));
  const callsDuringRefresh = mockPage.mock.calls.length;
  const pendingMenu = await openMenu(trigger);
  expect(pendingMenu.getByRole("menuitem", { name: "Labot" })).toBeVisible();
  expect(pendingMenu.getByRole("menuitem", { name: "Kopēt uz datumu" })).toBeVisible();
  fireEvent.click(pendingMenu.getByRole("menuitem", { name: "Apstiprināt" }));
  expect(await desktop.findByText("Apstiprināts")).toBeVisible();
  expect(approveSbStommeDiaryEntry).toHaveBeenCalledTimes(1);
  expect(approveSbStommeDiaryEntry).toHaveBeenCalledWith(
    "myorg-project",
    report.id,
    "pending-revision",
  );
  await act(async () => pendingRefresh.resolve(page));
  expect(desktop.getByText("Apstiprināts")).toBeVisible();
  expect(mockPage).toHaveBeenCalledTimes(callsDuringRefresh);

  const approvedMenu = await openMenu(trigger);
  expect(approvedMenu.queryByRole("menuitem", { name: "Apstiprināt" })).not.toBeInTheDocument();
  fireEvent.click(approvedMenu.getByRole("menuitem", { name: "Labot" }));
  const dialog = within(
    await screen.findByRole("dialog", { name: "Labot darba ierakstu" }),
  );
  fireEvent.change(await dialog.findByLabelText("Stundas"), {
    target: { value: "3" },
  });
  fireEvent.change(dialog.getByLabelText("Komentāri"), {
    target: { value: "Pārbaudīts objektā" },
  });
  fireEvent.click(dialog.getByRole("button", { name: "Saglabāt" }));

  expect(await desktop.findByText("Pārbaudīts objektā")).toBeVisible();
  expect(desktop.getByText("Gaida apstiprinājumu")).toBeVisible();
  expect(getSbStommeDiaryEditor).toHaveBeenCalledWith(
    "myorg-project",
    report.id,
  );
  expect(saveSbStommeDiaryEntry).toHaveBeenCalledWith(
    "myorg-project",
    expect.objectContaining({
      entryId: report.id,
      minutes: 210,
      revision: "approved-revision",
    }),
  );
  expect(mockPage).toHaveBeenCalledTimes(callsDuringRefresh + 1);
});

it("offers history without edit or approve actions in a read-only project", async () => {
  mockPage.mockResolvedValue({
    rows: [
      {
        id: "whatsapp-report",
        Date: "2026-12-17T00:00:00Z",
        Works: "Betonēšana",
        sbStommeReview: { status: "pending", revision: null },
      },
    ],
    totalCount: 1,
    totalPages: 1,
    page: 1,
  });
  render(
    <SiteDiaryList
      siteId="myorg-project"
      showRecordIds
      sbStommeReview
      bisEnabled={false}
      organizationLanguage="lv"
    />,
  );

  expect(await screen.findAllByText("Gaida apstiprinājumu")).toHaveLength(2);
  expect(
    screen.queryByRole("button", { name: "Apstiprināt" }),
  ).not.toBeInTheDocument();
  expect(
    screen.queryByRole("button", { name: "Labot" }),
  ).not.toBeInTheDocument();
  const table = within(screen.getByRole("table"));
  fireEvent.keyDown(table.getByRole("button", { name: "Ieraksta darbības" }), { key: "Enter" });
  const menu = within(await screen.findByRole("menu"));
  expect(menu.getAllByRole("menuitem").map((item) => item.textContent?.trim())).toEqual(["Labojumu vēsture"]);
  fireEvent.keyDown(screen.getByRole("menu"), { key: "Escape" });
  expect(screen.queryByRole("button", { name: "Pievienot papildu darbu" })).not.toBeInTheDocument();
});

it.each([false, true])(
  "hides row photo actions and the source column with inline photos set to %s",
  async (inlineDiaryPhotos) => {
    mockGetConfig.mockResolvedValue({
      ...constructionConfig,
      Photos: {
        Type: "photo",
        DisplayName: "Foto",
        customSettings: { displayinSiteList: "yes", displayinSiteListOrder: 10, displayinSiteListWidth: 120 },
      },
      otherSettings: { ...constructionConfig.otherSettings, inlineDiaryPhotos },
    });
    const photos = Array.from(
      { length: 10 },
      (_, index) => `https://utfs.io/f/work-${index + 1}`,
    );
    const report = {
      id: "whatsapp-photos",
      Date: "2026-12-17T00:00:00Z",
      Works: "Betonēšana",
      createdBy: "Jānis Testa",
      Photos: photos,
      originalUserComment: "Original WhatsApp input",
    };
    mockPage.mockResolvedValue({
      rows: [
        report,
        {
          ...report,
          id: "second-work",
          Works: "Krāsošana",
          Photos: ["https://utfs.io/f/other-work"],
        },
        { ...report, id: "third-work", Works: "Montāža", Photos: [] },
      ],
      totalCount: 3,
      totalPages: 1,
      page: 1,
    });
    render(
      <SiteDiaryList
        siteId="myorg-photos"
        showRecordIds
        sbStommeReview
        bisEnabled={false}
        sourceSidebar={inlineDiaryPhotos}
        organizationLanguage="lv"
      />,
    );
    const table = within(await screen.findByRole("table"));
    expect(table.queryByRole("columnheader", { name: "Foto" })).not.toBeInTheDocument();
    expect(table.queryByRole("columnheader", { name: "Avots" })).not.toBeInTheDocument();
    expect(screen.queryAllByRole("button", { name: /^\d+ foto$/ })).toHaveLength(0);
    expect(screen.queryByRole("button", { name: "?" })).not.toBeInTheDocument();
    expect(screen.getByRole("tab", { name: "Galerija" })).toBeVisible();
  },
);

it("loads only the selected worker or web record's edit history from their row menus", async () => {
  const reports = [
    { id: "worker-record", diaryNumber: 40, Date: "2026-12-17T00:00:00Z", Works: "Betonēšana", sbStommeReview: { status: "pending", revision: "revision" } },
    { id: "web-record", diaryNumber: 41, Date: "2026-12-17T00:00:00Z", Works: "Montāža" },
  ];
  mockPage.mockResolvedValue({ rows: reports, totalCount: 2, totalPages: 1, page: 1 });
  jest.mocked(getSbStommeDiaryHistory).mockResolvedValueOnce({
    diaryNumber: 40,
    work: "Betonēšana",
    events: [
      { at: "2026-12-17T14:00:00.000Z", actor: { kind: "user", name: "Anna Vadītāja" }, hasDetails: true, changes: [{ field: "duration", before: 120, after: 180 }] },
      { at: "2026-12-17T12:00:00.000Z", actor: { kind: "worker", name: "Jānis Testa" }, hasDetails: true, changes: [{ field: "quantity", before: "2.1234 m2", after: "2.1235 m2" }] },
    ],
  }).mockRejectedValueOnce(new Error("Temporary request failure")).mockResolvedValueOnce({ diaryNumber: 41, work: "Montāža", events: [] });
  render(<SiteDiaryList siteId="myorg-history" showRecordIds sbStommeReview sbStommeRole="foreman" bisEnabled={false} organizationLanguage="lv" />);
  const table = within(await screen.findByRole("table"));
  expect(getSbStommeDiaryHistory).not.toHaveBeenCalled();
  const pageCalls = mockPage.mock.calls.length;
  for (const [work, id] of [["Betonēšana", "worker-record"], ["Montāža", "web-record"]]) {
    const row = within(table.getByRole("row", { name: new RegExp(work) }));
    fireEvent.keyDown(await row.findByRole("button", { name: "Ieraksta darbības" }), { key: "Enter" });
    const menu = within(await screen.findByRole("menu"));
    fireEvent.click(menu.getByRole("menuitem", { name: "Labojumu vēsture" }));
    const dialog = within(await screen.findByRole("dialog", { name: "Labojumu vēsture" }));
    expect(getSbStommeDiaryHistory).toHaveBeenLastCalledWith("myorg-history", id);
    if (id === "worker-record") {
      expect(await dialog.findByText("Anna Vadītāja")).toBeVisible();
      expect(dialog.getByText("Jānis Testa")).toBeVisible();
      expect(dialog.getByText("2 h")).toBeVisible();
      expect(dialog.getByText("3 h")).toBeVisible();
      expect(dialog.getByText("2,1234 m2")).toBeVisible();
      expect(dialog.getByText("2,1235 m2")).toBeVisible();
    } else {
      expect(await dialog.findByRole("alert")).toBeVisible();
      fireEvent.click(dialog.getByRole("button", { name: "Mēģināt vēlreiz" }));
      expect(await dialog.findByText("Šim ierakstam nav reģistrētu labojumu.")).toBeVisible();
    }
    fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  }
  expect(getSbStommeDiaryHistory).toHaveBeenCalledTimes(3);
  expect(mockPage).toHaveBeenCalledTimes(pageCalls);
});

it("keeps the SB Stomme photo action out of the regular construction diary", async () => {
  mockConstructionFilterOptions.mockResolvedValue({
    works: ["Betonēšana"],
    locations: [],
  });
  mockFilledDays.mockResolvedValue([]);
  mockPage.mockResolvedValue({
    rows: [
      {
        id: "standard-record",
        Date: "2026-12-17T00:00:00Z",
        Works: "Betonēšana",
        Photos: ["https://utfs.io/f/ordinary"],
      },
    ],
    totalCount: 1,
    totalPages: 1,
    page: 1,
  });
  render(
    <SiteDiaryList
      siteId="ordinary-photo-project"
      showRecordIds
      bisEnabled={false}
      organizationLanguage="lv"
    />,
  );
  const table = await screen.findByRole("table");
  expect(within(table).getByRole("columnheader", { name: "Avots" })).toBeVisible();
  expect(screen.queryByRole("button", { name: "1 foto" })).toBeNull();
  expect(screen.queryByRole("button", { name: "Pievienot papildu darbu" })).not.toBeInTheDocument();
  const trigger = table.querySelector('[data-slot="dropdown-menu-trigger"]');
  if (!trigger) throw new Error("Missing standard diary record actions");
  fireEvent.keyDown(trigger, { key: "Enter" });
  const menu = within(await screen.findByRole("menu"));
  expect(menu.getByRole("menuitem", { name: "Rediģēt" })).toBeVisible();
  expect(menu.getByRole("menuitem", { name: "Kopēt uz datumu" })).toBeVisible();
  expect(menu.queryByRole("menuitem", { name: "Apstiprināt" })).not.toBeInTheDocument();
  expect(menu.queryByRole("menuitem", { name: "Labojumu vēsture" })).not.toBeInTheDocument();
});
