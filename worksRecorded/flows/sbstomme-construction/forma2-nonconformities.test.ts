import {
  readSbStommeForma2Nonconformities,
  SB_STOMME_FORMA2_NONCONFORMITIES_KEY,
  type SbStommeForma2Nonconformity,
  sbStommeNonconformityCost,
  sbStommeNonconformityTotal,
} from "./forma2-nonconformities";

const record: SbStommeForma2Nonconformity = {
  id: "ed55c513-a179-4ac8-930e-73b3e853566b",
  revision: 1,
  description: "Nepareizi uzstādīti paneļi",
  quantity: 12.5,
  unit: "m2",
  pricing: { kind: "hourly", hours: 3.5, rate: 42 },
  createdAt: "2026-12-18T10:00:00.000Z",
  updatedAt: "2026-12-18T10:00:00.000Z",
  createdBy: "manager",
  updatedBy: "manager",
};

it("calculates fixed, per-unit and hourly repair expenses independently of the affected measurement", () => {
  expect(sbStommeNonconformityCost(record)).toBe(147);
  expect(
    sbStommeNonconformityCost({
      ...record,
      pricing: { kind: "unit", rate: 18 },
    }),
  ).toBe(225);
  expect(
    sbStommeNonconformityCost({
      ...record,
      pricing: { kind: "fixed", amount: 90 },
    }),
  ).toBe(90);
  expect(
    sbStommeNonconformityCost({
      ...record,
      pricing: { kind: "hourly", hours: 3, rate: 0.335 },
    }),
  ).toBe(1.01);
  expect(
    sbStommeNonconformityCost({
      ...record,
      pricing: { kind: "fixed", amount: null },
    }),
  ).toBeNull();
  expect(
    sbStommeNonconformityTotal([
      record,
      { ...record, pricing: { kind: "fixed", amount: 90 } },
      { ...record, pricing: { kind: "fixed", amount: null } },
    ]),
  ).toBe(237);
});

it("reads existing records alongside a Forma 2 estimate and accepts projects created before this feature", () => {
  expect(
    readSbStommeForma2Nonconformities({
      defaultConstructionForma2: { version: 1 },
    }),
  ).toEqual([]);
  expect(
    readSbStommeForma2Nonconformities({
      defaultConstructionForma2: { version: 1 },
      [SB_STOMME_FORMA2_NONCONFORMITIES_KEY]: [record],
    }),
  ).toEqual([record]);
});
