import { DEFAULT_CONSTRUCTION_FORMA2_ANALYTICS_KEY } from "@/flows/default-construction/lib/forma2-analytics";
import {
  entriesInPeriod,
  sumEntryMinutes,
  summarizeDiaryTasks,
} from "./diary-analysis";
import { buildSbStommeDiary } from "./diary-data";
import { diaryContentVersion } from "./diary-record";

const day = new Date("2026-12-10T00:00:00Z");
const baseRecord: Omit<
  Parameters<typeof buildSbStommeDiary>[0]["records"][number],
  "id"
> = {
  diaryNumber: 14,
  Date: day,
  Works: "Paneļu montāža",
  Location: "1. stāvs",
  Amounts: 4,
  Units: "m2",
  Comments_Custom_1: null,
  WorkersInvolved: null,
  TimeInvolved: 2,
  workerId: "worker",
  Worker: { name: "Anna", surname: "Testa" },
  sbStommeApprovedAt: day,
  sbStommeApprovedByUserId: "manager",
};

function snapshot(
  records: Array<Partial<typeof baseRecord> & { id: string }>,
  splits: string[] = [],
) {
  return buildSbStommeDiary({
    projectName: "SB Stomme",
    siteDiaryRecordsMap: null,
    analytics: {
      [DEFAULT_CONSTRUCTION_FORMA2_ANALYTICS_KEY]: {
        document: {
          id: "forma2-test",
          positions: [
            {
              id: "p1",
              code: "B11",
              name: "Paneļu montāža",
              kind: "work",
              unit: "m²",
              plannedQuantity: 100,
              laborNormHoursPerUnit: 0.75,
            },
            {
              id: "p2",
              code: "B12",
              name: "Veidņi",
              kind: "work",
              unit: "m²",
              plannedQuantity: 20,
              laborNormHoursPerUnit: 0.5,
            },
            {
              id: "p3",
              code: "M1",
              name: "Betons",
              kind: "material",
              unit: "m3",
            },
          ],
        },
        allocations: records
          .filter(({ id }) => id !== "unlinked")
          .map(({ id }) => ({
            sourceType: "work",
            sourceId: id,
            positionId: id === "other" ? "p2" : "p1",
            ...(splits.includes(id)
              ? {
                  split: {
                    mode: "percent",
                    parts: [
                      { positionId: "p1", value: 50 },
                      { positionId: "p2", value: 50 },
                    ],
                  },
                }
              : {}),
          })),
      },
    },
    records: records.map((record) => ({ ...baseRecord, ...record })),
  });
}

it("keeps historical crew duration visible while totaling only worker task time by position", () => {
  const { entries, tasks } = snapshot([
    { id: "first" },
    { id: "other", TimeInvolved: 5 },
    {
      id: "history",
      workerId: null,
      Worker: null,
      WorkersInvolved: 5,
      TimeInvolved: 10,
    },
    {
      id: "pending",
      Location: "2. stāvs",
      sbStommeApprovedByUserId: null,
      TimeInvolved: 3,
    },
  ]);
  const [assembly, formwork] = summarizeDiaryTasks(tasks, entries);
  expect(assembly).toMatchObject({
    approvedMinutes: 120,
    pendingMinutes: 180,
    historicalEntries: 1,
    measured: { quantity: 4, minutes: 120, normMinutes: 180, entryCount: 1 },
  });
  expect(formwork.approvedMinutes).toBe(300);
  expect(entries[2]).toMatchObject({
    status: "historical",
    minutes: 600,
    taskId: "p1",
  });
});

it("links an unapproved WhatsApp report to its selected Forma 2 work and shows its saved photo", () => {
  const { entries, tasks } = snapshot([
    {
      id: "unlinked",
      sbStommeApprovedAt: null,
      sbStommeApprovedByUserId: null,
      TimeInvolved: 8.25,
      Amounts: 35,
      Units: "%",
      Photos: ["https://utfs.io/f/work-photo"],
      evalMetadata: {
        sbStommeWorkForm: {
          documentId: "forma2-test",
          positionId: "p2",
          quantityKind: "percent",
        },
      },
    },
  ]);
  expect(entries[0]).toMatchObject({
    taskId: "p2",
    status: "pending",
    minutes: 495,
    quantity: 35,
    unit: "%",
    photoUrls: ["https://utfs.io/f/work-photo"],
  });
  expect(summarizeDiaryTasks(tasks, entries)[1]).toMatchObject({
    approvedMinutes: null,
    pendingMinutes: 495,
    measured: null,
  });
});

it("includes the foreman's own hours without a Forma 2 position and retains the author and notes", () => {
  const { entries } = snapshot([
    {
      id: "own-hours",
      workerId: null,
      Worker: null,
      userId: "foreman",
      User: { firstName: "Anna", lastName: "Vadītāja" },
      Works: "Objekta sagatavošana",
      TimeInvolved: 3.25,
      Comments: "Pārbaudīju objektu",
      sbStommeApprovedAt: null,
      sbStommeApprovedByUserId: null,
      evalMetadata: {
        sbStommeManagement: {
          ownWork: true,
          weather: "Sniegs",
          position: null,
        },
      },
    },
  ]);
  expect(entries[0]).toMatchObject({
    workerName: "Anna Vadītāja",
    minutes: 195,
    taskId: null,
    comments: "Pārbaudīju objektu",
    weather: "Sniegs",
    status: "pending",
  });
  expect(sumEntryMinutes(entries, "pending")).toBe(195);
});

it("shows an approval as pending again after the approved content changes in the normal diary", () => {
  const record = { ...baseRecord, id: "report" };
  const evalMetadata = { sbStommeApprovedVersion: diaryContentVersion(record) };
  expect(snapshot([{ ...record, evalMetadata }]).entries[0]?.status).toBe(
    "approved",
  );
  expect(
    snapshot([{ ...record, evalMetadata, TimeInvolved: 4 }]).entries[0]?.status,
  ).toBe("pending");
});

it("keeps shared quantities and mismatched units out of the norm comparison while adding approved hours", () => {
  const { entries, tasks } = snapshot([
    { id: "first" },
    { id: "shared", workerId: "second-worker", TimeInvolved: 3 },
    { id: "incorrect-units", Location: "3. stāvs", Units: "gab" },
    { id: "independent", Location: "4. stāvs", Amounts: 6 },
  ]);
  const [task] = summarizeDiaryTasks(tasks, entries);
  expect(task.approvedMinutes).toBe(540);
  expect(task.measured).toEqual({
    quantity: 6,
    minutes: 120,
    normMinutes: 270,
    entryCount: 1,
  });
  expect(
    entries.slice(0, 2).every(({ sharedQuantity }) => sharedQuantity),
  ).toBe(true);
});

it("counts a matching WhatsApp quantity once and allocates it by worker hours", () => {
  const form = {
    sbStommeWorkForm: { documentId: "forma2-test", positionId: "p1" },
  };
  const { entries, tasks } = snapshot([
    {
      id: "original",
      workerId: "one",
      Amounts: 10,
      TimeInvolved: 1,
      evalMetadata: form,
    },
    {
      id: "shared",
      workerId: "two",
      Amounts: 10,
      TimeInvolved: 2,
      evalMetadata: form,
    },
    {
      id: "worker-three",
      workerId: "three",
      Amounts: 10,
      TimeInvolved: 1,
      evalMetadata: form,
    },
    {
      id: "different-quantity",
      workerId: "four",
      Amounts: 11,
      TimeInvolved: 1,
      evalMetadata: form,
    },
  ]);
  expect(entries.slice(0, 3).map((entry) => entry.quantityShare)).toEqual([
    2.5, 5, 2.5,
  ]);
  expect(entries.slice(0, 3).every((entry) => entry.sharedQuantity)).toBe(true);
  expect(entries[3]).toMatchObject({ quantity: 11, sharedQuantity: false });
  expect(summarizeDiaryTasks(tasks, entries)[0].measured?.quantity).toBe(21);
});

it("leaves unlinked and split diary records separate and includes both date endpoints", () => {
  const { entries, tasks } = snapshot(
    [
      { id: "unlinked" },
      { id: "split", Date: new Date("2026-12-11T08:30:00Z") },
      { id: "later", Date: new Date("2026-12-12T00:00:00Z") },
    ],
    ["split"],
  );
  const selected = entriesInPeriod(entries, {
    from: "2026-12-10",
    through: "2026-12-11",
  });
  expect(selected.map(({ taskId }) => taskId)).toEqual([null, null]);
  expect(
    summarizeDiaryTasks(tasks, selected).map(
      ({ approvedMinutes, measured }) => [approvedMinutes, measured],
    ),
  ).toEqual([
    [null, null],
    [null, null],
  ]);
  expect(sumEntryMinutes(selected, "approved")).toBe(240);
});
