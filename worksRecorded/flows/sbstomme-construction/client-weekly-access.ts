import "server-only";

import { Prisma } from "@prisma/client";
import { createPerfTrace } from "@/lib/observability/perf";
import { prisma } from "@/lib/utils/db";
import { requireUser } from "@/lib/utils/requireUser";
import { ClientWeeklyError } from "./client-weekly-report";
import { requireSbStommeDiaryAccess } from "./diary-access";

export const clientReportHeaders = { "Cache-Control": "private, no-store" };
type Access = Awaited<ReturnType<typeof requireSbStommeDiaryAccess>> & {
	userId: string;
};

async function withClientReportAccess<T>(
	siteId: string,
	action: (tx: Prisma.TransactionClient, access: Access) => Promise<T>,
	route: string,
	write: boolean,
) {
	const user = await requireUser().catch(() => null);
	if (!user?.id) throw new ClientWeeklyError(401, "Pieslēdzieties atkārtoti.");
	const trace = createPerfTrace({
		route,
		category: "api",
		siteId,
	});
	try {
		const result = await prisma.$transaction(
			async (tx) => {
				let access: Awaited<ReturnType<typeof requireSbStommeDiaryAccess>>;
				try {
					access = await requireSbStommeDiaryAccess(tx, siteId, user.id, trace);
				} catch (error) {
					if (
						error instanceof Error &&
						error.message === "Nav piekļuves projektam."
					)
						throw new ClientWeeklyError(403, error.message);
					throw error;
				}
				if (write && !access.canManageTeam)
					throw new ClientWeeklyError(
						403,
						"Nav tiesību saglabāt projekta atskaiti.",
					);
				return action(tx, { ...access, userId: user.id });
			},
			{ isolationLevel: "RepeatableRead", timeout: 15_000 },
		);
		trace.end({ status: 200 });
		return result;
	} catch (error) {
		if (
			write &&
			error instanceof Prisma.PrismaClientKnownRequestError &&
			error.code === "P2034"
		) {
			const conflict = new ClientWeeklyError(
				409,
				"Melnraksts ir mainīts. Atjaunojiet atskaiti pirms saglabāšanas.",
			);
			trace.fail(conflict, { status: 409 });
			throw conflict;
		}
		trace.fail(error, {
			status: error instanceof ClientWeeklyError ? error.status : 503,
		});
		throw error;
	}
}

export function withClientWeeklyAccess<T>(
	siteId: string,
	action: (tx: Prisma.TransactionClient, access: Access) => Promise<T>,
	write = false,
) {
	return withClientReportAccess(
		siteId,
		action,
		"/api/sites/[siteId]/sbstomme/reports/client-weekly",
		write,
	);
}

export function withClientAdditionalAccess<T>(
	siteId: string,
	action: (tx: Prisma.TransactionClient, access: Access) => Promise<T>,
) {
	return withClientReportAccess(
		siteId,
		action,
		"/api/sites/[siteId]/sbstomme/reports/client-additional",
		false,
	);
}

export function withClientProgressAccess<T>(
	siteId: string,
	action: (tx: Prisma.TransactionClient, access: Access) => Promise<T>,
) {
	return withClientReportAccess(
		siteId,
		action,
		"/api/sites/[siteId]/sbstomme/reports/client-progress",
		false,
	);
}

export function withDeviationExportAccess<T>(
	siteId: string,
	action: (tx: Prisma.TransactionClient, access: Access) => Promise<T>,
) {
	return withClientReportAccess(
		siteId,
		action,
		"/api/sites/[siteId]/sbstomme/deviations/[reportId]/export",
		false,
	);
}

export function clientWeeklyErrorResponse(error: unknown) {
	const status = error instanceof ClientWeeklyError ? error.status : 503;
	const message =
		error instanceof ClientWeeklyError
			? error.message
			: "Neizdevās sagatavot klienta atskaiti.";
	return Response.json(
		{ error: message },
		{ status, headers: clientReportHeaders },
	);
}
