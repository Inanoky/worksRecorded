"use server";

import type { Prisma } from "@prisma/client";
import { z } from "zod";
import { approvedActor } from "@/flows/sbstomme-construction/access";
import {
  canManageMember,
  type ManagerRole,
  projectPermissions,
} from "@/flows/sbstomme-construction/permissions";
import {
  type WorkerLanguage,
  workerLanguage,
  workerLanguageSchema,
} from "@/flows/sbstomme-construction/whatsapp-language";
import { prisma } from "@/lib/utils/db";
import { requireUser } from "@/lib/utils/requireUser";

const changeSchema = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("worker"),
    id: z.string().min(1),
    role: z.literal("worker").nullable(),
  }),
  z.object({
    kind: z.literal("user"),
    id: z.string().min(1),
    role: z.enum(["foreman", "project_manager"]).nullable(),
  }),
]);

export type MemberChange = z.infer<typeof changeSchema>;

function availableWorkers(
  organizationId: string,
  siteId: string,
  role: ManagerRole,
): Prisma.workersWhereInput {
  return role === "project_manager"
    ? { organizationId }
    : {
        organizationId,
        OR: [
          { siteId },
          {
            sbStommeProjectMemberships: {
              some: { siteId, role: "worker", userId: null },
            },
          },
        ],
      };
}

async function manager(
  db: Prisma.TransactionClient,
  siteId: string,
  userId: string,
) {
  const access = await approvedActor(db, siteId, { kind: "user", id: userId });
  if (!access || access.actor.role === "worker")
    throw new Error("Nav piekļuves projektam.");
  return { organizationId: access.organizationId, actor: access.actor };
}

export async function getSbStommeTeam(siteId: string) {
  const { id } = await requireUser();
  return prisma.$transaction(
    async (tx) => {
      const { organizationId, actor } = await manager(tx, siteId, id);
      const memberships = {
        where: {
          siteId,
          approvedAt: { not: null },
          approvedByUserId: { not: null },
        },
        select: { role: true, approvedAt: true },
      };
      const workers = await tx.workers.findMany({
        where: availableWorkers(organizationId, siteId, actor.role),
        orderBy: [{ surname: "asc" }, { name: "asc" }],
        select: {
          id: true,
          name: true,
          surname: true,
          phone: true,
          sbStommeProjectMemberships: {
            where: { siteId, userId: null, role: "worker" },
            select: {
              approvedAt: true,
              approvedByUserId: true,
              whatsappLanguage: true,
              canSubmitInspection: true,
            },
          },
        },
      });
      const users =
        actor.role === "project_manager"
          ? await tx.user.findMany({
              where: { organizationId, status: "active" },
              orderBy: [{ lastName: "asc" }, { firstName: "asc" }],
              select: {
                id: true,
                firstName: true,
                lastName: true,
                email: true,
                sbStommeProjectMemberships: {
                  ...memberships,
                  where: {
                    ...memberships.where,
                    workerId: null,
                    role: { not: "worker" },
                  },
                },
              },
            })
          : [];
      return {
        actor,
        permissions: projectPermissions(actor),
        workers: workers.map((worker) => {
          const membership = worker.sbStommeProjectMemberships.at(0);
          return {
            id: worker.id,
            name:
              [worker.name, worker.surname].filter(Boolean).join(" ") ||
              "Darbinieks",
            phone: worker.phone,
            approvedAt: membership?.approvedByUserId
              ? membership.approvedAt
              : null,
            whatsappLanguage: workerLanguage(membership?.whatsappLanguage),
            canSubmitInspection: Boolean(
              membership?.approvedAt && membership.approvedByUserId && membership.canSubmitInspection,
            ),
          };
        }),
        users: users.map((user) => ({
          id: user.id,
          name:
            [user.firstName, user.lastName].filter(Boolean).join(" ") ||
            user.email,
          email: user.email,
          role: user.sbStommeProjectMemberships.at(0)?.role ?? null,
        })),
      };
    },
    { isolationLevel: "RepeatableRead" },
  );
}

export async function setSbStommeWorkerLanguage(
  siteId: string,
  workerId: string,
  language: WorkerLanguage,
) {
  const { id } = await requireUser();
  const whatsappLanguage = workerLanguageSchema.parse(language);
  await prisma.$transaction(
    async (tx) => {
      const { organizationId, actor } = await manager(tx, siteId, id);
      if (!canManageMember(actor, { kind: "worker", id: workerId }))
        throw new Error("Valodu nevar mainīt.");
      const worker = await tx.workers.findFirst({
        where: {
          id: workerId,
          ...availableWorkers(organizationId, siteId, actor.role),
        },
        select: { id: true },
      });
      if (!worker) throw new Error("Darbinieks nav pieejams.");
      await tx.sbStommeProjectMember.upsert({
        where: { siteId_workerId: { siteId, workerId: worker.id } },
        create: {
          siteId,
          workerId: worker.id,
          role: "worker",
          whatsappLanguage,
        },
        update: { whatsappLanguage },
      });
    },
    { isolationLevel: "Serializable" },
  );
}

export async function setSbStommeMember(siteId: string, input: MemberChange) {
  const user = await requireUser();
  const target = changeSchema.parse(input);
  await prisma.$transaction(
    async (tx) => {
      const { organizationId, actor } = await manager(tx, siteId, user.id);
      if (!canManageMember(actor, target))
        throw new Error("Lomu nevar mainīt.");
      const worker = target.kind === "worker";
      const person = worker
        ? await tx.workers.findFirst({
            where: {
              id: target.id,
              ...availableWorkers(organizationId, siteId, actor.role),
            },
            select: { id: true, phone: true },
          })
        : await tx.user.findFirst({
            where: { id: target.id, organizationId, status: "active" },
            select: { id: true },
          });
      if (
        !person ||
        (worker && target.role && (!("phone" in person) || !person.phone))
      ) {
        throw new Error("Pārbaudiet projekta dalībnieka datus.");
      }
      const identity = worker
        ? { workerId: target.id, userId: null }
        : { userId: target.id, workerId: null };
      if (!target.role) {
        await tx.sbStommeProjectMember.updateMany({
          where: { siteId, ...identity },
          data: { approvedAt: null, approvedByUserId: null },
        });
        return;
      }
      const approval = {
        role: target.role,
        approvedAt: new Date(),
        approvedByUserId: user.id,
      };
      await tx.sbStommeProjectMember.upsert({
        where: worker
          ? { siteId_workerId: { siteId, workerId: target.id } }
          : { siteId_userId: { siteId, userId: target.id } },
        create: { siteId, ...identity, ...approval },
        update: { ...identity, ...approval },
      });
    },
    { isolationLevel: "Serializable" },
  );
}
