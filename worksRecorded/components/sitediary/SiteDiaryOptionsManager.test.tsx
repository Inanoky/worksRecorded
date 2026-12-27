import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import {
  getDefaultConstructionSiteDiaryOptions,
  saveDefaultConstructionSiteDiaryOptions,
  saveSbStommeInspectionProblems,
} from "@/flows/default-construction/backend/site-diary-options-actions";
import { SiteDiaryOptionsManager } from "./SiteDiaryOptionsManager";

jest.mock(
  "@/flows/default-construction/backend/site-diary-options-actions",
  () => ({
    getDefaultConstructionSiteDiaryOptions: jest.fn(),
    saveDefaultConstructionSiteDiaryOptions: jest.fn(),
    saveSbStommeInspectionProblems: jest.fn(),
  }),
);

const options: Awaited<
  ReturnType<typeof getDefaultConstructionSiteDiaryOptions>
> = {
  locations: ["1. stāvs"],
  units: ["m3"],
  productivity: {
    version: 4,
    works: [
      {
        work: "1 Betonēšana",
        unit: "m3",
        laborNormHoursPerUnit: 0.6,
        hourlyCost: 18,
        source: {
          type: "forma2",
          documentId: "forma2",
          positionId: "p1",
          ownedByForma2: true,
        },
      },
    ],
  },
  sbStommeWorkPlans: {},
};

it("adds, edits and deletes individual WhatsApp inspection problem rows", async () => {
  jest.mocked(getDefaultConstructionSiteDiaryOptions).mockResolvedValue({
    ...options,
    sbStommeInspectionProblems: ["Bojāta palete", "Nepareizs marķējums"],
  });
  const save = jest
    .mocked(saveSbStommeInspectionProblems)
    .mockResolvedValueOnce({ ok: true, titles: ["Nepareiza etiķete", "Atlīmēta etiķete"] })
    .mockResolvedValueOnce({ ok: true, titles: [] });
  const onSaved = jest.fn();
  render(
    <SiteDiaryOptionsManager
      siteId="myorg-project"
      organizationLanguage="lv"
      sbStommePlanning
      onSaved={onSaved}
    />,
  );
  fireEvent.click(screen.getByRole("button", { name: "Lokācijas/Darbi" }));
  const dialog = within(screen.getByRole("dialog"));
  fireEvent.mouseDown(dialog.getByRole("tab", { name: "Biežākās problēmas" }), { button: 0 });
  const first = await dialog.findByRole("textbox", { name: "Problēma 1" });
  const second = dialog.getByRole("textbox", { name: "Problēma 2" });
  expect(first).toHaveValue("Bojāta palete");
  expect(second).toHaveValue("Nepareizs marķējums");
  const saveButton = dialog.getByRole("button", { name: "Saglabāt problēmas" });
  expect(saveButton).toBeDisabled();

  fireEvent.click(dialog.getByRole("button", { name: "Dzēst problēmu 1" }));
  expect(first).not.toBeInTheDocument();
  expect(dialog.getByRole("textbox", { name: "Problēma 1" })).toBe(second);
  fireEvent.change(second, { target: { value: "  Nepareiza etiķete" } });
  fireEvent.click(dialog.getByRole("button", { name: "Pievienot problēmu" }));
  const added = dialog.getByRole("textbox", { name: "Problēma 2" });
  expect(added).toHaveFocus();
  expect(saveButton).toBeDisabled();
  fireEvent.change(added, { target: { value: "Atlīmēta etiķete  " } });
  fireEvent.click(saveButton);
  await waitFor(() => expect(added).toHaveValue("Atlīmēta etiķete"));
  expect(save).toHaveBeenNthCalledWith(
    1,
    "myorg-project",
    ["Nepareiza etiķete", "Atlīmēta etiķete"],
    ["Bojāta palete", "Nepareizs marķējums"],
  );
  expect(second).toHaveValue("Nepareiza etiķete");
  expect(saveButton).toBeDisabled();

  fireEvent.click(dialog.getByRole("button", { name: "Dzēst problēmu 1" }));
  fireEvent.click(dialog.getByRole("button", { name: "Dzēst problēmu 1" }));
  expect(dialog.queryAllByRole("textbox")).toHaveLength(0);
  fireEvent.click(saveButton);
  await waitFor(() => expect(saveButton).toBeDisabled());
  expect(save).toHaveBeenNthCalledWith(
    2,
    "myorg-project",
    [],
    ["Nepareiza etiķete", "Atlīmēta etiķete"],
  );
  expect(saveDefaultConstructionSiteDiaryOptions).not.toHaveBeenCalled();
  expect(onSaved).not.toHaveBeenCalled();
});

it("only shows the inspection problem tab on SB Stomme projects", async () => {
  jest.mocked(getDefaultConstructionSiteDiaryOptions).mockResolvedValue(options);
  render(<SiteDiaryOptionsManager siteId="other-project" organizationLanguage="lv" />);
  fireEvent.click(screen.getByRole("button", { name: "Lokācijas/Darbi" }));
  const dialog = within(screen.getByRole("dialog"));
  expect(await dialog.findByText("1. stāvs")).toBeVisible();
  expect(dialog.queryByRole("tab", { name: "Biežākās problēmas" })).not.toBeInTheDocument();
});

it("enters an initially empty SB Stomme time norm and planned hourly cost on an imported work", async () => {
  jest
    .mocked(getDefaultConstructionSiteDiaryOptions)
    .mockResolvedValue(options);
  jest
    .mocked(saveDefaultConstructionSiteDiaryOptions)
    .mockResolvedValue(options);
  const onSaved = jest.fn();
  render(
    <SiteDiaryOptionsManager
      siteId="myorg-project"
      organizationLanguage="lv"
      sbStommePlanning
      onSaved={onSaved}
    />,
  );

  fireEvent.click(screen.getByRole("button", { name: "Lokācijas/Darbi" }));
  const dialog = within(
    screen.getByRole("dialog", { name: "Pārvaldīt opcijas" }),
  );
  fireEvent.mouseDown(dialog.getByRole("tab", { name: "Darbi" }), {
    button: 0,
  });
  const norm = await dialog.findByRole("textbox", {
    name: "Laika norma · 1 Betonēšana",
  });
  const cost = dialog.getByRole("textbox", {
    name: "Plānotā stundas izmaksa · 1 Betonēšana",
  });
  expect(norm).toHaveValue("");
  expect(cost).toHaveValue("");
  fireEvent.change(norm, { target: { value: "0,75" } });
  fireEvent.change(cost, { target: { value: "21,50" } });
  fireEvent.click(dialog.getByRole("button", { name: "Saglabāt" }));

  await waitFor(() => expect(onSaved).toHaveBeenCalledTimes(1));
  expect(saveDefaultConstructionSiteDiaryOptions).toHaveBeenCalledWith({
    siteId: "myorg-project",
    locations: ["1. stāvs"],
    sbStommePlanning: true,
    works: [
      expect.objectContaining({
        work: "1 Betonēšana",
        laborNormHoursPerUnit: 0.6,
        hourlyCost: 18,
        sbStommePlan: { laborNormHoursPerUnit: 0.75, hourlyCost: 21.5 },
      }),
    ],
  });
});
