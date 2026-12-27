import "server-only";
import { prisma } from "@/lib/utils/db";
import type { SbStommeWorkerProject } from "./access";
import { localItem, pageItem } from "./darbinieks-navigation";
import { summarizeDiaryChanges } from "./diary-change-display";
import { readDiaryEditHistory } from "./diary-edit-history";
import {
	diaryEntryRevision,
	diaryReviewFields,
	diaryWorkTimeRange,
} from "./diary-record";
import { canChangeEntry } from "./permissions";
import {
	type WorkerLanguage,
	workerLocale,
	workerText,
} from "./whatsapp-language";
import {
	findWorkerReport,
	type WorkerReport,
	workerReportEditedAt,
	workerReportWhere,
} from "./work-form-report";
import {
	dateLabel,
	type MenuScope,
	pageSize,
	reportScope,
	shorten,
	status,
	workTitle,
} from "./worker-report-menu";

const descriptionLimit = 20;

function details(language: WorkerLanguage, summary: string) {
	return {
		screen: "REPORT_DETAILS",
		data: {
			title: workerText(language, "myReports"),
			summary,
			work: "",
			notes: "",
			button: workerText(language, "submitWork"),
			choice: "new",
			revision: "",
		},
	};
}

export async function darbinieksReports(scope: MenuScope, before?: number) {
	const { language, projects } = scope;
	const entries = await prisma.sitediaryrecords.findMany({
		where: {
			...workerReportWhere(reportScope(scope)),
			...(before ? { diaryNumber: { lt: before } } : {}),
		},
		select: { ...diaryReviewFields, siteId: true, diaryNumber: true },
		orderBy: { diaryNumber: "desc" },
		take: pageSize + 1,
	});
	if (!entries.length)
		return details(
			language,
			workerText(language, before ? "noOlderReports" : "noReports"),
		);
	const page = entries.slice(0, pageSize);
	const records: (
		| ReturnType<typeof localItem>
		| ReturnType<typeof pageItem>
	)[] = page.map((entry) => {
		const project = projects.find(({ id }) => id === entry.siteId);
		const work = workTitle(language, entry.Works, descriptionLimit);
		const description = project?.name ? `${project.name} · ${work}` : work;
		const metadata = [
			dateLabel(language, entry.Date),
			status(language, entry.sbStommeApprovedAt),
			workerReportEditedAt(entry) && workerText(language, "edited"),
		]
			.filter(Boolean)
			.join(" · ");
		return localItem(
			`view:${entry.diaryNumber}`,
			{
				title: workerText(language, "reportNumber", {
					number: entry.diaryNumber,
				}),
				description:
					description.length <= descriptionLimit ? description : work,
				metadata: shorten(metadata, 44),
			},
			reportDetails(scope, entry, project),
		);
	});
	if (entries.length > pageSize)
		records.push(
			pageItem(
				`before:${page[page.length - 1].diaryNumber}`,
				workerText(language, "olderReports"),
			),
		);
	if (before)
		records.push(pageItem("list", workerText(language, "latestReports")));
	return {
		screen: "MY_REPORTS",
		data: {
			title: workerText(language, "myReports"),
			records,
		},
	};
}

export async function darbinieksReport(
	scope: MenuScope,
	diaryNumber: number,
	action: "view" | "edit",
	revision: unknown,
) {
	const entry = await findWorkerReport(prisma, reportScope(scope), {
		diaryNumber,
	});
	if (!entry)
		return details(
			scope.language,
			workerText(scope.language, "entryUnavailable"),
		);
	const project = scope.projects.find(({ id }) => id === entry.siteId);
	if (
		action === "edit" &&
		project &&
		canEdit(scope, entry, project) &&
		typeof revision === "string" &&
		revision === diaryEntryRevision(entry)
	)
		return { edit: { id: entry.id, revision }, project };
	return reportDetails(scope, entry, project, action === "edit");
}

function canEdit(
	scope: MenuScope,
	entry: WorkerReport,
	project: SbStommeWorkerProject,
) {
	if (scope.principalKind === "user")
		return (
			entry.userId === scope.workerId &&
			!entry.workerId &&
			!entry.sbStommeApprovedAt
		);
	return canChangeEntry(
		{ role: "worker", workerId: scope.workerId, siteId: project.id },
		{ ...entry, siteId: project.id },
		"edit",
	);
}

function reportDetails(
	scope: MenuScope,
	entry: WorkerReport,
	project: SbStommeWorkerProject | undefined,
	editAttempt = false,
) {
	const { language } = scope;
	const { diaryNumber } = entry;
	if (!project)
		return details(language, workerText(language, "entryUnavailable"));
	const mayEdit = canEdit(scope, entry, project);
	const time = diaryWorkTimeRange(entry);
	const latest = readDiaryEditHistory(entry).at(-1);
	const editedAt = workerReportEditedAt(entry);
	const format = new Intl.NumberFormat(workerLocale(language), {
		maximumFractionDigits: 6,
	});
	const result = details(
		language,
		[
			project.name,
			dateLabel(language, entry.Date),
			status(language, entry.sbStommeApprovedAt),
		].join(" · "),
	);
	result.data.title = workerText(language, "reportNumber", {
		number: diaryNumber,
	});
	result.data.work = [
		workTitle(language, entry.Works, 600),
		entry.Location &&
			`${workerText(language, "locationLabel")}: ${shorten(entry.Location, 100)}`,
		time &&
			`${workerText(language, "changeTimeRange")}: ${time.start}–${time.end}`,
		entry.TimeInvolved != null &&
			`${workerText(language, "changeDuration")}: ${format.format(entry.TimeInvolved)} ${workerText(language, "hoursUnit")}`,
		entry.Amounts != null &&
			`${workerText(language, "changeQuantity")}: ${format.format(entry.Amounts)} ${entry.Units ?? ""}`,
	]
		.filter(Boolean)
		.join("\n");
	result.data.notes = shorten(
		[
			editAttempt &&
				workerText(language, mayEdit ? "entryChanged" : "entryApproved"),
			entry.Comments?.trim() &&
				`${workerText(language, "commentsLabel")}: ${entry.Comments.trim()}`,
			editedAt &&
				`${workerText(language, "edited")} · ${dateLabel(language, new Date(editedAt))}`,
			latest && summarizeDiaryChanges(language, latest.changes),
		]
			.filter(Boolean)
			.join("\n"),
		1000,
	);
	if (mayEdit) {
		result.data.button = workerText(language, "edit");
		result.data.choice = `edit:${diaryNumber}`;
		result.data.revision = diaryEntryRevision(entry);
	}
	return result;
}
