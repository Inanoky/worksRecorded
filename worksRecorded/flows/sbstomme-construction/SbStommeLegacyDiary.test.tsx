import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { utils, writeFile } from "xlsx";
import constructionConfig from "@/components/sitediary/configs/defaultConfig.json";
import { FORMA2_CHANGED } from "@/flows/default-construction/frontend/forma2-client-refresh";
import { resolveSbStommeDeviation } from "@/server/actions/sbstomme-deviations";
import { reviewSbStommeInspection } from "@/server/actions/sbstomme-inspections";
import { getSbStommeReportPeople } from "@/server/actions/sbstomme-reports";
import { SbStommeDeviationDiaryActions } from "./SbStommeDeviationDiaryActions";
import { SbStommeInspectionDiaryActions } from "./SbStommeInspectionDiaryActions";
import { SbStommeNavigationScope } from "./SbStommeNavigationScope";
import { SbClientContext } from "./SbWorkspaceData";
import { createSbClient } from "./workspace-client";
import { firstPage } from "./workspace-sync";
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
const mockUploadPhotos = jest.fn();
const mockDiscardPhotoUploads = jest.fn().mockResolvedValue(undefined);
const mockCreatePhotoPreview = jest.fn((file: File) => `blob:https://example.com/${file.name}`);
const mockRevokePhotoPreview = jest.fn();
function diaryStatusGroup(button: HTMLElement, layout: "desktop" | "mobile") {
  const parent = button.parentElement;
  if (!parent) throw new Error("Missing action container");
  if (layout === "mobile") {
    expect(parent).toHaveClass("flex-col");
    return within(parent);
  }
  const actionCell = button.closest("td");
  const statusCell = actionCell?.previousElementSibling;
  const table = button.closest("table");
  if (!actionCell || !(statusCell instanceof HTMLTableCellElement) || !table)
    throw new Error("Missing status or action cell");
  const headers = within(table).getAllByRole("columnheader");
  expect(headers[statusCell.cellIndex]).toHaveTextContent("Statuss");
  expect(headers[actionCell.cellIndex]).toHaveTextContent("Darbība");
  expect(actionCell).toHaveTextContent(/^$/);
  expect(within(statusCell).queryByRole("button")).toBeNull();
  return within(statusCell);
}

const pendingStatusClasses = [
  "rounded",
  "bg-amber-50",
  "text-amber-900",
  "dark:bg-amber-950",
  "dark:text-amber-200",
];
const approvedStatusClasses = [
  "rounded",
  "bg-emerald-50",
  "text-emerald-800",
  "dark:bg-emerald-950",
  "dark:text-emerald-200",
];
jest.mock("@/lib/utils/UploadthingsComponents", () => ({
  createUpload: (...args: unknown[]) => mockUploadPhotos(...args),
}));
jest.mock("next/navigation", () => ({
  ...jest.requireActual("next/navigation"),
  useRouter: () => ({ refresh: mockRefreshRoute }),
}));
jest.mock("@/flows/default-construction/backend/forma2-analytics-actions", () => ({}));
jest.mock("@/flows/ztc-production/backend/actions", () => ({}));
jest.mock("@/server/actions/sbstomme-deviations", () => ({ resolveSbStommeDeviation: jest.fn() }));
jest.mock("@/server/actions/sbstomme-inspections", () => ({ reviewSbStommeInspection: jest.fn() }));
jest.mock("@/server/actions/sbstomme-reports", () => ({ getSbStommeReportPeople: jest.fn() }));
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
  discardSbStommeDiaryPhotoUploads: (...args: unknown[]) => mockDiscardPhotoUploads(...args),
  getSbStommeDiaryEditor: jest.fn(),
  getSbStommeDiaryHistory: jest.fn(),
  saveSbStommeDiaryEntry: jest.fn(),
}));

beforeAll(() => {
  Object.defineProperties(URL, {
    createObjectURL: { configurable: true, value: mockCreatePhotoPreview },
    revokeObjectURL: { configurable: true, value: mockRevokePhotoPreview },
  });
});

beforeEach(() => {
  jest.clearAllMocks();
  mockUploadPhotos.mockReset();
  jest.mocked(getSbStommeReportPeople).mockResolvedValue([]);
  mockGetConfig.mockResolvedValue(constructionConfig);
  mockMedia.mockResolvedValue([]);
});

async function chooseDiaryWork(dialog: ReturnType<typeof within>, label: string) {
  fireEvent.click(await dialog.findByRole("combobox", { name: "Darbs" }));
  fireEvent.click(await screen.findByRole("button", { name: label, exact: true }));
}

it("loads the standard diary from the SB cache and defers external changes while editing", async () => {
  const originalFetch = global.fetch;
  const client = createSbClient({siteId:"pilot",userId:"user",organizationId:"org",name:"Pilot",flowModuleKey:"sbstomme-construction",sbStomme:{language:"lv",owner:false},sbStommeRole:"foreman"},jest.fn());
  let work = "Montāža";
  const calls: string[] = [];
  global.fetch = jest.fn(async (_url, init) => {
    const {section} = JSON.parse(String(init?.body));
    calls.push(section);
    const value = section === "config" ? constructionConfig
      : section === "filters" ? {works:[],locations:[],people:[]}
      : section === "media" ? []
      : {delta:{changed:[{id:"row",Date:"2026-12-27T00:00:00Z",Works:work}],order:["row"],page:1,totalCount:1,totalPages:1,pageSize:75},revisions:{row:work}};
    return {ok:true,status:200,headers:new Headers(),json:async()=>value} as Response;
  });
  try {
    await client.load("journal",firstPage);
    await client.load("config");
    render(<SbClientContext.Provider value={client}>
      <SiteDiaryList siteId="pilot" sbStommeReview sbStommeRole="foreman" bisEnabled={false} organizationLanguage="lv"/>
    </SbClientContext.Provider>);
    const table=await screen.findByRole("table");
    expect(table).toHaveTextContent(work);
    expect(calls.filter(s=>s==="journal")).toHaveLength(1);
    expect(mockPage).not.toHaveBeenCalled();
    expect(mockGetConfig).not.toHaveBeenCalled();
    const finish = client.beginEdit();
    work="Updated work";
    act(()=>client.invalidate("journal"));
    expect(table).toHaveTextContent("Montāža");
    expect(calls.filter(s=>s==="journal")).toHaveLength(1);
    await act(async()=>finish());
    await waitFor(()=>expect(screen.getByRole("table")).toHaveTextContent(work));
    expect(calls.filter(s=>s==="journal")).toHaveLength(2);
  } finally {
    global.fetch=originalFetch;
  }
});

it("shows work ranges, rounded norms and pay on desktop and mobile", async () => {
  const record = {
    id: "manual-diary-record",
    diaryNumber: 8380,
    Date: "2026-12-27T00:00:00Z",
    Works: "Betonēšana",
    TimeInvolved: String(61 / 60),
    WorkersInvolved: "1",
  };
  const withRange = {
    ...record,
    id: "whatsapp-diary-record",
    diaryNumber: 8381,
    createdAt: new Date(2026, 11, 27, 16, 42),
    Works: "Paneļu montāža",
    WorkersInvolved: "2",
    TimeInvolved: "2.75",
    sbStommeTimeRange: "09:30–12:15",
    sbStommePlan: { laborNormHoursPerUnit: 25.97402597402597, hourlyCost: 16 },
    sbStommeActualCost: 88,
  };
  mockGetConfig.mockResolvedValue({
    ...constructionConfig,
    WorkersInvolved: { ...constructionConfig.WorkersInvolved, DisplayName: "Strādnieki" },
    TimeInvolved: { ...constructionConfig.TimeInvolved, DisplayName: "Stundas" },
  });
  mockPage.mockResolvedValue({
    rows: [withRange, record],
    totalCount: 2,
    totalPages: 1,
    page: 1,
  });
  render(
    <SiteDiaryList
      siteId="fractional-hours-project"
      showRecordIds
      sbStommeReview
      bisEnabled={false}
      organizationLanguage="lv"
    />,
  );

  const table = await screen.findByRole("table");
  const desktop = within(table);
  const headers = desktop.getAllByRole("columnheader");
  const idColumn = headers.indexOf(desktop.getByRole("columnheader", { name: "ID" }));
  const workersColumn = headers.indexOf(desktop.getByRole("columnheader", { name: "Strādnieki" }));
  const hoursColumn = headers.indexOf(desktop.getByRole("columnheader", { name: "Stundas" }));
  const costColumn = headers.indexOf(desktop.getByRole("columnheader", { name: "Izmaksas" }));
  expect(desktop.queryByRole("columnheader", { name: "Laiks" })).not.toBeInTheDocument();
  const ranged = within(desktop.getByRole("row", { name: /WR-008381/ }));
  expect(
    screen.queryByRole("button", { name: "Rādīt projekta kopsavilkumu" }),
  ).not.toBeInTheDocument();
  const cells = ranged.getAllByRole("cell");
  expect(cells[workersColumn]).toHaveTextContent(/^2$/);
  expect(cells[costColumn]).toHaveTextContent(/88,00\s*€/);
  expect(ranged.getByText("25,97")).toBeVisible();
  const id = within(cells[idColumn]);
  expect(id.getByText("16:42")).toBeVisible();
  expect(id.queryByText(withRange.sbStommeTimeRange)).not.toBeInTheDocument();
  const hours = within(cells[hoursColumn]);
  expect(hours.getByText("2,75")).toBeVisible();
  const range = hours.getByText(withRange.sbStommeTimeRange);
  expect(hours.getByText("5,5 cilv. st.").nextElementSibling).toBe(range);
  expect(range).toHaveClass("block");
  const durationOnly = within(desktop.getByRole("row", { name: /WR-008380/ }));
  expect(durationOnly.getAllByRole("cell")[idColumn]).toHaveTextContent(/^WR-008380$/);
  expect(durationOnly.getAllByRole("cell")[costColumn]).toHaveTextContent(/^—$/);
  expect(durationOnly.getByText("1,02")).toBeVisible();

  const mobileRange = screen.getAllByText(withRange.sbStommeTimeRange).find(
    (value) => !table.contains(value),
  );
  expect(mobileRange?.parentElement).toHaveTextContent("Cilvēkstundas: 5,5 h");
  expect(mobileRange?.previousElementSibling).toHaveTextContent(/^5,5 h$/);
  expect(mobileRange).toHaveClass("block");
  expect(
    screen.getAllByText(/88,00\s*€/).some((value) =>
      !table.contains(value) && value.parentElement?.textContent?.startsWith("Izmaksas:"),
    ),
  ).toBe(true);
  expect(screen.getByText("Dienas izmaksas").parentElement).toHaveTextContent(
    /Dienas izmaksas:\s*88,00\s*€/,
  );
  expect(screen.getAllByText(/^Darbinieki:/).map((label) => label.textContent)).toEqual([
    "Darbinieki: 2",
    "Darbinieki: 1",
  ]);
  expect(
    screen.getAllByText("1,02").some((value) => !table.contains(value)),
  ).toBe(true);
  expect(screen.queryByText(record.TimeInvolved)).not.toBeInTheDocument();
});

it.each(["desktop", "mobile"] as const)("groups nonconformity details and PDF export in the %s row menu", async (layout) => {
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
  const workTitle = desktop.getByText("Betonēšana");
  expect(workTitle).toBeVisible();
  expect(workTitle.closest("tr")).not.toHaveClass("bg-red-50");
  const row = desktop.getByRole("row", { name: /Neatbilstības/ });
  expect(row).toHaveClass("bg-red-50");
  expect(within(row).getByText("N-0007")).toBeVisible();
  expect(within(row).getByText(report.description)).toBeVisible();
  const mobileDescription = screen
    .getAllByText(report.description)
    .find((element) => !table.contains(element));
  expect(mobileDescription?.parentElement).toHaveClass("bg-red-50");
  expect(within(row).queryByRole("checkbox")).not.toBeInTheDocument();
  expect(within(row).queryByRole("button", { name: "Ieraksta darbības" })).not.toBeInTheDocument();
  expect(within(row).queryByRole("button", { name: "Skatīt neatbilstību" })).not.toBeInTheDocument();
  const actions = await screen.findAllByRole("button", { name: "Neatbilstības darbības" });
  const action = actions.find((button) => table.contains(button) === (layout === "desktop"));
  if (!action?.parentElement) throw new Error("Missing nonconformity action");
  const statusGroup = diaryStatusGroup(action, layout);
  expect(statusGroup.getByText("Gaida apstiprinājumu")).toHaveClass(...pendingStatusClasses);
  const before = mockPage.mock.calls.length;
  fireEvent.keyDown(action, { key: "Enter" });
  const exportMenu = within(await screen.findByRole("menu"));
  fireEvent.click(exportMenu.getByRole("menuitem", { name: "Eksportēt" }));
  const exportDialog = within(await screen.findByRole("dialog", { name: /Eksportēt neatbilstību N-0007/ }));
  expect(exportDialog.getByRole("textbox", { name: "Problēmas apraksts" })).toHaveValue(report.description);
  expect(exportDialog.getByRole("combobox", { name: "PDF valoda" })).toHaveValue("en");
  expect(exportDialog.getByRole("option", { name: "Svenska" })).toBeVisible();
  expect(exportDialog.getByRole("button", { name: "Lejupielādēt PDF" })).toBeEnabled();
  fireEvent.click(exportDialog.getByRole("button", { name: "Close" }));
  await waitFor(() => expect(action).toHaveFocus());

  fireEvent.keyDown(action, { key: "Enter" });
  const detailsMenu = within(await screen.findByRole("menu"));
  fireEvent.click(detailsMenu.getByRole("menuitem", { name: "Skatīt neatbilstību" }));
  const dialog = within(await screen.findByRole("dialog", { name: /Neatbilstība N-0007/ }));
  expect(dialog.getByText("Salabot paneli")).toBeVisible();
  expect(dialog.getByText("Objekts A")).toBeVisible();
  expect(dialog.getByText(/125,00/)).toBeVisible();
  expect(dialog.getByRole("button", { name: "Foto 1" })).toBeVisible();
  fireEvent.click(dialog.getByRole("button", { name: "Atzīmēt kā atrisinātu" }));
  await waitFor(() => expect(resolveSbStommeDeviation).toHaveBeenCalledWith("myorg-project", "dev-1"));
  await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  expect(statusGroup.getByText("Apstiprināts")).toHaveClass(...approvedStatusClasses);
  expect(mockPage).toHaveBeenCalledTimes(before);
});

it("offers translation only in the deviation PDF export", async () => {
  const report = {
    id: "dev-1", number: 7, createdAt: new Date("2026-12-17T09:00:00Z"),
    description: "Bojāta paneļa mala", reportedBy: "Anna Testa", projectAddress: null,
    estimatedCost: null, currency: "SEK", resolvedAt: null, proposedFix: "Salabot paneli",
    photos: [], canResolve: true,
  };
  const originalFetch = global.fetch;
  const translation = { description: "Skadad panelkant", proposedFix: "Reparera panelen" };
  const fetcher = jest.fn().mockResolvedValueOnce({ ok: true, json: async () => translation });
  global.fetch = fetcher;
  try {
    render(<SbStommeDeviationDiaryActions siteId="project" report={report} language="en" onResolved={jest.fn()} />);
    const trigger = screen.getByRole("button", { name: "Deviation actions" });
    fireEvent.keyDown(trigger, { key: "Enter" });
    fireEvent.click(await screen.findByRole("menuitem", { name: "Export" }));
    const pdf = within(await screen.findByRole("dialog", { name: "Export deviation N-0007" }));
    const language = pdf.getByRole("combobox", { name: "PDF language" });
    const description = pdf.getByRole("textbox", { name: "Description" });
    const proposedFix = pdf.getByRole("textbox", { name: "Solution proposal" });
    expect(language).toHaveValue("en");
    expect(description).toHaveValue(report.description);
    expect(proposedFix).toHaveValue(report.proposedFix);
    fireEvent.change(language, { target: { value: "sv" } });
    expect(fetcher).not.toHaveBeenCalled();

    fireEvent.click(pdf.getByRole("button", { name: "Translate" }));
    await waitFor(() => {
      expect(description).toHaveValue(translation.description);
      expect(proposedFix).toHaveValue(translation.proposedFix);
    });
    expect(fetcher.mock.calls.map(([url, init]) => [url, JSON.parse(init.body)])).toEqual([
      ["/api/sites/project/sbstomme/deviations/dev-1/export", {
        action: "translate",
        language: "sv",
        description: report.description,
        proposedFix: report.proposedFix,
      }],
    ]);

    fireEvent.click(pdf.getByRole("button", { name: "Close" }));
    await waitFor(() => expect(trigger).toHaveFocus());
    fireEvent.keyDown(trigger, { key: "Enter" });
    fireEvent.click(await screen.findByRole("menuitem", { name: "View deviation" }));
    const details = within(await screen.findByRole("dialog", { name: "Deviation N-0007" }));
    expect(details.getByText(report.description)).toBeVisible();
    expect(details.getByText(report.proposedFix)).toBeVisible();
    expect(details.queryByRole("button", { name: /translate|english|svenska|original/i })).not.toBeInTheDocument();
    expect(details.queryByRole("combobox", { name: /language/i })).not.toBeInTheDocument();
    expect(fetcher).toHaveBeenCalledTimes(1);
  } finally {
    global.fetch = originalFetch;
  }
});

it("keeps the compact SB STOMME view choices and lets managers search, remove filters and use grouped actions", async () => {
  mockPage.mockResolvedValue({ rows: [], totalCount: 0, totalPages: 1, page: 1 });
  render(
    <SbStommeNavigationScope.Provider value={["worksite"]}>
      <SiteDiaryList siteId="worksite" sbStommeReview sbStommeRole="foreman" initialDeviationStatus="open" bisEnabled={false} organizationLanguage="lv" />
    </SbStommeNavigationScope.Provider>,
  );
  const selector = screen.getByRole("combobox", { name: "Žurnāla skats" });
  expect(within(selector).getAllByRole("option").map(option => option.textContent))
    .toEqual(["Dienas", "Kalendārs", "Galerija"]);
  expect(screen.getByRole("button", { name: "Jauns ieraksts" })).toBeVisible();
  expect(screen.queryByRole("region", { name: "Žurnāla filtri" })).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: /Filtri/ }));
  const filters = within(screen.getByRole("region", { name: "Žurnāla filtri" }));
  for (const label of ["Datums no", "Datums līdz"]) {
    expect(filters.getByRole("button", { name: label })).toHaveTextContent(label);
    expect(filters.getAllByText(label, { exact: true })).toHaveLength(1);
  }
  expect(filters.getByRole("combobox", { name: "Filtrēt pēc darbiem" }))
    .toHaveTextContent("Neatbilstības");
  expect(filters.getByRole("combobox", { name: "Darba lokācija" }))
    .toHaveTextContent("Visas darba lokācijas");
  expect(filters.getByRole("combobox", { name: "Darbinieks" }))
    .toHaveTextContent("Visi darbinieki");
  for (const label of ["Darbs", "Stāvs / lokācija", "Darba lokācija", "Darbinieks"]) {
    expect(filters.queryByText(label, { exact: true })).not.toBeInTheDocument();
  }
  expect(screen.getByRole("combobox", { name: "Neatbilstību statuss" })).toHaveTextContent("Atvērtas");
  fireEvent.click(screen.getByRole("button", { name: /Filtri/ }));
  fireEvent.click(screen.getByRole("button", { name: "Noņemt filtru Neatbilstību statuss" }));
  expect(screen.queryByRole("button", { name: "Noņemt filtru Neatbilstību statuss" })).toBeNull();
  const search = screen.getByRole("searchbox", { name: "Meklēt ierakstus" });
  fireEvent.change(search, { target: { value: "Paneļi" } });
  expect(await screen.findByRole("button", { name: "Noņemt filtru Atslēgvārds" })).toBeVisible();
  fireEvent.click(screen.getByText("Notīrīt filtrus"));
  expect(search).toHaveValue("");
  const actions = screen.getByRole("button", { name: "Darbības" });
  fireEvent.click(actions);
  expect(screen.getByRole("button", { name: "Eksportēt uz Excel" })).toBeVisible();
  fireEvent.keyDown(document, { key: "Escape" });
  expect(actions).toHaveFocus();
  expect(screen.queryByRole("button", { name: "Eksportēt uz Excel" })).toBeNull();
  fireEvent.change(selector, { target: { value: "calendar" } });
  expect(screen.queryByRole("searchbox")).toBeNull();
  fireEvent.change(selector, { target: { value: "list" } });
  expect(screen.getByRole("searchbox")).toBeVisible();
});

it("keeps common actions first and removes planning from the SB STOMME toolbar menu", async () => {
  mockPage.mockResolvedValue({ rows: [], totalCount: 0, totalPages: 1, page: 1 });
  const diaryOptions = jest.requireMock("@/components/sitediary/SiteDiaryOptionsManager");
  const diaryFeedback = jest.requireMock("@/flows/default-construction/frontend/DiaryFeedbackBrain");
  const diaryPlanner = jest.requireMock("@/flows/default-construction/planner/ConstructionPlanner");
  const options = jest.spyOn(diaryOptions, "SiteDiaryOptionsManager").mockReturnValue(
    <button type="button">Lokācijas/Darbi/Problēmas</button>,
  );
  const feedback = jest.spyOn(diaryFeedback, "DiaryFeedbackBrain").mockReturnValue(
    <button type="button">AI smadzenes</button>,
  );
  const planner = jest.spyOn(diaryPlanner, "PlannerControls").mockReturnValue(null);
  const openWhatsApp = jest.spyOn(window, "open").mockReturnValue(null);
  try {
    render(
      <SbStommeNavigationScope.Provider value={["menu-project"]}>
        <SiteDiaryList siteId="menu-project" sbStommeReview sbStommeRole="foreman" bisEnabled={false} organizationLanguage="lv" />
      </SbStommeNavigationScope.Provider>,
    );
    const trigger = screen.getByRole("button", { name: "Darbības" });
    fireEvent.click(trigger);
    const menu = within(screen.getByRole("group", { name: "Žurnāla darbības" }));
    const primary = within(menu.getByRole("group", { name: "Galvenās darbības" }));
    const secondary = within(menu.getByRole("group", { name: "Papildu darbības" }));
    expect(primary.getAllByRole("button").map((button) => button.textContent))
      .toEqual(["Atjaunot ierakstus", "Eksportēt uz Excel", "Lokācijas/Darbi/Problēmas"]);
    expect(secondary.getAllByRole("button").map((button) => button.textContent))
      .toEqual(["WhatsApp", "AI smadzenes"]);
    expect(planner).not.toHaveBeenCalled();
    fireEvent.click(secondary.getByRole("button", { name: "Reģistrēt WhatsApp" }));
    expect(openWhatsApp).toHaveBeenCalledWith("https://wa.me/37127445304", "_blank");
    expect(trigger).toHaveAttribute("aria-expanded", "false");
    expect(trigger).toHaveFocus();
    await waitFor(() => expect(mockPage).toHaveBeenCalled());
  } finally {
    options.mockRestore();
    feedback.mockRestore();
    planner.mockRestore();
    openWhatsApp.mockRestore();
  }
});

it("builds an internal Excel workbook from the compact diary actions", async () => {
  mockPage.mockResolvedValue({ rows: [], totalCount: 0, totalPages: 1, page: 1 });
  jest.mocked(getSbStommeReportPeople).mockResolvedValue([
    { key: "worker:anna", name: "Anna Testa", kind: "worker" },
    { key: "worker:janis", name: "Jānis Testa", kind: "worker" },
  ]);
  const originalFetch = global.fetch;
  const request = jest.fn().mockResolvedValue({
    ok: true,
    headers: new Headers({ "content-disposition": 'attachment; filename="atskaite.xlsx"' }),
    blob: async () => new Blob(),
  });
  const download = jest.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
  global.fetch = request;
  try {
    render(
      <SbStommeNavigationScope.Provider value={["excel-project"]}>
        <SiteDiaryList siteId="excel-project" sbStommeReview sbStommeRole="foreman" bisEnabled={false} organizationLanguage="lv" />
      </SbStommeNavigationScope.Provider>,
    );
    const actions = screen.getByRole("button", { name: "Darbības" });
    expect(getSbStommeReportPeople).not.toHaveBeenCalled();
    fireEvent.click(actions);
    expect(getSbStommeReportPeople).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Eksportēt uz Excel" }));
    const dialog = within(await screen.findByRole("dialog", { name: "Iekšējās Excel atskaites" }));
    expect(await dialog.findByRole("checkbox", { name: "Anna Testa" })).toBeChecked();
    expect(getSbStommeReportPeople).toHaveBeenCalledWith("excel-project");
    expect(request).not.toHaveBeenCalled();
    fireEvent.change(dialog.getByLabelText("Pārskata mēnesis"), { target: { value: "2026-12" } });
    fireEvent.click(dialog.getByRole("checkbox", { name: "Jānis Testa" }));
    fireEvent.click(dialog.getByRole("checkbox", { name: "Darbu dati" }));
    fireEvent.click(dialog.getByRole("button", { name: "Eksportēt Excel" }));
    expect(await dialog.findByText("Excel atskaite sagatavota.")).toBeVisible();
    expect(request).toHaveBeenCalledWith("/api/sites/excel-project/sbstomme/reports/export", expect.objectContaining({ method: "POST" }));
    expect(JSON.parse(request.mock.calls[0][1].body)).toEqual({
      period: { type: "month", month: "2026-12" },
      people: ["worker:anna"],
      sheets: ["timesheet", "project", "workers", "daily"],
    });
    expect(download).toHaveBeenCalledTimes(1);
    expect(mockExcelRecords).not.toHaveBeenCalled();
    fireEvent.click(dialog.getByRole("button", { name: "Close" }));
    await waitFor(() => expect(actions).toHaveFocus());
    expect(actions).toHaveAttribute("aria-expanded", "false");
  } finally {
    global.fetch = originalFetch;
    download.mockRestore();
  }
});

it("uses the compact diary only for SB STOMME projects and respects read-only access", async () => {
  mockPage.mockResolvedValue({ rows: [], totalCount: 0, totalPages: 1, page: 1 });
  const diary = (siteId: string) => (
    <SbStommeNavigationScope.Provider value={["worksite"]}>
      <SiteDiaryList siteId={siteId} sbStommeReview bisEnabled={false} organizationLanguage="en" />
    </SbStommeNavigationScope.Provider>
  );
  const { rerender } = render(diary("worksite"));
  expect(screen.getByRole("combobox", { name: "Diary view" })).toBeVisible();
  expect(screen.queryByRole("button", { name: "New entry" })).toBeNull();
  rerender(diary("unrelated"));
  expect(screen.queryByRole("combobox", { name: "Diary view" })).toBeNull();
  expect(screen.getByRole("tab", { name: "Days" })).toBeVisible();
  expect(screen.getByRole("tab", { name: "Records" })).toBeVisible();
  expect(screen.getByRole("tab", { name: "Analysis" })).toBeVisible();
  await waitFor(() => expect(mockPage).toHaveBeenCalled());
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
  expect(mockPage).toHaveBeenCalledWith("myorg-project", expect.objectContaining({ sbStommeReview: true, workFilters: ["Neatbilstības"], sbStommeDeviationStatus: "open" }));
  expect(screen.getByRole("combobox", { name: "Neatbilstību statuss" })).toHaveTextContent("Atvērtas");
  const action = await within(table).findByRole("button", { name: "Neatbilstības darbības" });
  fireEvent.keyDown(action, { key: "Enter" });
  fireEvent.click(within(await screen.findByRole("menu")).getByRole("menuitem", { name: "Neatbilstības foto" }));
  const gallery = within(await screen.findByRole("dialog", { name: "Neatbilstības foto" }));
  expect(gallery.getByRole("img")).toHaveAttribute("src", report.photos[0]);
  fireEvent.click(gallery.getByRole("button", { name: "Close" }));
  await waitFor(() => expect(action).toHaveFocus());

  fireEvent.keyDown(action, { key: "Enter" });
  fireEvent.click(within(await screen.findByRole("menu")).getByRole("menuitem", { name: "Skatīt neatbilstību" }));
  const details = within(await screen.findByRole("dialog", { name: /Neatbilstība N-0007/ }));
  expect(details.queryByRole("button", { name: "Atzīmēt kā atrisinātu" })).not.toBeInTheDocument();
  const previews = within(details.getByRole("list", { name: "Neatbilstības foto" }));
  expect(previews.getAllByAltText("")).toHaveLength(2);
  const thumbnail = previews.getByRole("button", { name: "Foto 2" });
  fireEvent.click(thumbnail);
  const photos = within(screen.getByRole("dialog", { name: "Neatbilstības foto" }));
  expect(photos.getByRole("img")).toHaveAttribute("src", report.photos[1]);
  fireEvent.click(photos.getByRole("button", { name: "Iepriekšējais foto" }));
  expect(photos.getByRole("img")).toHaveAttribute("src", report.photos[0]);
  expect(photos.getByText("Atskaiti iesniedza Anna Testa")).toBeVisible();
  fireEvent.click(photos.getByRole("button", { name: "Close" }));
  await waitFor(() => expect(thumbnail).toHaveFocus());
  expect(screen.getByRole("dialog", { name: /Neatbilstība N-0007/ })).toBeVisible();
  expect(resolveSbStommeDeviation).not.toHaveBeenCalled();
});

it("exports the filtered nonconformity with its readable number and report fields", async () => {
  const report = {
    id: "dev-1", number: 7, createdAt: new Date("2026-12-17T09:00:00Z"),
    description: "Bojāta paneļa mala", reportedBy: "Anna Testa", projectAddress: "Objekts A",
    estimatedCost: 125, currency: "SEK", resolvedAt: null, proposedFix: "Salabot paneli",
    photos: [], canResolve: true,
  };
  const person = { key: "worker:anna", label: report.reportedBy };
  const secondPerson = { key: "user:manager", label: "Jānis Testa" };
  const row = { id: "deviation:dev-1", Date: "2026-12-17T00:00:00Z", Works: "Neatbilstības", Comments: report.description, createdBy: report.reportedBy, sbStommeDeviation: report, sbStommePerson: person };
  mockConstructionFilterOptions.mockResolvedValueOnce({ works: [], locations: [], workers: [person, secondPerson] });
  mockPage.mockResolvedValue({ rows: [row], totalCount: 1, totalPages: 1, page: 1 });
  mockExcelRecords.mockResolvedValue([row]);
  render(<SiteDiaryList siteId="myorg-project" showRecordIds sbStommeReview sbStommeRole="foreman" initialDeviationStatus="open" bisEnabled={false} organizationLanguage="lv" />);

  await screen.findByRole("table");
  const workers = screen.getByRole("combobox", { name: "Darbinieks" });
  fireEvent.click(workers);
  const choices = within(screen.getByRole("dialog"));
  fireEvent.click(choices.getByRole("button", { name: person.label }));
  fireEvent.click(await choices.findByRole("button", { name: secondPerson.label }));
  fireEvent.click(workers);
  const sbStommeWorkerFilters = [person.key, secondPerson.key];
  await waitFor(() => expect(mockPage).toHaveBeenLastCalledWith("myorg-project", expect.objectContaining({ sbStommeWorkerFilters })));
  fireEvent.click(screen.getByRole("button", { name: "Eksportēt uz Excel" }));
  fireEvent.click(await screen.findByRole("button", { name: "Eksportēt atlasītos ierakstus" }));
  await waitFor(() => expect(writeFile).toHaveBeenCalledTimes(1));
  expect(mockExcelRecords).toHaveBeenCalledWith("myorg-project", expect.objectContaining({ sbStommeReview: true, workFilters: ["Neatbilstības"], sbStommeDeviationStatus: "open", sbStommeWorkerFilters }));
  const [exportRows] = jest.mocked(utils.json_to_sheet).mock.calls[0];
  expect(exportRows).toMatchObject([{ ID: "N-0007", Works: "Neatbilstības", "Neatbilstības statuss": "Gaida apstiprinājumu", "Iespējamais risinājums": "Salabot paneli", "Aptuvenās izmaksas": 125 }]);
  expect(exportRows[0]).not.toHaveProperty("sbStommeDeviation");
  expect(exportRows[0]).not.toHaveProperty("sbStommePerson");
});

const inspectionReport = {
  id: "inspection-12",
  number: 12,
  inspectionDate: new Date("2026-12-17T00:00:00Z"),
  createdAt: new Date("2026-12-19T10:00:00Z"),
  updatedAt: new Date("2026-12-19T10:00:00Z"),
  supplier: "Piegādātājs A",
  submittedBy: "Anna Testa",
  problems: ["damage"],
  description: "Bojāta paneļa mala",
  approvedAt: null,
  photos: ["https://utfs.io/f/first-inspection", "https://utfs.io/f/second-inspection"],
  canReview: true,
};

const inspectionDiaryRow = {
  id: "inspection:inspection-12",
  Date: inspectionReport.inspectionDate,
  createdAt: inspectionReport.createdAt,
  Works: "Pieņemšanas kontrole",
  Comments: "Piegādātājs A · Bojājumi\nBojāta paneļa mala",
  createdBy: inspectionReport.submittedBy,
  Photos: inspectionReport.photos,
  sbStommeInspection: inspectionReport,
};

it("keeps both selected report types and their status controls in the work filter", async () => {
  const deviation = {
    id: "dev-1",
    number: 7,
    createdAt: new Date("2026-12-17T09:00:00Z"),
    description: "Bojāta paneļa mala",
    reportedBy: "Anna Testa",
    projectAddress: null,
    estimatedCost: null,
    currency: "SEK",
    resolvedAt: null,
    proposedFix: null,
    photos: [],
    canResolve: true,
  };
  const rows = [
    {
      id: "work-record",
      Date: inspectionReport.inspectionDate,
      Works: "Betonēšana",
    },
    {
      id: "deviation:dev-1",
      Date: inspectionReport.inspectionDate,
      Works: "Neatbilstības",
      Comments: deviation.description,
      sbStommeDeviation: deviation,
    },
    inspectionDiaryRow,
  ];
  mockConstructionFilterOptions.mockResolvedValueOnce({
    works: [
      "2.1 Paneļu montāža",
      "Neatbilstības",
      "Pieņemšanas kontrole",
      "Uzkopšanas darbi",
    ],
    locations: [],
  });
  mockPage.mockImplementation(async (_siteId, { workFilters }) => {
    const matches = workFilters?.length
      ? rows.filter((row) => workFilters.includes(row.Works))
      : rows;
    return { rows: matches, totalCount: matches.length, totalPages: 1, page: 1 };
  });
  render(
    <SiteDiaryList
      siteId="myorg-project"
      showRecordIds
      sbStommeReview
      sbStommeRole="foreman"
      bisEnabled={false}
      organizationLanguage="lv"
    />,
  );

  await screen.findByRole("table");
  const workFilter = screen.getByRole("combobox", { name: "Filtrēt pēc darbiem" });
  fireEvent.click(workFilter);
  const choices = within(screen.getByRole("dialog"));
  expect(choices.getAllByRole("button").map((button) => button.textContent)).toEqual([
    "Visi darbi",
    "Neatbilstības",
    "Pieņemšanas kontrole",
    "2.1 Paneļu montāža",
    "Betonēšana",
    "Uzkopšanas darbi",
  ]);

  const deviationChoice = choices.getByRole("button", { name: "Neatbilstības" });
  fireEvent.click(deviationChoice);
  const deviations = within(await screen.findByRole("table"));
  expect(await deviations.findByText("N-0007")).toBeVisible();
  expect(deviations.queryByText("PK-0012")).not.toBeInTheDocument();
  expect(screen.getByRole("combobox", { name: "Neatbilstību statuss" })).toBeVisible();

  fireEvent.click(
    choices.getByRole("button", { name: "Pieņemšanas kontrole" }),
  );
  const reports = within(await screen.findByRole("table"));
  expect(await reports.findByText("PK-0012")).toBeVisible();
  expect(reports.getByText("N-0007")).toBeVisible();
  expect(reports.queryByText("Betonēšana")).not.toBeInTheDocument();
  expect(deviationChoice).toHaveAttribute("aria-pressed", "true");
  expect(screen.getByRole("combobox", { name: "Neatbilstību statuss" })).toBeVisible();
  expect(screen.getByRole("combobox", { name: "Pārbaudes statuss" })).toBeVisible();

  fireEvent.click(deviationChoice);
  const inspections = within(await screen.findByRole("table"));
  expect(await inspections.findByText("PK-0012")).toBeVisible();
  expect(inspections.queryByText("N-0007")).not.toBeInTheDocument();
  expect(screen.getByRole("combobox", { name: "Pārbaudes statuss" })).toBeVisible();

  fireEvent.click(choices.getByRole("button", { name: "Visi darbi" }));
  fireEvent.click(workFilter);
  expect(await within(await screen.findByRole("table")).findByText("Betonēšana")).toBeVisible();
});

async function openInspectionDetails(trigger: HTMLElement) {
  fireEvent.keyDown(trigger, { key: "Enter" });
  const menu = within(await screen.findByRole("menu"));
  fireEvent.click(menu.getByRole("menuitem", { name: "Skatīt pieņemšanas kontroli" }));
  return within(await screen.findByRole("dialog", { name: /Pieņemšanas kontrole PK-0012/ }));
}

it.each(["desktop", "mobile"] as const)("shows acceptance inspections in the journal and approves a corrected report from the %s row", async (layout) => {
  const problems = ["custom:Bojāta palete"];
  const report = { ...inspectionReport, problems };
  const inspectionRow = { ...inspectionDiaryRow, Comments: "Piegādātājs A · Bojāta palete\nBojāta paneļa mala", sbStommeInspection: report };
  mockPage.mockResolvedValue({ rows: [inspectionRow, { id: "work-record", Date: inspectionReport.inspectionDate, Works: "Betonēšana" }], totalCount: 2, totalPages: 1, page: 1 });
  const updated = { ...inspectionRow, Comments: "Piegādātājs B · Bojāta palete\nBojāta paneļa mala", sbStommeInspection: { ...report, supplier: "Piegādātājs B", approvedAt: new Date("2026-12-20T10:00:00Z"), updatedAt: new Date("2026-12-20T10:00:00Z") } };
  jest.mocked(reviewSbStommeInspection).mockResolvedValue({ ok: true, row: updated } as never);
  render(<SiteDiaryList siteId="myorg-project" showRecordIds sbStommeReview sbStommeRole="foreman" bisEnabled={false} organizationLanguage="lv" />);
  const table = await screen.findByRole("table");
  const row = within(table).getByRole("row", { name: /Pieņemšanas kontrole/ });
  expect(within(row).getByText("PK-0012")).toBeVisible();
  expect(within(row).getByText(/Piegādātājs A/)).toBeVisible();
  expect(within(row).queryByRole("checkbox")).not.toBeInTheDocument();
  expect(within(row).queryByRole("button", { name: "Ieraksta darbības" })).not.toBeInTheDocument();
  expect(within(row).queryByRole("button", { name: "Skatīt pieņemšanas kontroli" })).not.toBeInTheDocument();
  expect(within(row).queryByRole("button", { name: "2 foto" })).not.toBeInTheDocument();
  const actions = await screen.findAllByRole("button", { name: "Pieņemšanas kontroles darbības" });
  const action = actions.find(button => table.contains(button) === (layout === "desktop"));
  if (!action?.parentElement) throw new Error("Missing inspection action");
  const statusGroup = diaryStatusGroup(action, layout);
  expect(statusGroup.getByText("Gaida apstiprinājumu")).toHaveClass(...pendingStatusClasses);
  const before = mockPage.mock.calls.length;
  const dialog = await openInspectionDetails(action);
  expect(dialog.getByRole("checkbox", { name: "Bojāta palete" })).toBeChecked();
  expect(dialog.getByRole("button", { name: "Foto 1" })).toBeVisible();
  fireEvent.change(dialog.getByLabelText("Piegādātājs"), { target: { value: "Piegādātājs B" } });
  fireEvent.click(dialog.getByRole("button", { name: "Saglabāt un apstiprināt" }));
  await waitFor(() => expect(reviewSbStommeInspection).toHaveBeenCalledTimes(1));
  const [siteId, id, revision, input] = jest.mocked(reviewSbStommeInspection).mock.calls[0];
  expect([siteId, id, revision]).toEqual(["myorg-project", inspectionReport.id, inspectionReport.updatedAt.toISOString()]);
  expect(input.get("supplier")).toBe("Piegādātājs B");
  expect(input.getAll("problems")).toEqual(problems);
  expect(input.get("intent")).toBe("approve");
  await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  expect(statusGroup.getByText("Apstiprināta")).toHaveClass(...approvedStatusClasses);
  expect(within(row).getByText(/Piegādātājs B/)).toBeVisible();
  expect(mockPage).toHaveBeenCalledTimes(before);
});

it("filters pending acceptance inspections and lets read-only users view their photos", async () => {
  const photos = Array.from({ length: 10 }, (_, index) => `https://utfs.io/f/inspection-${index + 1}`);
  mockPage.mockResolvedValue({ rows: [{ ...inspectionDiaryRow, Photos: photos, sbStommeInspection: { ...inspectionReport, photos, canReview: false } }], totalCount: 1, totalPages: 1, page: 1 });
  render(<SiteDiaryList siteId="myorg-project" showRecordIds sbStommeReview initialInspectionStatus="pending" bisEnabled={false} organizationLanguage="lv" />);
  const table = await screen.findByRole("table");
  expect(mockPage).toHaveBeenCalledWith("myorg-project", expect.objectContaining({ workFilters: ["Pieņemšanas kontrole"], sbStommeInspectionStatus: "pending" }));
  expect(screen.getByRole("combobox", { name: "Pārbaudes statuss" })).toHaveTextContent("Gaida apstiprinājumu");
  const dialog = await openInspectionDetails(await within(table).findByRole("button", { name: "Pieņemšanas kontroles darbības" }));
  expect(dialog.queryByRole("button", { name: "Saglabāt un apstiprināt" })).not.toBeInTheDocument();
  const previews = within(dialog.getByRole("list", { name: "Pārbaudes foto" }));
  expect(previews.getAllByAltText("")).toHaveLength(10);
  fireEvent.click(previews.getByRole("button", { name: "Foto 10" }));
  const photoDialog = within(screen.getByRole("dialog", { name: "Pārbaudes foto" }));
  expect(photoDialog.getByRole("img")).toHaveAttribute("src", photos[9]);
  fireEvent.click(photoDialog.getByRole("button", { name: "Iepriekšējais foto" }));
  expect(photoDialog.getByRole("img")).toHaveAttribute("src", photos[8]);
  expect(reviewSbStommeInspection).not.toHaveBeenCalled();
});

it("keeps the inspection action menu for reports without photos and restores focus after viewing", async () => {
  render(<SbStommeInspectionDiaryActions siteId="myorg-project" report={{ ...inspectionReport, photos: [], problems: [], canReview: false }} onReload={jest.fn()} onUpdated={jest.fn()} />);
  const trigger = screen.getByRole("button", { name: "Pieņemšanas kontroles darbības" });
  const dialog = await openInspectionDetails(trigger);
  expect(dialog.getByText("Bez defektiem")).toBeVisible();
  expect(dialog.queryByRole("button", { name: /^Foto \d+$/ })).not.toBeInTheDocument();
  fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
  await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  expect(trigger).toHaveFocus();
});

it("keeps the approved weekly XLSX and exports the filtered acceptance inspection fields from the diary", async () => {
  const row = { ...inspectionDiaryRow, sbStommeInspection: { ...inspectionReport, approvedAt: new Date("2026-12-19T10:00:00Z") } };
  mockPage.mockResolvedValue({ rows: [row], totalCount: 1, totalPages: 1, page: 1 });
  mockExcelRecords.mockResolvedValue([row]);
  render(<SiteDiaryList siteId="myorg-project" showRecordIds sbStommeReview sbStommeRole="foreman" initialInspectionStatus="approved" initialInspectionWeek="2026-12-14" bisEnabled={false} organizationLanguage="lv" />);
  await screen.findByRole("table");
  expect(screen.getByRole("link", { name: "Apstiprinātās XLSX" })).toHaveAttribute("href", "/api/sites/myorg-project/inspections/export?week=2026-12-14");
  expect(mockPage).toHaveBeenCalledWith("myorg-project", expect.objectContaining({ dateFrom: "2026-12-14", dateTo: "2026-12-20", sbStommeInspectionStatus: "approved" }));
  fireEvent.click(screen.getByRole("button", { name: "Eksportēt uz Excel" }));
  fireEvent.click(await screen.findByRole("button", { name: "Eksportēt atlasītos ierakstus" }));
  await waitFor(() => expect(writeFile).toHaveBeenCalledTimes(1));
  expect(mockExcelRecords).toHaveBeenCalledWith("myorg-project", expect.objectContaining({ workFilters: ["Pieņemšanas kontrole"], sbStommeInspectionStatus: "approved" }));
  const [exportRows] = jest.mocked(utils.json_to_sheet).mock.calls[0];
  expect(exportRows).toMatchObject([{ ID: "PK-0012", Piegādātājs: inspectionReport.supplier, "Pārbaudes rezultāts": "Bojājumi", "Pārbaudes statuss": "Apstiprināta", "Foto saites": inspectionReport.photos.join("\n") }]);
  expect(exportRows[0]).not.toHaveProperty("sbStommeInspection");
});

it("uploads an acceptance photo inside the journal dialog and refreshes the report without navigation", async () => {
  mockPage.mockResolvedValue({ rows: [inspectionDiaryRow], totalCount: 1, totalPages: 1, page: 1 });
  const updated = { ...inspectionDiaryRow, sbStommeInspection: { ...inspectionReport, photos: [...inspectionReport.photos, "https://utfs.io/f/third-inspection"], updatedAt: new Date("2026-12-20T10:00:00Z") } };
  const originalFetch = global.fetch;
  const fetchMock = jest.fn(async () => ({ ok: true, json: async () => JSON.parse(JSON.stringify({ ok: true, row: updated })) }));
  global.fetch = fetchMock as never;
  try {
    render(<SiteDiaryList siteId="myorg-project" showRecordIds sbStommeReview sbStommeRole="foreman" bisEnabled={false} organizationLanguage="lv" />);
    const table = await screen.findByRole("table");
    const dialog = await openInspectionDetails(await within(table).findByRole("button", { name: "Pieņemšanas kontroles darbības" }));
    const file = new File(["photo"], "inspection.png", { type: "image/png" });
    fireEvent.change(dialog.getByLabelText("Pievienot foto (līdz 3 MB)"), { target: { files: [file] } });
    const before = mockPage.mock.calls.length;
    fireEvent.submit(dialog.getByRole("button", { name: "Augšupielādēt" }).closest("form")!);
    const thumbnail = await dialog.findByRole("button", { name: "Foto 3" });
    expect(within(thumbnail).getByAltText("")).toBeVisible();
    expect(fetchMock).toHaveBeenCalledWith("/api/sites/myorg-project/inspections/inspection-12/photos", expect.objectContaining({ method: "POST", headers: { Accept: "application/json" } }));
    expect(mockPage).toHaveBeenCalledTimes(before);
  } finally {
    global.fetch = originalFetch;
  }
});

it("keeps the original acceptance review revision and draft when the journal receives a newer row", async () => {
  const onReload = jest.fn();
  const onUpdated = jest.fn();
  jest.mocked(reviewSbStommeInspection).mockResolvedValue({ ok: false, notice: "conflict" });
  const { rerender } = render(<SbStommeInspectionDiaryActions siteId="myorg-project" report={inspectionReport} onReload={onReload} onUpdated={onUpdated} />);
  const dialog = await openInspectionDetails(screen.getByRole("button", { name: "Pieņemšanas kontroles darbības" }));
  fireEvent.change(dialog.getByLabelText("Piegādātājs"), { target: { value: "Mans labojums" } });
  rerender(<SbStommeInspectionDiaryActions siteId="myorg-project" report={{ ...inspectionReport, supplier: "Cita vadītāja labojums", updatedAt: new Date("2026-12-20T13:00:00Z") }} onReload={onReload} onUpdated={onUpdated} />);
  expect(dialog.getByLabelText("Piegādātājs")).toHaveValue("Mans labojums");
  fireEvent.click(dialog.getByRole("button", { name: "Saglabāt un apstiprināt" }));
  await waitFor(() => expect(reviewSbStommeInspection).toHaveBeenCalledWith(
    "myorg-project", inspectionReport.id, inspectionReport.updatedAt.toISOString(), expect.any(FormData),
  ));
  expect(onReload).toHaveBeenCalledTimes(1);
  expect(onUpdated).not.toHaveBeenCalled();
});

it.each(["foreman", "project_manager"] as const)(
  "places new entries next to refresh outside the day filter card as %s",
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
    const filters = screen.getByRole("region", { name: "Žurnāla filtri" });
    const actions = screen.getByRole("group", { name: "Žurnāla darbības" });
    const refresh = within(actions).getByRole("button", { name: "Atjaunot ierakstus" });
    const create = within(actions).getByRole("button", { name: "Jauns ieraksts" });
    expect(create.parentElement).toBe(refresh.parentElement);
    expect(actions.nextElementSibling).toBe(filters.closest('[data-slot="card"]'));
    expect(filters).not.toContainElement(refresh);
    expect(filters).not.toContainElement(create);
    expect(screen.getAllByRole("button", { name: "Atjaunot ierakstus" })).toHaveLength(1);
    expect(screen.queryByRole("button", { name: "Pievienot papildu darbu" })).not.toBeInTheDocument();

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
    await act(async () => {
      window.dispatchEvent(
        new CustomEvent(FORMA2_CHANGED, {
          detail: { siteId: "myorg-project", workCatalogChanged: true },
        }),
      );
    });
    await waitFor(() =>
      expect(mockGetConfig.mock.calls.length).toBeGreaterThan(configLoads),
    );
    expect(mockRefreshRoute).not.toHaveBeenCalled();
    expect(
      within(screen.getByRole("table")).getByText(report.Works),
    ).toBeVisible();
  },
);

it.each([
  { role: "foreman", workId: "forma2:wall", workName: "Paneļu montāža", unit: "m2" },
  { role: "project_manager", workId: "default:Apsekošana", workName: "Apsekošana", unit: "gab" },
] as const)(
  "searches works and workers when creating a diary entry from the day table as $role",
  async ({ role, workId, workName, unit }) => {
    const requestId = "02f00dad-bdb1-44d1-b281-86e4c381553c";
    const worker = { id: "worker-anna", name: "Anna", surname: "Bērziņa" };
    const files = Array.from({ length: 5 }, (_, index) =>
      new File(["photo"], `darbs-${index + 1}.jpg`, { type: "image/jpeg" }),
    );
    const receipts = files.map((_, index) => `photo-receipt-${index + 1}`);
    const photoUrls = files.map((file) => `https://utfs.io/f/${file.name}`);
    let confirmUploads!: () => void;
    const uploadsPending = new Promise<void>((resolve) => { confirmUploads = resolve; });
    mockUploadPhotos.mockImplementationOnce(async (_endpoint, options) => {
      options.onUploadProgress({ totalLoaded: files.reduce((total, file) => total + file.size, 0) * 0.6 });
      return {
        done: async (file: File) => {
          await uploadsPending;
          return { serverData: { receipt: receipts[files.indexOf(file)] } };
        },
      };
    });
    const previousRows = role === "foreman"
      ? [{ id: "existing", Date: "2026-12-17T00:00:00Z", Works: "Esošs darbs" }]
      : [];
    mockPage.mockResolvedValue({
      rows: previousRows,
      totalCount: previousRows.length,
      totalPages: 1,
      page: 1,
    });
    jest.mocked(getSbStommeDiaryEditor).mockResolvedValueOnce({
      works: [
        {
          id: "forma2:wall", name: "Paneļu montāža", label: "01 · Paneļu montāža",
          unit: "m2", kind: "forma2", cap: 10,
          ...{ remaining: 3.75 },
          position: { documentId: "doc", positionId: "wall" },
        },
        {
          id: "default:Apsekošana", name: "Apsekošana", label: "Apsekošana",
          unit: "gab", kind: "default", cap: null, position: null,
        },
        {
          id: "forma2:extra", name: "Papildu darbs", label: "Papildu darbs",
          unit: "h", kind: "forma2", additionalWork: true, cap: null,
          position: { documentId: "doc", positionId: "extra" },
        },
      ],
      locations: ["1. stāvs", "2. stāvs"],
      workers: [worker, { id: "worker-peteris", name: "Pēteris", surname: "Testa" }],
      managerName: "Jānis Vadītājs",
      today: "2026-12-17",
      requestId,
      hasWeatherLocation: true,
      entry: null,
    });
    jest.mocked(saveSbStommeDiaryEntry).mockImplementationOnce(async (_siteId, input) => {
      const savedId = input.requestId ?? requestId;
      mockPage.mockResolvedValue({
        rows: [
          ...previousRows,
          {
            id: savedId,
            Date: "2026-12-17T00:00:00Z",
            Works: workName,
            Location: "2. stāvs",
            TimeInvolved: 2.5,
            Amounts: 2,
            Units: unit,
            Comments: "Vadītāja ieraksts",
            createdBy: "Anna Bērziņa",
            Photos: photoUrls,
            sbStommeReview: { status: "pending", revision: "created-revision" },
          },
        ],
        totalCount: previousRows.length + 1,
        totalPages: 1,
        page: 1,
      });
      return { ok: true, id: savedId };
    });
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
    const create = await screen.findByRole("button", { name: "Jauns ieraksts" });
    await waitFor(() => expect(mockPage).toHaveBeenCalled());
    const pageCalls = mockPage.mock.calls.length;
    expect(getSbStommeDiaryEditor).not.toHaveBeenCalled();
    fireEvent.click(create);
    const dialog = within(await screen.findByRole("dialog", { name: "Jauns darba ieraksts" }));
    const workerSelect = await dialog.findByRole("combobox", { name: "Darbinieks" });
    expect(workerSelect).toHaveTextContent("Jānis Vadītājs");
    fireEvent.click(workerSelect);
    const workerSearch = await screen.findByPlaceholderText("Meklēt darbinieku…");
    fireEvent.change(workerSearch, { target: { value: "berzina anna" } });
    expect(screen.queryByRole("button", { name: "Pēteris Testa" })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Anna Bērziņa", exact: true }));
    expect(workerSelect).toHaveTextContent("Anna Bērziņa");

    expect(dialog.getByLabelText("Mērvienība")).toBeDisabled();
    expect(dialog.getByLabelText("Mērvienība")).toHaveValue("");
    expect(dialog.getByRole("button", { name: "Saglabāt" })).toBeDisabled();
    await chooseDiaryWork(dialog, "Papildu darbs");
    expect(dialog.getByLabelText("Mērvienība")).toBeEnabled();
    expect(dialog.getByLabelText("Mērvienība")).toHaveValue("h");
    expect(dialog.queryByText(/Atlikušais apjoms/)).not.toBeInTheDocument();

    const work = dialog.getByRole("combobox", { name: "Darbs" });
    fireEvent.click(work);
    const workSearch = await screen.findByPlaceholderText("Meklēt darbu vai Forma 2 kodu…");
    fireEvent.change(workSearch, { target: { value: "01" } });
    expect(screen.queryByRole("button", { name: "Apsekošana", exact: true })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "01 · Paneļu montāža", exact: true }));
    expect(dialog.getByText(/Atlikušais apjoms.*3,75 m2/)).toBeVisible();
    fireEvent.change(dialog.getByLabelText("Mērvienība"), { target: { value: "%" } });
    expect(dialog.getByText(/Atlikušais apjoms.*3,75 m2/)).toBeVisible();
    fireEvent.click(work);
    fireEvent.change(await screen.findByPlaceholderText("Meklēt darbu vai Forma 2 kodu…"), {
      target: { value: "apsekosana" },
    });
    expect(screen.queryByRole("button", { name: "01 · Paneļu montāža", exact: true })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Apsekošana", exact: true }));
    expect(dialog.queryByText(/Atlikušais apjoms/)).not.toBeInTheDocument();
    const workLabel = workId === "forma2:wall" ? "01 · Paneļu montāža" : workName;
    await chooseDiaryWork(dialog, workLabel);
    expect(dialog.getByLabelText("Mērvienība")).toHaveValue(unit);
    await chooseDiaryWork(dialog, "Izvēlieties darbu");
    expect(dialog.getByLabelText("Mērvienība")).toBeDisabled();
    expect(dialog.getByLabelText("Mērvienība")).toHaveValue("");
    expect(dialog.queryByText(/Atlikušais apjoms/)).not.toBeInTheDocument();
    await chooseDiaryWork(dialog, workLabel);
    expect(getSbStommeDiaryEditor).toHaveBeenCalledTimes(1);
    expect(dialog.getByLabelText("Mērvienība")).toBeEnabled();
    expect(dialog.getByLabelText("Mērvienība")).toHaveValue(unit);
    fireEvent.change(dialog.getByLabelText("Darba datums"), { target: { value: "2026-12-17" } });
    expect(dialog.getByText("Darba lokācija", { exact: true })).toBeVisible();
    const location = dialog.getByRole("combobox", { name: "Darba lokācija" });
    fireEvent.click(location);
    fireEvent.change(await screen.findByPlaceholderText("Meklēt lokāciju…"), {
      target: { value: "stavs 2" },
    });
    expect(screen.queryByRole("button", { name: "1. stāvs", exact: true })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "2. stāvs", exact: true }));
    expect(location).toHaveTextContent("2. stāvs");
    fireEvent.change(dialog.getByLabelText("Stundas"), { target: { value: "2" } });
    fireEvent.change(dialog.getByLabelText("Minūtes"), { target: { value: "30" } });
    fireEvent.change(dialog.getByLabelText("Apjoms"), { target: { value: "2" } });
    fireEvent.change(dialog.getByLabelText("Komentāri"), { target: { value: "Vadītāja ieraksts" } });
    fireEvent.change(dialog.getByLabelText("Laikapstākļi"), { target: { value: "−2 °C" } });
    const photoInput = dialog.getByLabelText("Izvēlēties foto");
    expect(photoInput).toHaveAttribute("multiple");
    fireEvent.change(photoInput, { target: { files } });
    expect(dialog.getByText("5/5")).toBeVisible();
    for (const file of files) expect(dialog.getByText(file.name)).toBeVisible();
    const previews = within(dialog.getByRole("list", { name: "Izvēlētie foto" }));
    expect(previews.getAllByAltText("")).toHaveLength(5);
    const thumbnail = previews.getByRole("button", { name: `Atvērt ${files[1].name}` });
    const previewUrl = `blob:https://example.com/${files[1].name}`;
    expect(within(thumbnail).getByAltText("")).toHaveAttribute("src", previewUrl);
    await waitFor(() => expect(dialog.getByRole("progressbar")).toHaveAttribute("value", "60"));
    expect(dialog.getByRole("button", { name: "Saglabāt" })).toBeDisabled();
    expect(dialog.getByRole("button", { name: "Atcelt" })).toBeDisabled();
    expect(dialog.getByLabelText("Komentāri")).toBeEnabled();
    expect(saveSbStommeDiaryEntry).not.toHaveBeenCalled();
    fireEvent.click(thumbnail);
    const viewer = within(screen.getByRole("dialog", { name: "Izvēlētie foto" }));
    expect(viewer.getByRole("img")).toHaveAttribute("src", previewUrl);
    fireEvent.click(viewer.getByRole("button", { name: "Nākamais foto" }));
    expect(viewer.getByRole("img")).toHaveAttribute("src", `blob:https://example.com/${files[2].name}`);
    fireEvent.click(viewer.getByRole("button", { name: "Close" }));
    await waitFor(() => expect(thumbnail).toHaveFocus());
    await act(async () => confirmUploads());
    expect(within(thumbnail).getByAltText("")).toHaveAttribute("src", previewUrl);
    expect(mockCreatePhotoPreview).toHaveBeenCalledTimes(5);
    expect(mockRevokePhotoPreview).not.toHaveBeenCalled();
    expect(dialog.getByRole("button", { name: "Saglabāt" })).toBeEnabled();
    expect(saveSbStommeDiaryEntry).not.toHaveBeenCalled();
    fireEvent.click(dialog.getByRole("button", { name: "Saglabāt" }));

    expect(getSbStommeDiaryEditor).toHaveBeenCalledWith("myorg-project", undefined);
    const uploadDraftId = mockUploadPhotos.mock.calls[0]?.[1].input.requestId;
    expect(uploadDraftId).toEqual(expect.any(String));
    await waitFor(() => expect(saveSbStommeDiaryEntry).toHaveBeenCalledWith(
      "myorg-project",
      {
        requestId: uploadDraftId, entryId: undefined, revision: undefined,
        date: "2026-12-17", workId, workerId: worker.id, location: "2. stāvs", minutes: 150,
        amount: "2", unit, comments: "Vadītāja ieraksts", weather: "−2 °C",
        photoReceipts: receipts,
      },
    ));
    expect(mockUploadPhotos).toHaveBeenCalledTimes(1);
    expect(mockUploadPhotos).toHaveBeenCalledWith("sbStommeDiaryPhotoUploader", expect.objectContaining({
      files, input: { siteId: "myorg-project", requestId: uploadDraftId },
    }));
    const table = within(await screen.findByRole("table"));
    expect(await table.findByText("Vadītāja ieraksts")).toBeVisible();
    expect(table.getByText("Anna Bērziņa")).toBeVisible();
    expect(await table.findByText("Gaida apstiprinājumu")).toBeVisible();
    if (previousRows.length) expect(table.getByText("Esošs darbs")).toBeVisible();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(mockRevokePhotoPreview).toHaveBeenCalledTimes(5);
    expect(saveSbStommeDiaryEntry).toHaveBeenCalledTimes(1);
    expect(mockPage).toHaveBeenCalledTimes(pageCalls + 1);
    expect(mockRefreshRoute).not.toHaveBeenCalled();
  },
);

it("keeps selected photos for retry and reuses confirmed uploads when saving the new entry fails", async () => {
  const requestId = "02f00dad-bdb1-44d1-b281-86e4c381553c";
  mockPage.mockResolvedValue({ rows: [], totalCount: 0, totalPages: 1, page: 1 });
  jest.mocked(getSbStommeDiaryEditor).mockResolvedValueOnce({
    works: [{
      id: "forma2:wall", name: "Paneļu montāža", label: "01 · Paneļu montāža",
      unit: "m2", kind: "forma2", cap: 10,
      position: { documentId: "doc", positionId: "wall" },
    }],
    locations: [], today: "2026-12-17", requestId,
    hasWeatherLocation: true, entry: null,
  });
  const files = Array.from({ length: 6 }, (_, index) =>
    new File(["photo"], `test-${index + 1}.png`, { type: "image/png" }),
  );
  mockUploadPhotos
    .mockResolvedValueOnce({
      done: jest.fn().mockResolvedValueOnce({ serverData: { receipt: "first-receipt" } }).mockRejectedValueOnce(new Error("Upload interrupted")),
    })
    .mockResolvedValueOnce({
      done: async () => ({ serverData: { receipt: "second-receipt" } }),
    });
  jest.mocked(saveSbStommeDiaryEntry)
    .mockResolvedValueOnce({ ok: false, message: "Atlikušais apjoms 1 m2.", workAvailability: { workId: "forma2:wall", remaining: 1 } })
    .mockResolvedValueOnce({ ok: true, id: requestId });

  render(<SiteDiaryList siteId="myorg-photos" sbStommeReview sbStommeRole="foreman" bisEnabled={false} organizationLanguage="lv" />);
  fireEvent.click(await screen.findByRole("button", { name: "Jauns ieraksts" }));
  const dialog = within(await screen.findByRole("dialog", { name: "Jauns darba ieraksts" }));
  await chooseDiaryWork(dialog, "01 · Paneļu montāža");
  const input = dialog.getByLabelText("Izvēlēties foto");
  fireEvent.change(input, { target: { files } });
  expect(dialog.getByRole("alert")).toHaveTextContent("5 fotoattēliem");
  expect(dialog.getByText("0/5")).toBeVisible();
  fireEvent.change(input, { target: { files: [new File(["text"], "invalid.txt", { type: "text/plain" })] } });
  expect(dialog.getByRole("alert")).toHaveTextContent("attēlus");
  const oversized = new File(["photo"], "large.jpg", { type: "image/jpeg" });
  Object.defineProperty(oversized, "size", { value: 16 * 1024 * 1024 + 1 });
  fireEvent.change(input, { target: { files: [oversized] } });
  expect(dialog.getByRole("alert")).toHaveTextContent("16 MB");
  fireEvent.change(input, { target: { files: files.slice(0, 2) } });
  expect(dialog.getByText("2/5")).toBeVisible();
  expect(await dialog.findByRole("alert")).toHaveTextContent("Neizdevās augšupielādēt");
  expect(saveSbStommeDiaryEntry).not.toHaveBeenCalled();
  expect(dialog.getByText(files[0].name)).toBeVisible();
  expect(dialog.getByText(files[1].name)).toBeVisible();
  expect(dialog.getByRole("button", { name: "Saglabāt" })).toBeDisabled();
  fireEvent.change(input, { target: { files: files.slice(2) } });
  expect(dialog.getByRole("alert")).toHaveTextContent("5 fotoattēliem");
  expect(dialog.getByText("2/5")).toBeVisible();
  fireEvent.click(dialog.getByRole("button", { name: "Mēģināt augšupielādēt vēlreiz" }));
  await waitFor(() => expect(dialog.getByRole("button", { name: "Saglabāt" })).toBeEnabled());
  fireEvent.click(dialog.getByRole("button", { name: "Saglabāt" }));
  expect(await dialog.findByRole("alert")).toHaveTextContent("Atlikušais apjoms");
  expect(dialog.getByText(/Atlikušais apjoms: 1 m2/)).toBeVisible();
  const uploadDraftId = mockUploadPhotos.mock.calls[0]?.[1].input.requestId;
  expect(uploadDraftId).toEqual(expect.any(String));
  expect(mockUploadPhotos).toHaveBeenLastCalledWith("sbStommeDiaryPhotoUploader", expect.objectContaining({
    files: [files[1]], input: { siteId: "myorg-photos", requestId: uploadDraftId },
  }));
  fireEvent.click(dialog.getByRole("button", { name: "Saglabāt" }));
  await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  expect(mockUploadPhotos).toHaveBeenCalledTimes(2);
  expect(saveSbStommeDiaryEntry).toHaveBeenCalledTimes(2);
  for (const [, input] of jest.mocked(saveSbStommeDiaryEntry).mock.calls) {
    expect(input).toMatchObject({
      requestId: uploadDraftId, photoReceipts: ["first-receipt", "second-receipt"],
    });
  }
});

it("keeps a failed new entry open for correction and can cancel without refreshing the diary", async () => {
  const requestId = "02f00dad-bdb1-44d1-b281-86e4c381553c";
  mockPage.mockResolvedValue({ rows: [], totalCount: 0, totalPages: 1, page: 1 });
  jest.mocked(getSbStommeDiaryEditor).mockResolvedValueOnce({
    works: [{
      id: "forma2:wall", name: "Paneļu montāža", label: "01 · Paneļu montāža",
      unit: "m2", kind: "forma2", cap: 10,
      position: { documentId: "doc", positionId: "wall" },
    }],
    locations: [], today: "2026-12-17",
    requestId,
    hasWeatherLocation: true, entry: null,
  });
  jest.mocked(saveSbStommeDiaryEntry).mockResolvedValueOnce({
    ok: false, message: "Atlikušais apjoms 1 m2.",
  });
  mockUploadPhotos.mockResolvedValueOnce({
    done: async (file: File) => ({ serverData: { receipt: `receipt-${file.name}` } }),
  });
  render(<SiteDiaryList siteId="myorg-project" sbStommeReview sbStommeRole="foreman" bisEnabled={false} organizationLanguage="lv" />);
  const create = await screen.findByRole("button", { name: "Jauns ieraksts" });
  await waitFor(() => expect(mockPage).toHaveBeenCalled());
  const pageCalls = mockPage.mock.calls.length;
  fireEvent.click(create);
  const dialog = within(await screen.findByRole("dialog", { name: "Jauns darba ieraksts" }));
  await chooseDiaryWork(dialog, "01 · Paneļu montāža");
  fireEvent.change(dialog.getByLabelText("Apjoms"), { target: { value: "2" } });
  fireEvent.click(dialog.getByRole("button", { name: "Saglabāt" }));
  expect(await dialog.findByRole("alert")).toHaveTextContent("Atlikušais apjoms 1 m2.");
  expect(dialog.getByLabelText("Apjoms")).toHaveValue("2");
  const files = ["removed.jpg", "cancel.jpg"].map((name) => new File(["photo"], name, { type: "image/jpeg" }));
  fireEvent.change(dialog.getByLabelText("Izvēlēties foto"), { target: { files } });
  await waitFor(() => expect(dialog.getByRole("button", { name: "Saglabāt" })).toBeEnabled());
  const uploadDraftId = mockUploadPhotos.mock.calls[0]?.[1].input.requestId;
  expect(uploadDraftId).toEqual(expect.any(String));
  expect(saveSbStommeDiaryEntry).toHaveBeenCalledWith("myorg-project", expect.objectContaining({ requestId: uploadDraftId }));
  fireEvent.click(dialog.getByRole("button", { name: "Noņemt removed.jpg" }));
  await waitFor(() => expect(mockDiscardPhotoUploads).toHaveBeenCalledWith("myorg-project", uploadDraftId, ["receipt-removed.jpg"]));
  expect(mockRevokePhotoPreview).toHaveBeenCalledWith("blob:https://example.com/removed.jpg");
  expect(dialog.queryByRole("button", { name: "Atvērt removed.jpg" })).not.toBeInTheDocument();
  expect(dialog.getByRole("button", { name: "Atvērt cancel.jpg" })).toBeVisible();
  fireEvent.click(dialog.getByRole("button", { name: "Atcelt" }));
  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  expect(mockRevokePhotoPreview).toHaveBeenCalledWith("blob:https://example.com/cancel.jpg");
  expect(mockRevokePhotoPreview).toHaveBeenCalledTimes(2);
  expect(mockDiscardPhotoUploads).toHaveBeenCalledWith("myorg-project", uploadDraftId, ["receipt-cancel.jpg"]);
  expect(mockPage).toHaveBeenCalledTimes(pageCalls);
  expect(saveSbStommeDiaryEntry).toHaveBeenCalledTimes(1);
  expect(mockUploadPhotos).toHaveBeenCalledTimes(1);
});

it.each([true, false])("opens the gallery directly in its project flow's view (SB Stomme: %s)", async (sbStommeReview) => {
  mockPage.mockResolvedValue({ rows: [], totalCount: 0, totalPages: 1, page: 1 });
  const siteId = `gallery-scope-${sbStommeReview}`;
  const week = { start: "2026-12-14", year: 2026, week: 51, count: 1 };
  const photo = {
    id: "gallery-photo",
    fileUrl: "https://utfs.io/f/gallery-photo",
    Comment: "Montāžas foto",
    Date: "2026-12-16T00:00:00Z",
    Location: null,
  };
  const originalFetch = global.fetch;
  const fetchGallery = jest.fn(async () => ({
    ok: true,
    json: async () => ({
      photos: [photo],
      totalCount: 1,
      ...(sbStommeReview ? { weeks: [week], activeWeek: week.start, page: 1 } : {}),
    }),
  }));
  global.fetch = fetchGallery as never;
  try {
    render(
      <SiteDiaryList
        siteId={siteId}
        sbStommeReview={sbStommeReview}
        bisEnabled={false}
        organizationLanguage="lv"
      />,
    );
    fireEvent.mouseDown(await screen.findByRole("tab", { name: "Galerija" }), { button: 0, ctrlKey: false });
    await screen.findByText("Project Photo Gallery (1 Total Photos)");
    expect(fetchGallery).toHaveBeenCalledTimes(1);
    expect(fetchGallery).toHaveBeenCalledWith(
      `/api/sites/${siteId}/photos?page=1${sbStommeReview ? "&groupBy=week" : ""}`,
      expect.objectContaining({ signal: expect.any(AbortSignal) }),
    );
    const newestWeek = screen.queryByRole("button", { name: /2026. gada 51. nedēļa/ });
    if (sbStommeReview) {
      expect(newestWeek).toHaveAttribute("aria-expanded", "true");
      expect(screen.getByAltText(photo.Comment)).toBeVisible();
    } else {
      expect(newestWeek).not.toBeInTheDocument();
    }
    expect(screen.queryByRole("button", { name: "Grupēt pa nedēļām" })).not.toBeInTheDocument();
  } finally {
    global.fetch = originalFetch;
  }
});

it("loads the SB Stomme gallery only on first opening and reuses it when returning from Days", async () => {
  mockPage.mockResolvedValue({ rows: [], totalCount: 0, totalPages: 1, page: 1 });
  const originalFetch = global.fetch;
  const fetchGallery = jest.fn(async () => ({
    ok: true,
    json: async () => ({ photos: [], totalCount: 0, weeks: [], activeWeek: null, page: 1 }),
  }));
  global.fetch = fetchGallery as never;
  try {
    render(<SiteDiaryList siteId="gallery-cache-project" sbStommeReview sbStommeRole="foreman" bisEnabled={false} organizationLanguage="lv" />);
    const gallery = await screen.findByRole("tab", { name: "Galerija" });
    expect(fetchGallery).not.toHaveBeenCalled();
    fireEvent.mouseDown(gallery, { button: 0, ctrlKey: false });
    await screen.findByText("No photos found for this site.");
    expect(fetchGallery).toHaveBeenCalledTimes(1);
    fireEvent.mouseDown(screen.getByRole("tab", { name: "Dienas" }), { button: 0, ctrlKey: false });
    fireEvent.mouseDown(gallery, { button: 0, ctrlKey: false });
    expect(await screen.findByText("No photos found for this site.")).toBeVisible();
    expect(fetchGallery).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole("button", { name: "Atjaunot ierakstus" }));
    await waitFor(() => expect(fetchGallery).toHaveBeenCalledTimes(2));
  } finally {
    global.fetch = originalFetch;
  }
});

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
  const columns = table.querySelectorAll("colgroup > col");
  const status = desktop.getByRole<HTMLTableCellElement>("columnheader", { name: "Statuss" });
  const action = desktop.getByRole<HTMLTableCellElement>("columnheader", { name: "Darbība" });
  expect(status.cellIndex + 1).toBe(action.cellIndex);
  expect(columns[status.cellIndex]).toHaveStyle({ width: "148px" });
  expect(columns[action.cellIndex]).toHaveStyle({ width: "60px" });
  const badge = await desktop.findByText("Gaida apstiprinājumu");
  expect(badge).toHaveClass("truncate", "max-w-full");
  expect(badge).toHaveAttribute("title", "Gaida apstiprinājumu");
  const dayList = table.closest('[data-slot="card"]')?.parentElement;
  expect(dayList).toHaveClass("space-y-3");
  expect(dayList).not.toHaveClass("p-2");
  expect(dayList?.parentElement).not.toHaveClass("rounded-md", "border", "bg-background");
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
    Photos: ["https://utfs.io/f/first-work-photo", "https://utfs.io/f/second-work-photo"],
    sbStommePlan: { laborNormHoursPerUnit: 0.75, hourlyCost: 21.5 },
    sbStommeReview: { status: "pending", revision: "pending-revision" },
  };
  const page = { rows: [report], totalCount: 1, totalPages: 1, page: 1 };
  mockPage.mockResolvedValue(page);
  jest
    .mocked(approveSbStommeDiaryEntry)
    .mockResolvedValue({ ok: true, revision: "approved-revision" });
  jest.mocked(getSbStommeDiaryEditor).mockResolvedValue({
    works: [
      {
        id: "forma2:mounting", name: "Stiprinājumu montāža", label: "2.16 · Stiprinājumu montāža",
        unit: "gab", kind: "forma2", cap: 20,
        position: { documentId: "doc", positionId: "mounting" },
      },
      {
        id: "forma2:other", name: "Stiprinājumu montāža", label: "3.16 · Stiprinājumu montāža",
        unit: "gab", kind: "forma2", cap: 20,
        position: { documentId: "doc", positionId: "other" },
      },
    ],
    locations: ["2. stāvs", "Noliktavas zona"],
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
      photoUrls: report.Photos,
      revision: "approved-revision",
    },
  });
  jest.mocked(saveSbStommeDiaryEntry).mockImplementation(async () => {
    mockPage.mockResolvedValue({
      ...page,
      rows: [
        {
          ...report,
          Works: "Stiprinājumu montāža",
          Comments: "Pārbaudīts objektā",
          TimeInvolved: "3.5",
          sbStommeReview: { status: "pending", revision: "edited-revision" },
        },
      ],
    });
    return { ok: true, id: report.id };
  });
  const replacement = new File(["photo"], "labots.jpg", { type: "image/jpeg" });
  mockUploadPhotos.mockResolvedValueOnce({ done: async () => ({ serverData: { receipt: "replacement-receipt" } }) });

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
  if (!trigger?.parentElement) throw new Error("Missing diary record actions");
  const statusGroup = diaryStatusGroup(trigger, layout);
  expect(statusGroup.getByText("Gaida apstiprinājumu")).toHaveClass(...pendingStatusClasses);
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
  expect(await statusGroup.findByText("Apstiprināts")).toHaveClass(...approvedStatusClasses);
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
  const work = await dialog.findByRole("combobox", { name: "Darbs" });
  expect(work).toHaveTextContent("Betonēšana");
  expect(dialog.queryByRole("combobox", { name: "Darbinieks" })).not.toBeInTheDocument();
  const location = dialog.getByRole("combobox", { name: "Darba lokācija" });
  expect(location).toHaveTextContent("1. stāvs");
  fireEvent.click(location);
  const locationPicker = within(await screen.findByRole("dialog", { name: "Darba lokācija" }));
  expect(locationPicker.getByRole("button", { name: "1. stāvs", exact: true })).toBeVisible();
  fireEvent.click(locationPicker.getByRole("button", { name: "Nav norādīta lokācija" }));
  expect(location).toHaveTextContent("Nav norādīta lokācija");
  fireEvent.click(location);
  fireEvent.change(await screen.findByPlaceholderText("Meklēt lokāciju…"), {
    target: { value: "noliktavas" },
  });
  fireEvent.click(screen.getByRole("button", { name: "Noliktavas zona", exact: true }));
  expect(location).toHaveTextContent("Noliktavas zona");
  const previews = within(dialog.getByRole("list", { name: "Pievienotie foto" }));
  expect(previews.getAllByAltText("")).toHaveLength(2);
  const thumbnail = previews.getByRole("button", { name: "Foto 2" });
  fireEvent.click(thumbnail);
  const viewer = within(screen.getByRole("dialog", { name: "Pievienotie foto" }));
  expect(viewer.getByRole("img")).toHaveAttribute("src", report.Photos[1]);
  fireEvent.click(viewer.getByRole("button", { name: "Close" }));
  await waitFor(() => expect(thumbnail).toHaveFocus());
  fireEvent.click(previews.getByRole("button", { name: "Noņemt foto 2" }));
  expect(previews.getAllByAltText("")).toHaveLength(1);
  fireEvent.change(dialog.getByLabelText("Izvēlēties foto"), { target: { files: [replacement] } });
  expect(within(previews.getByRole("button", { name: "Atvērt labots.jpg" })).getByAltText("")).toHaveAttribute("src", "blob:https://example.com/labots.jpg");
  expect(mockUploadPhotos).not.toHaveBeenCalled();
  expect(saveSbStommeDiaryEntry).not.toHaveBeenCalled();
  fireEvent.click(work);
  fireEvent.change(await screen.findByPlaceholderText("Meklēt darbu vai Forma 2 kodu…"), {
    target: { value: "2.16" },
  });
  expect(screen.queryByRole("button", { name: "3.16 · Stiprinājumu montāža", exact: true })).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "2.16 · Stiprinājumu montāža", exact: true }));
  expect(dialog.getByLabelText("Mērvienība")).toHaveValue("gab");
  expect(getSbStommeDiaryEditor).toHaveBeenCalledTimes(1);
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
      workId: "forma2:mounting",
      location: "Noliktavas zona",
      minutes: 210,
      revision: "approved-revision",
      removedPhotoUrls: [report.Photos[1]],
      photoReceipts: ["replacement-receipt"],
    }),
  );
  expect(mockUploadPhotos).toHaveBeenCalledWith("sbStommeDiaryPhotoUploader", expect.objectContaining({
    files: [replacement],
    input: { siteId: "myorg-project", entryId: report.id, requestId: "02f00dad-bdb1-44d1-b281-86e4c381553c" },
  }));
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
  expect(screen.queryByRole("button", { name: "Jauns ieraksts" })).not.toBeInTheDocument();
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
  expect(within(table).queryByRole("columnheader", { name: "Statuss" })).toBeNull();
  expect(table.closest('[data-slot="card"]')?.parentElement).toHaveClass("p-2");
  expect(screen.queryByRole("button", { name: "1 foto" })).toBeNull();
  expect(screen.queryByRole("button", { name: "Pievienot papildu darbu" })).not.toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Jauns ieraksts" })).not.toBeInTheDocument();
  const trigger = table.querySelector('[data-slot="dropdown-menu-trigger"]');
  if (!trigger) throw new Error("Missing standard diary record actions");
  fireEvent.keyDown(trigger, { key: "Enter" });
  const menu = within(await screen.findByRole("menu"));
  expect(menu.getByRole("menuitem", { name: "Rediģēt" })).toBeVisible();
  expect(menu.getByRole("menuitem", { name: "Kopēt uz datumu" })).toBeVisible();
  expect(menu.queryByRole("menuitem", { name: "Apstiprināt" })).not.toBeInTheDocument();
  expect(menu.queryByRole("menuitem", { name: "Labojumu vēsture" })).not.toBeInTheDocument();
});
