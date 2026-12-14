"use server";

import { approvedActor } from "@/flows/sbstomme-construction/access";
import type { DiarySnapshot } from "@/flows/sbstomme-construction/diary-analysis";
import { readSbStommeDiary } from "@/flows/sbstomme-construction/diary-data";
import { prisma } from "@/lib/utils/db";
import { requireUser } from "@/lib/utils/requireUser";

export async function getSbStommeDiary(siteId: string): Promise<DiarySnapshot> {
  const { id } = await requireUser();
  return prisma.$transaction(
    async (tx) => {
      const access = await approvedActor(tx, siteId, { kind: "user", id });
      if (!access || access.actor.role === "worker") {
        throw new Error("Nav piekļuves projektam.");
      }
      return readSbStommeDiary(tx, siteId, access.organizationId);
    },
    { isolationLevel: "RepeatableRead" },
  );
}
