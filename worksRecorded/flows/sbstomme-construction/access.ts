import "server-only";
import type { Prisma } from "@prisma/client";
import { SB_STOMME_ORGANIZATION_ID } from "@/flows/default-construction/sb-stomme-inline-plan/model";
import { organizationWorkerWhere } from "@/lib/flows/worker-organization-scope";
import { canAccessFlowConfigAdmin } from "@/lib/production-flow/config";
import type { ProjectActor } from "./permissions";
import { hasSbStommeAssignment } from "./scope";
import { type WorkerLanguage, workerLanguage } from "./whatsapp-language";

export type Principal = { kind: "user" | "worker"; id: string };

export type SbStommeWorkerProject = {
  id: string;
  name: string;
  language: WorkerLanguage;
  selected?: boolean;
};

type ProjectAccess = {
  organizationId: string;
  actor: ProjectActor;
  language?: WorkerLanguage;
};

function readOrganizationWorker(
  db: Prisma.TransactionClient,
  organizationId: string,
  workerId: string,
) {
  return db.workers.findFirst({
    where: { id: workerId, ...organizationWorkerWhere(organizationId) },
    select: { whatsappLanguage: true },
  });
}

export function projectInitialValues(projects: SbStommeWorkerProject[]) {
  const selected = projects.length === 1 ? projects[0] : projects.find((project) => project.selected);
  return selected ? { project_id: selected.id } : {};
}

export async function listSbStommeManagerProjects(
  db: Prisma.TransactionClient,
  organizationId: string,
  userId: string,
): Promise<SbStommeWorkerProject[]> {
  if (organizationId !== SB_STOMME_ORGANIZATION_ID || !userId) return [];
  // Match readApprovedProjectActor in one project query. An explicit membership
  // (even a pending one) takes precedence over ownership or admin access.
  const member = { userId, workerId: null };
  const [assignment, manager] = await Promise.all([
    db.flowAssignment.findUnique({ where: { organizationId } }),
    db.user.findFirst({
      where: { id: userId, organizationId, status: "active" },
      select: {
        lastSelectedSiteIdforWhatsapp: true,
        organization: {
          select: {
            sites: {
              where: {
                organizationId,
                OR: [
                  {
                    sbStommeProjectMembers: {
                      some: {
                        ...member,
                        role: { in: ["project_manager", "foreman"] },
                        approvedAt: { not: null },
                        approvedByUserId: { not: null },
                      },
                    },
                  },
                  {
                    ...(canAccessFlowConfigAdmin(userId) ? {} : { userId }),
                    sbStommeProjectMembers: { none: member },
                  },
                ],
              },
              orderBy: [{ name: "asc" }, { id: "asc" }],
              select: { id: true, name: true },
            },
          },
        },
      },
    }),
  ]);
  if (!manager?.organization || !hasSbStommeAssignment(assignment, organizationId)) return [];
  return manager.organization.sites.map(({ id, name }) => ({
    id, name, language: "lv", selected: id === manager.lastSelectedSiteIdforWhatsapp,
  }));
}

export async function listSbStommeWorkerProjects(
  db: Prisma.TransactionClient,
  organizationId: string | null,
  workerId: string,
): Promise<SbStommeWorkerProject[]> {
  if (!organizationId || !workerId) return [];
  const [assignment, worker] = await Promise.all([
    db.flowAssignment.findUnique({ where: { organizationId } }),
    readOrganizationWorker(db, organizationId, workerId),
  ]);
  if (!worker || !hasSbStommeAssignment(assignment, organizationId)) return [];
  const sites = await db.site.findMany({
    where: { organizationId },
    orderBy: [{ name: "asc" }, { id: "asc" }],
    select: { id: true, name: true },
  });
  const language = workerLanguage(worker.whatsappLanguage);
  return sites.map((site) => ({ ...site, language }));
}

export async function approvedActor(
  db: Prisma.TransactionClient,
  siteId: string,
  principal: Principal,
  expectedOrganizationId?: string,
): Promise<ProjectAccess | null> {
  if (!siteId || !principal.id) return null;
  const site = await db.site.findUnique({
    where: { id: siteId },
    select: { organizationId: true },
  });
  const organizationId = site?.organizationId;
  if (
    !organizationId ||
    (expectedOrganizationId !== undefined &&
      expectedOrganizationId !== organizationId)
  )
    return null;
  const assignment = await db.flowAssignment.findUnique({
    where: { organizationId },
  });
  if (!hasSbStommeAssignment(assignment, organizationId)) return null;
  if (principal.kind === "worker") {
    const worker = await readOrganizationWorker(db, organizationId, principal.id);
    return worker ? {
      organizationId,
      actor: { role: "worker", siteId, workerId: principal.id },
      language: workerLanguage(worker.whatsappLanguage),
    } : null;
  }
  return readApprovedProjectActor(db, siteId, organizationId, principal);
}

export async function readApprovedProjectActor(
  db: Prisma.TransactionClient,
  siteId: string,
  organizationId: string,
  principal: Principal,
): Promise<ProjectAccess | null> {
  if (principal.kind !== "user") return null;
  const member = await db.sbStommeProjectMember.findFirst({
    where: {
      siteId,
      site: { organizationId },
      userId: principal.id,
      workerId: null,
      user: { organizationId, status: "active" },
    },
    select: {
      role: true,
      approvedAt: true,
      approvedByUserId: true,
    },
  });
  if (!member) {
    const userId = principal.id;
    const managedSite = await db.site.findFirst({
      where: {
        id: siteId,
        organizationId,
        ...(canAccessFlowConfigAdmin(userId) ? {} : { userId }),
        organization: { users: { some: { id: userId, status: "active" } } },
      },
      select: { id: true },
    });
    if (!managedSite) return null;
    return {
      organizationId,
      actor: { role: "project_manager" as const, siteId, userId },
    };
  }
  if (!member.approvedAt || !member.approvedByUserId || member.role === "worker")
    return null;
  return {
    organizationId,
    actor: { role: member.role, siteId, userId: principal.id },
  };
}
