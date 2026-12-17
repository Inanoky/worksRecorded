import { fireEvent, render, screen, within } from "@testing-library/react";
import constructionConfig from "@/components/sitediary/configs/defaultConfig.json";
import type { LimeniProjectSnapshot } from "@/flows/default-construction/visual/project-snapshot-store";
import {
  mockFilledDays,
  mockGetConfig,
  mockMedia,
  mockPage,
  SiteDiaryList,
} from "@/test/fixtures/site-diary-list";

jest.mock("@/flows/ztc-production/backend/actions", () => ({}));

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
  const table = within(screen.getByRole("table"));
  expect(
    table.queryByRole("columnheader", { name: "Laika norma" }),
  ).not.toBeInTheDocument();
  expect(table.getByRole("columnheader", { name: "Darbība" })).toHaveStyle({
    width: "100px",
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
