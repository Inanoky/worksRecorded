"use server";

import { revalidatePath } from "next/cache";
import { notFound } from "next/navigation";
import { z } from "zod";
import { approvedActor } from "@/flows/sbstomme-construction/access";
import {
	readSbStommeDeviationSummary,
	requireSbStommeDeviationWorkspace,
} from "@/flows/sbstomme-construction/deviation-register";
import { prisma } from "@/lib/utils/db";
import { requireUser } from "@/lib/utils/requireUser";

const projectSettings = z.object({
	address: z.string().trim().max(250),
	currency: z.enum(["SEK", "EUR"]),
});

export async function getSbStommeDeviationRevision(siteId: string) {
	const { organizationId } = await requireSbStommeDeviationWorkspace(siteId);
	const { revision } = await readSbStommeDeviationSummary({ siteId, organizationId });
	return revision;
}

export async function resolveSbStommeDeviation(
	siteId: string,
	reportId: string,
) {
	const user = await requireUser();
	const id = z.string().uuid().parse(reportId);
	await prisma.$transaction(
		async (db) => {
			const access = await approvedActor(db, siteId, {
				kind: "user",
				id: user.id,
			});
			if (!access || access.actor.role === "worker") notFound();
			await db.sbStommeDeviation.updateMany({
				where: {
					id,
					siteId,
					organizationId: access.organizationId,
					resolvedAt: null,
				},
				data: { resolvedAt: new Date(), resolvedBy: user.id },
			});
		},
		{ isolationLevel: "Serializable" },
	);
	revalidatePath(`/dashboard/sites/${siteId}/deviations`);
}

export async function updateSbStommeDeviationSettings(
	siteId: string,
	input: FormData,
) {
	const user = await requireUser();
	const { address, currency } = projectSettings.parse({
		address: input.get("address"),
		currency: input.get("currency"),
	});
	await prisma.$transaction(
		async (db) => {
			const access = await approvedActor(db, siteId, {
				kind: "user",
				id: user.id,
			});
			if (access?.actor.role !== "project_manager") notFound();
			await db.site.update({
				where: { id: siteId, organizationId: access.organizationId },
				data: {
					sbStommeDeviationAddress: address || null,
					sbStommeDeviationCurrency: currency,
				},
			});
		},
		{ isolationLevel: "Serializable" },
	);
	revalidatePath(`/dashboard/sites/${siteId}/deviations`);
}
