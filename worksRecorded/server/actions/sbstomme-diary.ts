"use server";

import { approvedActor } from "@/flows/sbstomme-construction/access";
import { readSbStommeDiary } from "@/flows/sbstomme-construction/diary-data";
import {
  hasSbStommeAssignment,
  pilotSiteId,
} from "@/flows/sbstomme-construction/scope";
import { getAuthorizedProjectSite } from "@/lib/projects/authorized-project-site";
import { prisma } from "@/lib/utils/db";
import { requireUser } from "@/lib/utils/requireUser";

export async function getSbStommeDiary(siteId: string) {
  const { id } = await requireUser();
  return prisma.$transaction(
    async (tx) => {
      const site = await getAuthorizedProjectSite(id, siteId, tx);
      const organizationId = site?.organizationId;
      if (!organizationId) throw new Error("Nav piekļuves projektam.");

      const assignment = await tx.flowAssignment.findUnique({
        where: { organizationId },
      });
      if (!hasSbStommeAssignment(assignment, organizationId)) {
        throw new Error("Nav piekļuves projektam.");
      }

      const canManageTeam = pilotSiteId(assignment) === siteId;
      if (canManageTeam) {
        const access = await approvedActor(tx, siteId, { kind: "user", id });
        if (!access || access.actor.role === "worker") {
          throw new Error("Nav piekļuves projektam.");
        }
      }

      return {
        snapshot: await readSbStommeDiary(tx, siteId, organizationId),
        canManageTeam,
      };
    },
    { isolationLevel: "RepeatableRead" },
  );
}
