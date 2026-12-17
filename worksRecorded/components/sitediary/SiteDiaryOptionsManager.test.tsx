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
} from "@/flows/default-construction/backend/site-diary-options-actions";
import { SiteDiaryOptionsManager } from "./SiteDiaryOptionsManager";

jest.mock(
  "@/flows/default-construction/backend/site-diary-options-actions",
  () => ({
    getDefaultConstructionSiteDiaryOptions: jest.fn(),
    saveDefaultConstructionSiteDiaryOptions: jest.fn(),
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
