import {
  canChangeEntry,
  canManageMember,
  type ProjectActor,
  projectPermissions,
} from "./permissions";

const worker = { role: "worker", workerId: "w", siteId: "s" } as const;
const foreman = { role: "foreman", userId: "f", siteId: "s" } as const;
const manager = { role: "project_manager", userId: "m", siteId: "s" } as const;
const own = { workerId: "w", siteId: "s", sbStommeApprovedAt: null };

it("allows only own pending corrections for WhatsApp workers", () => {
  expect(canChangeEntry(worker, own, "edit")).toBe(true);
  expect(canChangeEntry(worker, { ...own, workerId: "other" }, "edit")).toBe(
    false,
  );
  expect(
    canChangeEntry(worker, { ...own, sbStommeApprovedAt: new Date() }, "edit"),
  ).toBe(false);
  expect(canChangeEntry(worker, own, "delete")).toBe(false);
  expect(canChangeEntry(worker, own, "approve")).toBe(false);
  expect(canManageMember(worker, { kind: "worker", id: "w" })).toBe(false);
  expect(
    Object.values(projectPermissions(worker)).every((value) => !value),
  ).toBe(true);
});

it.each<ProjectActor>([foreman, manager])(
  "permits managers to supervise only their project",
  (actor) => {
    expect(canChangeEntry(actor, own, "approve")).toBe(true);
    expect(
      canChangeEntry(actor, { ...own, sbStommeApprovedAt: new Date() }, "edit"),
    ).toBe(true);
    expect(canChangeEntry(actor, own, "delete")).toBe(true);
    expect(canChangeEntry(actor, { ...own, siteId: "other" }, "edit")).toBe(
      false,
    );
    expect(canManageMember(actor, { kind: "worker", id: "w" })).toBe(true);
    expect(projectPermissions(actor).seeCosts).toBe(true);
  },
);

it("reserves manager grants and budget changes for project managers", () => {
  expect(canManageMember(manager, { kind: "user", id: "f" })).toBe(true);
  expect(canManageMember(manager, { kind: "user", id: "m" })).toBe(false);
  expect(canManageMember(foreman, { kind: "user", id: "m" })).toBe(false);
  expect(projectPermissions(foreman).changeForma2).toBe(false);
  expect(projectPermissions(manager).changeForma2).toBe(true);
});
