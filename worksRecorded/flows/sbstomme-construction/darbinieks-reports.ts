import "server-only";
import { prisma } from "@/lib/utils/db";
import { summarizeDiaryChanges } from "./diary-change-display";
import { readDiaryEditHistory } from "./diary-edit-history";
import { diaryEntryRevision, diaryWorkTimeRange } from "./diary-record";
import { canChangeEntry } from "./permissions";
import {
	type WorkerLanguage,
	workerLocale,
	workerText,
} from "./whatsapp-language";
import { findWorkerReport, workerReportEditedAt } from "./work-form-report";
import {
	dateLabel,
	listWorkerReports,
	type MenuScope,
	pageSize,
	reportScope,
	shorten,
	status,
	workTitle,
} from "./worker-report-menu";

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
	const entries = await listWorkerReports(scope, before);
	if (!entries.length)
		return details(
			language,
			workerText(language, before ? "noOlderReports" : "noReports"),
		);
	const page = entries.slice(0, pageSize);
	const items = page.map((entry) => {
		const project = projects.find(({ id }) => id === entry.siteId);
		const metadata = [
			dateLabel(language, entry.Date),
			status(language, entry.sbStommeApprovedAt),
			workerReportEditedAt(entry) && workerText(language, "edited"),
		]
			.filter(Boolean)
			.join(" · ");
		return {
			id: `view:${entry.diaryNumber}`,
			"main-content": {
				title: workerText(language, "reportNumber", {
					number: entry.diaryNumber,
				}),
				description: shorten(
					[project?.name, workTitle(language, entry.Works, 64)]
						.filter(Boolean)
						.join(" · "),
					72,
				),
				metadata: shorten(metadata, 44),
			},
		};
	});
	return {
		screen: "MY_REPORTS",
		data: {
			title: workerText(language, "myReports"),
			items: [
				...items,
				...(entries.length > pageSize
					? [
							{
								id: `before:${page[page.length - 1].diaryNumber}`,
								"main-content": { title: workerText(language, "olderReports") },
							},
						]
					: []),
				...(before
					? [
							{
								id: "list",
								"main-content": {
									title: workerText(language, "latestReports"),
								},
							},
						]
					: []),
			],
		},
	};
}

export async function darbinieksReport(
	scope: MenuScope,
	diaryNumber: number,
	action: "view" | "edit",
	revision: unknown,
) {
	const { language, workerId } = scope;
	const entry = await findWorkerReport(prisma, reportScope(scope), {
		diaryNumber,
	});
	const project = entry && scope.projects.find(({ id }) => id === entry.siteId);
	if (!entry || !project)
		return details(language, workerText(language, "entryUnavailable"));
	const mayEdit = canChangeEntry(
		{ role: "worker", workerId, siteId: project.id },
		{ ...entry, siteId: project.id },
		"edit",
	);
	const current = diaryEntryRevision(entry);
	if (action === "edit" && mayEdit && revision === current)
		return { edit: { id: entry.id, revision: current }, project };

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
			action === "edit" &&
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
		result.data.revision = current;
	}
	return result;
}
