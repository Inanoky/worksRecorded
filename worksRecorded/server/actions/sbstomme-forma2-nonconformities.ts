"use server";

import type { Prisma } from "@prisma/client";
import { revalidatePath } from "next/cache";
import type { z } from "zod";
import { approvedActor } from "@/flows/sbstomme-construction/access";
import {
  readSbStommeForma2Nonconformities,
  SB_STOMME_FORMA2_NONCONFORMITIES_KEY,
  type SbStommeForma2Nonconformity,
  sbStommeNonconformityInput,
  upsertSbStommeForma2Nonconformity,
} from "@/flows/sbstomme-construction/forma2-nonconformities";
import { prisma } from "@/lib/utils/db";
import { requireUser } from "@/lib/utils/requireUser";

function isWriteConflict(error: unknown) {
  return (
    error !== null &&
    typeof error === "object" &&
    "code" in error &&
    (error.code === "P2034" || error.code === "P2002")
  );
}

export async function saveSbStommeForma2Nonconformity(
  args: z.input<typeof sbStommeNonconformityInput>,
) {
  const parsed = sbStommeNonconformityInput.safeParse(args);
  if (!parsed.success) throw new Error("Neatbilstības dati nav derīgi.");
  const { siteId, id, revision, ...fields } = parsed.data;
  const { id: userId } = await requireUser();

  const persist = () =>
    prisma.$transaction(
      async (tx) => {
        const access = await approvedActor(tx, siteId, {
          kind: "user",
          id: userId,
        });
        if (!access || access.actor.role === "worker")
          throw new Error("Nav piekļuves neatbilstībām.");

        const analytics = await tx.analytics.findUnique({
          where: { siteId },
          select: { currentWeekProgress: true },
        });
        const stored = analytics?.currentWeekProgress;
        const root =
          stored && typeof stored === "object" && !Array.isArray(stored)
            ? stored
            : {};
        const records = readSbStommeForma2Nonconformities(root);
        const previous = records.find((item) => item.id === id);
        if (revision === undefined && previous) return previous;
        if (revision !== undefined && !previous)
          throw new Error("Neatbilstība nav atrasta.");
        if (previous && previous.revision !== revision)
          throw new Error(
            "Neatbilstības dati ir mainīti. Atjaunojiet lapu un mēģiniet vēlreiz.",
          );

        const now = new Date().toISOString();
        const saved: SbStommeForma2Nonconformity = {
          ...fields,
          id,
          revision: (previous?.revision ?? 0) + 1,
          createdAt: previous?.createdAt ?? now,
          createdBy: previous?.createdBy ?? userId,
          updatedAt: now,
          updatedBy: userId,
        };
        const next = {
          ...root,
          [SB_STOMME_FORMA2_NONCONFORMITIES_KEY]:
            upsertSbStommeForma2Nonconformity(records, saved),
        } as Prisma.InputJsonObject;
        await tx.analytics.upsert({
          where: { siteId },
          create: { siteId, currentWeekProgress: next },
          update: { currentWeekProgress: next },
        });
        return saved;
      },
      { isolationLevel: "Serializable" },
    );

  const record = await persist()
    .catch((error: unknown) => {
      if (isWriteConflict(error)) return persist();
      throw error;
    })
    .catch((error: unknown) => {
      if (isWriteConflict(error))
        throw new Error(
          "Neatbilstību dati ir mainīti. Mēģiniet saglabāt vēlreiz.",
        );
      throw error;
    });

  revalidatePath(`/dashboard/sites/${siteId}/analytics`);
  return { record };
}
