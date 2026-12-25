import type { SbStommeProjectRole } from "@prisma/client";

export type ManagerRole = Exclude<SbStommeProjectRole, "worker">;
export type ProjectActor =
  | { role: ManagerRole; userId: string; siteId: string }
  | { role: "worker"; workerId: string; siteId: string };

export const roleNames = {
  worker: "Darbinieks",
  foreman: "Darbu vadītājs",
  project_manager: "Projekta vadītājs",
} satisfies Record<SbStommeProjectRole, string>;

export function canManageMember(
  actor: ProjectActor,
  targetUserId: string,
) {
  return actor.role === "project_manager" && targetUserId !== actor.userId;
}

export function projectPermissions(actor: ProjectActor) {
  const manager = actor.role !== "worker";
  return {
    web: manager,
    approveWork: manager,
    seeCosts: manager,
    changeForma2: actor.role === "project_manager",
  };
}

export function canChangeEntry(
  actor: ProjectActor,
  entry: {
    siteId: string;
    workerId: string | null;
    sbStommeApprovedAt: Date | null;
  },
  action: "edit" | "delete" | "approve",
) {
  if (actor.siteId !== entry.siteId) return false;
  if (actor.role !== "worker") return true;
  return (
    action === "edit" &&
    actor.workerId === entry.workerId &&
    entry.sbStommeApprovedAt === null
  );
}
