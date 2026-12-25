"use server";

import type { Prisma } from "@prisma/client";
import { z } from "zod";
import { approvedActor } from "@/flows/sbstomme-construction/access";
import {
  canManageMember,
  projectPermissions,
} from "@/flows/sbstomme-construction/permissions";
import { workerLanguage } from "@/flows/sbstomme-construction/whatsapp-language";
import { organizationWorkerWhere } from "@/lib/flows/worker-organization-scope";
import { prisma } from "@/lib/utils/db";
import { requireUser } from "@/lib/utils/requireUser";

const changeSchema = z.object({
  kind: z.literal("user"),
  id: z.string().min(1),
  role: z.enum(["foreman", "project_manager"]).nullable(),
});

export type MemberChange = z.infer<typeof changeSchema>;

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
        where: organizationWorkerWhere(organizationId),
        orderBy: [{ surname: "asc" }, { name: "asc" }],
        select: {
          id: true,
          name: true,
          surname: true,
          phone: true,
          whatsappLanguage: true,
          sbStommeProjectMemberships: {
            where: {
              ...memberships.where,
              userId: null,
              role: "worker",
              canSubmitInspection: true,
            },
            select: { id: true },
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
        workers: workers.map((worker) => ({
          id: worker.id,
          name:
            [worker.name, worker.surname].filter(Boolean).join(" ") ||
            "Darbinieks",
          phone: worker.phone,
          whatsappLanguage: workerLanguage(worker.whatsappLanguage),
          canSubmitInspection: worker.sbStommeProjectMemberships.length > 0,
        })),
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

export async function setSbStommeMember(siteId: string, input: MemberChange) {
  const user = await requireUser();
  const target = changeSchema.parse(input);
  await prisma.$transaction(
    async (tx) => {
      const { organizationId, actor } = await manager(tx, siteId, user.id);
      if (!canManageMember(actor, target.id))
        throw new Error("Lomu nevar mainīt.");
      const person = await tx.user.findFirst({
        where: { id: target.id, organizationId, status: "active" },
        select: { id: true },
      });
      if (!person) {
        throw new Error("Pārbaudiet projekta dalībnieka datus.");
      }
      const identity = { userId: person.id, workerId: null };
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
        where: { siteId_userId: { siteId, userId: person.id } },
        create: { siteId, ...identity, ...approval },
        update: { ...identity, ...approval },
      });
    },
    { isolationLevel: "Serializable" },
  );
}
