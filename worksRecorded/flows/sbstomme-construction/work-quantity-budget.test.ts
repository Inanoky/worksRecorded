import { DEFAULT_CONSTRUCTION_FORMA2_ANALYTICS_KEY } from "@/flows/default-construction/lib/forma2-analytics";
import { buildSbStommeDiary } from "./diary-data";
import { buildWorkFormCatalog, checkWorkForm, workFormData } from "./work-form";

const position = { documentId: "estimate", positionId: "p1" };
const analytics = {
  [DEFAULT_CONSTRUCTION_FORMA2_ANALYTICS_KEY]: {
    document: {
      id: position.documentId,
      positions: [
        {
          id: position.positionId,
          name: "Paneļu montāža",
          unit: "m²",
          kind: "work",
          plannedQuantity: 100,
        },
      ],
    },
  },
};
const siteDiaryRecordsMap = {
  Location: { DropDownOptions: { floor1: "1. stāvs", floor2: "2. stāvs" } },
};

function workerReport(id: string, quantity: number) {
  return {
    id,
    diaryNumber: 14,
    Date: new Date("2026-12-15T00:00:00Z"),
    Works: "Paneļu montāža",
    Location: "1. stāvs",
    Units: "m2",
    Amounts: quantity,
    TimeInvolved: 2,
    WorkersInvolved: 1,
    Comments_Custom_1: null,
    workerId: id,
    userId: null,
    Worker: null,
    sbStommeApprovedAt: null,
    sbStommeApprovedByUserId: null,
    evalMetadata: { sbStommeWorkForm: { ...position, quantityKind: "units" } },
  };
}

type Records = Parameters<typeof buildSbStommeDiary>[0]["records"];

function catalogFor(records: Records) {
  const catalog = buildWorkFormCatalog({
    name: "SB Stomme",
    schema: null,
    analytics,
    siteDiaryRecordsMap,
    records,
  });
  if (!catalog) throw new Error("Expected the project work catalog");
  return catalog;
}

function inputFor(
  catalog: ReturnType<typeof catalogFor>,
  quantity: string,
  location = 0,
) {
  return {
    work_date: "2026-12-15",
    work: catalog.work[0].option.id,
    location: catalog.locations[location].option.id,
    duration_choice: "120",
    quantity_kind: "units",
    quantity,
  };
}

it("warns in WhatsApp when precisely ten percent of the position remains", () => {
  const above = workFormData(catalogFor([workerReport("one", 89)]));
  expect(above.work_options[0].description).not.toContain("Tuvojas limits");

  const catalog = catalogFor([workerReport("one", 90)]);
  const data = workFormData(catalog, inputFor(catalog, "8"));
  expect(data.work_options[0].description).toContain("Tuvojas limits");
  expect(data.quantity_hint).toContain("Atlikums 10 m²");
});

it("reserves pending measured work and lets three workers share the complete quantity once", () => {
  const reports = [workerReport("one", 100), workerReport("two", 100)];
  const catalog = catalogFor(reports);
  expect(checkWorkForm(catalog, inputFor(catalog, "100"))).toMatchObject({
    submission: { quantity: 100, minutes: 120 },
  });
  expect(checkWorkForm(catalog, inputFor(catalog, "1", 1))).toMatchObject({
    error: expect.stringContaining("atlikumu (0 m²)"),
  });

  const snapshot = buildSbStommeDiary({
    projectName: "SB Stomme",
    analytics,
    siteDiaryRecordsMap,
    records: [...reports, workerReport("three", 100)],
  });
  expect(snapshot.tasks[0]).toMatchObject({
    quantityBudget: { used: 100, remaining: 0, status: "full" },
  });
  expect(snapshot.entries.map((entry) => entry.minutes)).toEqual([
    120, 120, 120,
  ]);
});

it("reduces the same remaining position quantity when a foreman logs measured work on the web", () => {
  const { evalMetadata: _previous, ...fields } = workerReport(
    "manager-report",
    35,
  );
  const records = [
    workerReport("one", 60),
    {
      ...fields,
      workerId: null,
      userId: "manager",
      evalMetadata: {
        sbStommeManagement: { ownWork: true, weather: null, position },
      },
    },
  ];
  const catalog = catalogFor(records);
  expect(catalog.work[0].remaining).toBe(5);
  expect(checkWorkForm(catalog, inputFor(catalog, "5", 1))).toMatchObject({
    submission: { quantity: 5 },
  });
  expect(checkWorkForm(catalog, inputFor(catalog, "6", 1))).toMatchObject({
    error: expect.stringContaining("atlikumu (5 m²)"),
  });
});
