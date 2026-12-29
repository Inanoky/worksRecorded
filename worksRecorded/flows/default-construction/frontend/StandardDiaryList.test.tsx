import { fireEvent, render, screen, within } from "@testing-library/react";
import constructionConfig from "@/components/sitediary/configs/defaultConfig.json";
import type { LimeniProjectSnapshot } from "@/flows/default-construction/visual/project-snapshot-store";
import {
  mockConstructionDiary,
  mockConstructionFilterOptions,
  mockFilledDays,
  mockGetConfig,
  mockMedia,
  mockPage,
  SiteDiaryList,
} from "@/test/fixtures/site-diary-list";

jest.mock("@/flows/ztc-production/backend/actions", () => ({}));

beforeEach(() => {
  jest.clearAllMocks();
});

it("filters and clears a cached standard construction diary without fetching a page or filled days", async () => {
  const initial = {
    version: "standard",
    settings: { siteId: "standard", organizationId: "org" },
    config: constructionConfig,
    diary: {
      rows: [
        {
          id: "one",
          Date: new Date("2026-11-06"),
          Works: "Standard cached work",
          Location: "Area A",
          Units: "m2",
          Amounts: "10",
          createdBy: "Worker",
          Photos: [],
        },
      ],
      mediaPhotos: [],
    },
  } as unknown as LimeniProjectSnapshot;
  render(
    <SiteDiaryList
      siteId="standard"
      limeniClientDiary
      initialLimeniProject={initial}
      bisEnabled={false}
      organizationLanguage="lv"
    />,
  );
  await screen.findAllByText("Standard cached work");
  expect(
    screen.getByRole("button", { name: "Rādīt projekta kopsavilkumu" }),
  ).toBeVisible();
  const table = within(screen.getByRole("table"));
  expect(
    table.queryByRole("columnheader", { name: "Laika norma" }),
  ).not.toBeInTheDocument();
  expect(table.getByRole("columnheader", { name: "Darbība" })).toHaveStyle({
    width: "100px",
  });
  expect(table.getByRole("columnheader", { name: "Amounts" })).toHaveStyle({
    width: "70px",
  });
  expect(table.queryByText("Worker")).not.toBeInTheDocument();
  fireEvent.change(screen.getByPlaceholderText("Meklēt pēc atslēgvārda…"), {
    target: { value: "Area A" },
  });
  fireEvent.click(screen.getByText("Notīrīt filtrus"));
  fireEvent.click(screen.getByRole("tab", { name: /Kalend/ }));
  expect(mockPage).not.toHaveBeenCalled();
  expect(mockGetConfig).not.toHaveBeenCalled();
  expect(mockMedia).not.toHaveBeenCalled();
  expect(mockFilledDays).not.toHaveBeenCalled();
});

it.each([
  ["Default Construction", false],
  ["ProDev", true],
])("filters the full %s diary with multiple work and location selections", async (_flow, prodevBisReview) => {
  const makeRow = (id: string, date: string, Works: string, Location: string, Comments: string) => ({
    id, Date: new Date(`${date}T12:00:00`), Works, Location, Comments, Photos: [],
  });
  const recent = makeRow("recent", "2026-11-06", "Recent work", "Roof", "Recent diary note");
  const older = [
    makeRow("old-a", "2026-10-19", "Concrete", "Basement", "Older concrete note"),
    makeRow("old-b", "2026-10-18", "Masonry", "Floor 2", "Older masonry note"),
    makeRow("old-c", "2026-10-17", "Concrete", "Roof", "Excluded roof note"),
  ];
  mockConstructionFilterOptions.mockResolvedValue({
    works: ["Recent work", "Concrete", "Masonry"],
    locations: ["Roof", "Basement", "Floor 2"],
  });
  mockConstructionDiary.mockResolvedValue({ rows: [recent, ...older], mediaPhotos: [] });
  const initial = {
    version: "bootstrap:standard",
    bootstrap: true,
    settings: { siteId: "standard", organizationId: "org" },
    config: {
      ...constructionConfig,
      otherSettings: { ...constructionConfig.otherSettings, prodevBisReview },
    },
    diary: { rows: [recent], mediaPhotos: [] },
  } as unknown as LimeniProjectSnapshot;
  render(
    <SiteDiaryList
      siteId="standard"
      limeniClientDiary
      showRecordIds={!prodevBisReview}
      initialLimeniProject={initial}
      bisEnabled={false}
      organizationLanguage="en"
    />,
  );
  await screen.findAllByText("Recent diary note");
  expect(mockConstructionDiary).not.toHaveBeenCalled();

  const works = screen.getByRole("combobox", { name: "Filter by works" });
  fireEvent.click(works);
  const concrete = await screen.findByRole("button", { name: "Concrete" });
  fireEvent.click(concrete);
  fireEvent.click(screen.getByRole("button", { name: "Masonry" }));
  expect(concrete).toHaveAttribute("aria-pressed", "true");
  expect(screen.getByRole("button", { name: "Masonry" })).toHaveAttribute("aria-pressed", "true");
  fireEvent.click(works);

  const location = screen.getByRole("combobox", { name: "Filter by floor/location" });
  fireEvent.click(location);
  fireEvent.click(screen.getByRole("button", { name: "Basement" }));
  fireEvent.click(screen.getByRole("button", { name: "Floor 2" }));
  fireEvent.click(location);

  expect((await screen.findAllByText("Older concrete note")).length).toBeGreaterThan(0);
  expect(screen.getAllByText("Older masonry note").length).toBeGreaterThan(0);
  expect(screen.queryByText("Excluded roof note")).not.toBeInTheDocument();
  expect(screen.queryByText("Recent diary note")).not.toBeInTheDocument();
  expect(mockConstructionFilterOptions).toHaveBeenCalledWith("standard");
  expect(mockConstructionDiary).toHaveBeenCalledWith("standard");
  expect(mockPage).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "Clear filters" }));
  expect((await screen.findAllByText("Recent diary note")).length).toBeGreaterThan(0);
  expect(mockConstructionDiary).toHaveBeenCalledTimes(1);
});
