import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import constructionConfig from "@/components/sitediary/configs/defaultConfig.json";
import { saveSbStommeForma2AdditionalWork } from "@/flows/default-construction/backend/forma2-analytics-actions";
import { FORMA2_CHANGED } from "@/flows/default-construction/frontend/forma2-client-refresh";
import {
  approveSbStommeDiaryEntry,
  getSbStommeDiaryEditor,
  saveSbStommeDiaryEntry,
} from "@/server/actions/sbstomme-diary";
import {
  mockConstructionFilterOptions,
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
jest.mock("@/server/actions/sbstomme-diary", () => ({
  approveSbStommeDiaryEntry: jest.fn(),
  getSbStommeDiaryEditor: jest.fn(),
  saveSbStommeDiaryEntry: jest.fn(),
}));

beforeEach(() => {
  jest.clearAllMocks();
  mockGetConfig.mockResolvedValue(constructionConfig);
  mockMedia.mockResolvedValue([]);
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

it.each([
  { inlineDiaryPhotos: false, fitDiaryTableToWidth: false, usesColgroup: true },
  { inlineDiaryPhotos: true, fitDiaryTableToWidth: true, usesColgroup: true },
  { inlineDiaryPhotos: true, fitDiaryTableToWidth: false, usesColgroup: false },
])("keeps the SB Stomme quantity header intact with diary layout %o", async ({ inlineDiaryPhotos, fitDiaryTableToWidth, usesColgroup }) => {
  mockGetConfig.mockResolvedValue({
    ...constructionConfig,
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
  const header = await screen.findByRole<HTMLTableCellElement>("columnheader", { name: "Daudzums" });
  expect(header).toHaveStyle({ width: "104px" });
  expect(within(header).getByText("Daudzums")).toHaveClass("[overflow-wrap:normal]", "[word-break:normal]");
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

it("shows review status without edit or approve actions in a read-only project", async () => {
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
  expect(screen.queryByRole("button", { name: "Ieraksta darbības" })).not.toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Pievienot papildu darbu" })).not.toBeInTheDocument();
});

it.each([false, true])(
  "opens only the selected diary row's photos in both layouts with inline photos set to %s",
  async (inlineDiaryPhotos) => {
    mockGetConfig.mockResolvedValue({
      ...constructionConfig,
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
        organizationLanguage="lv"
      />,
    );
    const table = within(await screen.findByRole("table"));
    const row = table.getByRole("row", { name: /Betonēšana/ });
    const trigger = within(row).getByRole("button", { name: "10 foto" });
    expect(screen.getAllByRole("button", { name: "10 foto" })).toHaveLength(2);
    expect(
      within(table.getByRole("row", { name: /Montāža/ })).queryByRole(
        "button",
        {
          name: /foto/i,
        },
      ),
    ).toBeNull();
    const priorRequests = mockPage.mock.calls.length;
    fireEvent.click(trigger);
    const dialog = within(
      screen.getByRole("dialog", { name: "Ziņojuma foto" }),
    );
    expect(dialog.getByRole("img")).toHaveAttribute("src", photos[0]);
    expect(dialog.getByText("Jānis Testa", { exact: false })).toBeVisible();
    expect(dialog.getByLabelText("Foto numurs")).toHaveTextContent("1 / 10");
    fireEvent.click(dialog.getByRole("button", { name: "Nākamais foto" }));
    expect(dialog.getByRole("img")).toHaveAttribute("src", photos[1]);
    expect(mockPage).toHaveBeenCalledTimes(priorRequests);
    fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });

    fireEvent.click(table.getByRole("button", { name: "1 foto" }));
    expect(within(screen.getByRole("dialog")).getByRole("img")).toHaveAttribute(
      "src",
      "https://utfs.io/f/other-work",
    );
  },
);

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
  expect(screen.queryByRole("button", { name: "1 foto" })).toBeNull();
  expect(screen.queryByRole("button", { name: "Pievienot papildu darbu" })).not.toBeInTheDocument();
  const trigger = table.querySelector('[data-slot="dropdown-menu-trigger"]');
  if (!trigger) throw new Error("Missing standard diary record actions");
  fireEvent.keyDown(trigger, { key: "Enter" });
  const menu = within(await screen.findByRole("menu"));
  expect(menu.getByRole("menuitem", { name: "Rediģēt" })).toBeVisible();
  expect(menu.getByRole("menuitem", { name: "Kopēt uz datumu" })).toBeVisible();
  expect(menu.queryByRole("menuitem", { name: "Apstiprināt" })).not.toBeInTheDocument();
});
