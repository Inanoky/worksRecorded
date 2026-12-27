import "server-only";
import { prisma } from "@/lib/utils/db";
import type { SbStommeWorkerProject } from "./access";
import {
	type WorkerLanguage,
	workerLocale,
	workerText,
} from "./whatsapp-language";
import { type WorkerReportScope, workerReportWhere } from "./work-form-report";

export const pageSize = 8;
export type MenuScope = Omit<WorkerReportScope, "siteId"> & {
	language: WorkerLanguage;
	projects: SbStommeWorkerProject[];
	canInspect?: boolean;
};

export function reportScope({
	organizationId,
	workerId,
	projects,
	principalKind,
}: MenuScope) {
	const ids = projects.map(({ id }) => id);
	return {
		organizationId,
		workerId,
		principalKind,
		siteId: ids.length === 1 ? ids[0] : ids,
	};
}

export function shorten(text: string, limit: number) {
	const characters = Array.from(text);
	return characters.length <= limit
		? text
		: `${characters.slice(0, limit - 1).join("")}…`;
}

export function workTitle(
	language: WorkerLanguage,
	work: string | null,
	limit: number,
) {
	return shorten(
		work?.replace(/\s+/gu, " ").trim() || workerText(language, "noWork"),
		limit,
	);
}

export function status(language: WorkerLanguage, approvedAt: Date | null) {
	return workerText(language, approvedAt ? "approved" : "awaitingApproval");
}

export function dateLabel(language: WorkerLanguage, date: Date | null) {
	return date
		? new Intl.DateTimeFormat(workerLocale(language), {
				timeZone: "Europe/Riga",
				year: "numeric",
				month: "2-digit",
				day: "2-digit",
			}).format(date)
		: workerText(language, "noDate");
}

export function listWorkerReports(scope: MenuScope, before?: number) {
	return prisma.sitediaryrecords.findMany({
		where: {
			...workerReportWhere(reportScope(scope)),
			...(before ? { diaryNumber: { lt: before } } : {}),
		},
		select: {
			siteId: true,
			diaryNumber: true,
			Date: true,
			Works: true,
			sbStommeApprovedAt: true,
			evalMetadata: true,
		},
		orderBy: { diaryNumber: "desc" },
		take: pageSize + 1,
	});
}
