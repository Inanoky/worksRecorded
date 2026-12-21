"use server";

import { requireSbStommeDiaryAccess } from "@/flows/sbstomme-construction/diary-access";
import { readSbStommeWorkDiaryAnalysis } from "@/flows/sbstomme-construction/work-diary-analysis-data";
import { createPerfTrace } from "@/lib/observability/perf";
import { prisma } from "@/lib/utils/db";
import { requireUser } from "@/lib/utils/requireUser";

export async function getSbStommeDiaryAnalysis(siteId: string) {
	const trace = createPerfTrace({
		route: "getSbStommeDiaryAnalysis",
		category: "action",
		siteId,
	});
	try {
		const { id } = await trace.measure("auth", requireUser);
		const result = await prisma.$transaction(
			async (tx) => {
				const { site, canManageTeam } = await requireSbStommeDiaryAccess(
					tx,
					siteId,
					id,
					trace,
				);
				return readSbStommeWorkDiaryAnalysis(tx, site, canManageTeam, trace);
			},
			{ isolationLevel: "RepeatableRead" },
		);
		trace.end({ status: 200, extra: { records: result.records.length } });
		return result;
	} catch (error) {
		trace.fail(error, { status: 500 });
		throw error;
	}
}
