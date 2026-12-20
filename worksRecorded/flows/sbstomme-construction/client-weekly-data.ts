import "server-only";

import { createHash } from "node:crypto";
import type { Prisma } from "@prisma/client";
import { formatInTimeZone, fromZonedTime } from "date-fns-tz";
import {
	DEFAULT_CONSTRUCTION_FORMA2_ANALYTICS_KEY,
	normalizeDefaultConstructionForma2State,
} from "@/flows/default-construction/lib/forma2-analytics";
import { normalizeForma2QuantityUnit } from "@/flows/default-construction/lib/forma2-quantities";
import { siteDiaryPhotoPurposeWhere } from "@/lib/photos/media-purpose";
import { isAllowedPhotoExportUrl } from "@/lib/photos/photo-export-zip";
import {
	type ClientReportPhoto,
	type ClientWeek,
	emptyClientWeeklyContent,
	publicClientText,
} from "./client-weekly-report";
import { deviationNumber, deviationTimeZone } from "./deviation-copy";
import { buildSbStommeDiary } from "./diary-data";
import { diaryRecordScope, diaryReviewFields } from "./diary-record";
import { inspectionNumber, inspectionProblemNames } from "./inspection-fields";
import { workerWorkMeasurement, workOccurrenceKey } from "./shared-work";

type DiaryRecord = Parameters<typeof buildSbStommeDiary>[0]["records"][number];
type Deviation = {
	number: number;
	description: string;
	proposedFix: string;
	createdAt: Date;
	resolvedAt: Date | null;
	photos: string[];
};
type Inspection = {
	number: number;
	inspectionDate: Date;
	problems: string[];
	description: string;
	photos: string[];
};
type GalleryPhoto = {
	fileUrl: string | null;
	Date: Date | null;
	Location: string | null;
	diaryRecordId: string | null;
};
type WeeklySite = {
	id: string;
	organizationId: string;
	name: string;
	siteDiaryRecordsMap: unknown;
};

function clientPhoto(
	url: string,
	date: string,
	label: string,
): ClientReportPhoto | null {
	if (!isAllowedPhotoExportUrl(url)) return null;
	const address = new URL(url);
	if (address.username || address.password || address.port) return null;
	return {
		key: createHash("sha256").update(url).digest("hex"),
		url,
		date,
		label: publicClientText(label) || "Site photo",
	};
}

function inWeek(date: string, week: ClientWeek) {
	return date >= week.start && date <= week.through;
}

function isAdditionalWork(name: string) {
	return /^(?:papildu darb\p{L}*|additional works?|extra works?|äta(?:[ -]arbeten)?|tilläggsarbet\p{L}*|дополнительные работы)$/iu.test(
		name.trim(),
	);
}

function isDelay(name: string) {
	return /^(?:kavējum\p{L}*|kavēšanās|delay(?:s)?|försening\p{L}*|задержк\p{L}*)$/iu.test(
		name.trim(),
	);
}

function clientUnit(unit: string | null) {
	const safe = publicClientText(unit);
	return /^(?:h|hr|hrs|tim|mh|manh|cilvh|ч|чч|челч)$/iu.test(
		normalizeForma2QuantityUnit(safe),
	)
		? ""
		: safe;
}

type DayWork = {
	date: string;
	name: string;
	location: string;
	unit: string;
	quantity: number | null;
	additional: boolean;
};

export function buildClientWeeklySource(args: {
	week: ClientWeek;
	projectName: string;
	analytics: unknown;
	siteDiaryRecordsMap: unknown;
	records: DiaryRecord[];
	deviations: Deviation[];
	inspections: Inspection[];
	gallery: GalleryPhoto[];
}) {
	const state = normalizeDefaultConstructionForma2State(
		(args.analytics as Record<string, unknown> | null)?.[
			DEFAULT_CONSTRUCTION_FORMA2_ANALYTICS_KEY
		],
	);
	const extras = new Set(
		(state.document?.positions ?? [])
			.filter((position) => position.additionalWork)
			.map((position) => position.id),
	);
	const snapshot = buildSbStommeDiary(args);
	const byRecord = new Map(args.records.map((record) => [record.id, record]));
	const approvedIds = new Set<string>();
	const occurrences = new Set<string>();
	const groupedWork = new Map<string, DayWork>();
	const photos = new Map<string, ClientReportPhoto>();
	const content = emptyClientWeeklyContent();
	const sectionRows: Record<
		"deviations" | "additionalWorks" | "delays" | "defects" | "nonconformities",
		string[]
	> = {
		deviations: [],
		additionalWorks: [],
		delays: [],
		defects: [],
		nonconformities: [],
	};
	const addPhoto = (url: string, date: string, label: string) => {
		const photo = clientPhoto(url, date, label);
		if (photo && !photos.has(photo.key)) photos.set(photo.key, photo);
	};

	for (const entry of snapshot.entries) {
		if (
			entry.status !== "approved" ||
			!entry.date ||
			!entry.work ||
			!inWeek(entry.date, args.week)
		)
			continue;
		approvedIds.add(entry.id);
		for (const url of entry.photoUrls ?? [])
			addPhoto(url, entry.date, entry.work);
		if (isDelay(entry.work)) {
			sectionRows.delays.push(
				`${entry.date}: ${publicClientText(entry.comments) || "Delay reported"}`,
			);
			continue;
		}
		const raw = byRecord.get(entry.id);
		const measurement = raw ? workerWorkMeasurement(raw) : null;
		if (measurement?.location.trim()) {
			const key = workOccurrenceKey(measurement);
			if (occurrences.has(key)) continue;
			occurrences.add(key);
		}
		const genericAdditional = isAdditionalWork(entry.work);
		const name = genericAdditional
			? publicClientText(entry.comments) ||
				publicClientText(entry.work) ||
				"Additional work reported"
			: publicClientText(entry.work) || "Work reported";
		const location = publicClientText(entry.location);
		const unit = clientUnit(entry.unit);
		const additional =
			Boolean(entry.taskId && extras.has(entry.taskId)) || genericAdditional;
		const quantity =
			unit && (!entry.sharedQuantity || measurement) ? entry.quantity : null;
		const key = JSON.stringify([
			entry.date,
			additional,
			genericAdditional ? name : (entry.taskId ?? name),
			location,
			normalizeForma2QuantityUnit(unit),
			quantity === null,
		]);
		const previous = groupedWork.get(key);
		if (previous && previous.quantity !== null && quantity !== null)
			previous.quantity += quantity;
		else if (!previous)
			groupedWork.set(key, {
				date: entry.date,
				name,
				location,
				unit,
				quantity,
				additional,
			});
	}
	const number = new Intl.NumberFormat("en-GB", {
		maximumFractionDigits: 3,
		useGrouping: false,
	});
	for (const work of [...groupedWork.values()].sort(
		(a, b) =>
			a.date.localeCompare(b.date) ||
			a.name.localeCompare(b.name) ||
			a.location.localeCompare(b.location),
	)) {
		const line = [
			work.name,
			work.quantity === null
				? ""
				: `${number.format(work.quantity)} ${work.unit}`,
			work.location,
		]
			.filter(Boolean)
			.join(" - ");
		if (work.additional)
			sectionRows.additionalWorks.push(`${work.date}: ${line}`);
		else {
			const index = args.week.days.indexOf(work.date);
			if (index >= 0)
				content.days[index] = [content.days[index], line]
					.filter(Boolean)
					.join("\n");
		}
	}

	for (const deviation of args.deviations) {
		const created = formatInTimeZone(
			deviation.createdAt,
			deviationTimeZone,
			"yyyy-MM-dd",
		);
		const resolved = deviation.resolvedAt
			? formatInTimeZone(deviation.resolvedAt, deviationTimeZone, "yyyy-MM-dd")
			: null;
		if (
			!inWeek(created, args.week) &&
			!(resolved && inWeek(resolved, args.week))
		)
			continue;
		const date = inWeek(created, args.week) ? created : (resolved ?? created);
		const status =
			resolved && resolved <= args.week.through ? "Resolved" : "Open";
		const details = [
			publicClientText(deviation.description),
			publicClientText(deviation.proposedFix),
		]
			.filter(Boolean)
			.join(" - ");
		sectionRows.deviations.push(
			`${date}: ${deviationNumber(deviation.number)} (${status})${details ? ` - ${details}` : ""}`,
		);
		for (const url of deviation.photos)
			addPhoto(url, date, deviationNumber(deviation.number));
	}
	for (const inspection of args.inspections) {
		const date = inspection.inspectionDate.toISOString().slice(0, 10);
		if (!inWeek(date, args.week)) continue;
		for (const url of inspection.photos)
			addPhoto(url, date, inspectionNumber(inspection.number));
		if (!inspection.problems.length) continue;
		const nonconformities = inspection.problems.filter((problem) =>
			["quantity", "specification", "documents"].includes(problem),
		);
		const defects = inspection.problems.filter(
			(problem) => !nonconformities.includes(problem) && problem !== "none",
		);
		for (const [category, problems] of [
			["nonconformities", nonconformities],
			["defects", defects],
		] as const) {
			if (!problems.length) continue;
			const details = [
				inspectionProblemNames(problems, "en"),
				publicClientText(inspection.description),
			]
				.filter(Boolean)
				.join(" - ");
			sectionRows[category].push(
				`${date}: ${inspectionNumber(inspection.number)} - ${details}`,
			);
		}
	}
	for (const photo of args.gallery) {
		if (
			!photo.fileUrl ||
			!photo.Date ||
			(photo.diaryRecordId && !approvedIds.has(photo.diaryRecordId))
		)
			continue;
		const date = photo.Date.toISOString().slice(0, 10);
		if (inWeek(date, args.week))
			addPhoto(photo.fileUrl, date, photo.Location || "Site photo");
	}
	for (const section of Object.keys(sectionRows) as Array<
		keyof typeof sectionRows
	>)
		content[section] = sectionRows[section].join("\n");
	return {
		content,
		photos: [...photos.values()].sort(
			(a, b) => a.date.localeCompare(b.date) || a.label.localeCompare(b.label),
		),
	};
}

export async function readClientWeeklySource(
	tx: Prisma.TransactionClient,
	site: WeeklySite,
	week: ClientWeek,
) {
	const { id: siteId, organizationId } = site;
	const dateRange = {
		gte: new Date(`${week.start}T00:00:00.000Z`),
		lt: new Date(`${week.end}T00:00:00.000Z`),
	};
	const deviationRange = {
		gte: fromZonedTime(`${week.start}T00:00:00`, deviationTimeZone),
		lt: fromZonedTime(`${week.end}T00:00:00`, deviationTimeZone),
	};
	const [analytics, records, deviations, inspections, gallery] =
		await Promise.all([
			tx.analytics.findUnique({
				where: { siteId },
				select: { currentWeekProgress: true },
			}),
			tx.sitediaryrecords.findMany({
				where: { ...diaryRecordScope(siteId, organizationId), Date: dateRange },
				orderBy: [{ Date: "asc" }, { diaryNumber: "asc" }],
				select: { ...diaryReviewFields, diaryNumber: true },
			}),
			tx.sbStommeDeviation.findMany({
				where: {
					siteId,
					organizationId,
					OR: [{ createdAt: deviationRange }, { resolvedAt: deviationRange }],
				},
				orderBy: [{ createdAt: "asc" }, { number: "asc" }],
				select: {
					number: true,
					description: true,
					proposedFix: true,
					createdAt: true,
					resolvedAt: true,
					photos: true,
				},
			}),
			tx.sbStommeInspection.findMany({
				where: {
					siteId,
					organizationId,
					inspectionDate: dateRange,
					approvedAt: { not: null },
				},
				orderBy: [{ inspectionDate: "asc" }, { number: "asc" }],
				select: {
					number: true,
					inspectionDate: true,
					problems: true,
					description: true,
					photos: true,
				},
			}),
			tx.photos.findMany({
				where: {
					siteId,
					Date: dateRange,
					OR: [{ organizationId }, { organizationId: null }],
					AND: [siteDiaryPhotoPurposeWhere()],
				},
				orderBy: [{ Date: "asc" }, { id: "asc" }],
				select: {
					fileUrl: true,
					Date: true,
					Location: true,
					diaryRecordId: true,
				},
			}),
		]);
	return buildClientWeeklySource({
		week,
		projectName: site.name,
		analytics: analytics?.currentWeekProgress,
		siteDiaryRecordsMap: site.siteDiaryRecordsMap,
		records,
		deviations,
		inspections,
		gallery,
	});
}
