"use server";

import { revalidatePath } from "next/cache";
import { notFound } from "next/navigation";
import { z } from "zod";
import { approvedActor } from "@/flows/sbstomme-construction/access";
import {
	readSbStommeDeviationSummary,
	requireSbStommeDeviationWorkspace,
} from "@/flows/sbstomme-construction/deviation-register";
import {
	deviationQuery,
	type RegisterSearch,
	registerPageSize,
} from "@/flows/sbstomme-construction/register-query";
import { prisma } from "@/lib/utils/db";
import { requireUser } from "@/lib/utils/requireUser";

const projectSettings = z.object({
	address: z.string().trim().max(250),
	currency: z.enum(["SEK", "EUR"]),
});

export async function getSbStommeDeviationRevision(siteId: string) {
	const { organizationId } = await requireSbStommeDeviationWorkspace(siteId);
	const { revision } = await readSbStommeDeviationSummary({
		siteId,
		organizationId,
	});
	return revision;
}

export async function getSbStommeDeviationPage(
	siteId: string,
	search: RegisterSearch,
) {
	const workspace = await requireSbStommeDeviationWorkspace(siteId);
	const { status, page: requestedPage } = deviationQuery(search);
	const scope = { siteId, organizationId: workspace.organizationId };
	const where = {
		...scope,
		...(status === "open"
			? { resolvedAt: null }
			: status === "resolved"
				? { resolvedAt: { not: null } }
				: {}),
	};
	const [summary, filteredCount, site] = await Promise.all([
		readSbStommeDeviationSummary(scope),
		status === "all" ? null : prisma.sbStommeDeviation.count({ where }),
		workspace.sbStommeRole === "project_manager"
			? prisma.site.findUnique({
					where: { id: siteId },
					select: {
						sbStommeDeviationAddress: true,
						sbStommeDeviationCurrency: true,
					},
				})
			: null,
	]);
	const count = filteredCount ?? summary.count;
	const lastPage = Math.max(1, Math.ceil(count / registerPageSize));
	const page = Math.min(requestedPage, lastPage);
	const records = await prisma.sbStommeDeviation.findMany({
		where,
		orderBy: [{ createdAt: "desc" }, { number: "desc" }],
		skip: (page - 1) * registerPageSize,
		take: registerPageSize,
		select: {
			id: true,
			number: true,
			createdAt: true,
			description: true,
			forma2NonconformityId: true,
			forma2NonconformityDescription: true,
			reportedBy: true,
			projectAddress: true,
			estimatedCost: true,
			currency: true,
			resolvedAt: true,
			proposedFix: true,
			photos: true,
		},
	});
	return {
		projectName: workspace.name,
		role: workspace.sbStommeRole,
		count,
		page,
		lastPage,
		revision: summary.revision,
		site,
		reports: records.map(({ estimatedCost, ...report }) => ({
			...report,
			estimatedCost: estimatedCost === null ? null : estimatedCost.toNumber(),
		})),
	};
}

export async function resolveSbStommeDeviation(
	siteId: string,
	reportId: string,
) {
	const user = await requireUser();
	const id = z.string().uuid().parse(reportId);
	const resolvedAt = await prisma.$transaction(
		async (db) => {
			const access = await approvedActor(db, siteId, {
				kind: "user",
				id: user.id,
			});
			if (!access || access.actor.role === "worker") notFound();
			const resolvedAt = new Date();
			const where = { id, siteId, organizationId: access.organizationId };
			const result = await db.sbStommeDeviation.updateMany({
				where: {
					...where,
					resolvedAt: null,
				},
				data: { resolvedAt, resolvedBy: user.id },
			});
			if (result.count) return resolvedAt;
			const report = await db.sbStommeDeviation.findFirst({
				where,
				select: { resolvedAt: true },
			});
			if (!report?.resolvedAt) notFound();
			return report.resolvedAt;
		},
		{ isolationLevel: "Serializable" },
	);
	return { resolvedAt };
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
	revalidatePath(`/dashboard/sites/${siteId}/settings`);
}
