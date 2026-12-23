import "server-only";

import type { Prisma } from "@prisma/client";
import { formatInTimeZone, fromZonedTime } from "date-fns-tz";
import {
	DEFAULT_CONSTRUCTION_FORMA2_ANALYTICS_KEY,
	normalizeDefaultConstructionForma2State,
} from "@/flows/default-construction/lib/forma2-analytics";
import { normalizeForma2QuantityUnit } from "@/flows/default-construction/lib/forma2-quantities";
import { siteDiaryPhotoPurposeWhere } from "@/lib/photos/media-purpose";
import { formatDiaryRecordId } from "@/lib/site-diary/record-id";
import { clientReportPhoto } from "./client-report-media";
import {
	type ClientWeek,
	type ClientWeeklyPhoto,
	type ClientWeeklyPhotoSource,
	emptyClientWeeklyContent,
	publicClientText,
} from "./client-weekly-report";
import { deviationNumber, deviationTimeZone } from "./deviation-copy";
import { buildSbStommeDiary } from "./diary-data";
import { createSbStommeDiaryPositionLookup } from "./diary-position-codes";
import { diaryRecordScope, diaryReviewFields } from "./diary-record";
import { inspectionNumber, inspectionProblemNames } from "./inspection-fields";
import { workerWorkMeasurement, workOccurrenceKey } from "./shared-work";

type DiaryRecord = Parameters<
	typeof buildSbStommeDiary
>[0]["records"][number] & {
	photoAttachments?: { fileUrl: string | null }[];
};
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
	reference: string;
	positionCode: string;
	date: string;
	name: string;
	location: string;
	unit: string;
	quantity: number | null;
	additional: boolean;
};

function photoSourceKey(source: ClientWeeklyPhotoSource) {
	return JSON.stringify([
		source.kind,
		source.reference,
		source.date,
		source.kind === "site" ? source.label : "",
	]);
}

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
	const resolvePosition = createSbStommeDiaryPositionLookup(
		state,
		args.siteDiaryRecordsMap,
	);
	const snapshot = buildSbStommeDiary(args);
	const byRecord = new Map(args.records.map((record) => [record.id, record]));
	const approvedSources = new Map<string, ClientWeeklyPhotoSource>();
	const occurrences = new Map<string, DayWork>();
	const groupedWork = new Map<string, DayWork>();
	const delays: Array<{
		date: string;
		reference: string;
		description: string;
	}> = [];
	const cleanInspections: Array<{
		date: string;
		reference: string;
		description: string;
	}> = [];
	const photos = new Map<string, ClientWeeklyPhoto>();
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
	const addPhoto = (url: string, source: ClientWeeklyPhotoSource) => {
		const photo = clientReportPhoto(
			url,
			source.date,
			source.label || source.reference,
		);
		if (!photo) return;
		const previous = photos.get(photo.key);
		if (!previous) {
			photos.set(photo.key, { ...photo, sources: [source] });
			return;
		}
		if (
			source.kind === "site" &&
			previous.sources.some((item) => item.kind !== "site")
		)
			return;
		const existing =
			source.kind === "site"
				? previous.sources
				: previous.sources.filter((item) => item.kind !== "site");
		if (
			existing.some((item) => photoSourceKey(item) === photoSourceKey(source))
		)
			return;
		const sources = [...existing, source];
		photos.set(photo.key, {
			...previous,
			date: sources.map((item) => item.date).sort()[0],
			label: [
				...new Set(
					sources.map((item) => item.label || item.reference || "Site photo"),
				),
			].join(" · "),
			sources,
		});
	};
	const associateDiaryPhotos = (
		id: string,
		urls: string[] | undefined,
		source: ClientWeeklyPhotoSource,
	) => {
		approvedSources.set(id, source);
		for (const url of urls ?? []) addPhoto(url, source);
	};

	for (const entry of [...snapshot.entries].sort(
		(a, b) => (a.date ?? "").localeCompare(b.date ?? "") || a.number - b.number,
	)) {
		if (
			entry.status !== "approved" ||
			!entry.date ||
			!entry.work ||
			!inWeek(entry.date, args.week)
		)
			continue;
		const raw = byRecord.get(entry.id);
		const position = raw ? resolvePosition(raw) : undefined;
		const photoUrls = [
			...(entry.photoUrls ?? []),
			...(raw?.photoAttachments ?? []).flatMap(({ fileUrl }) =>
				fileUrl ? [fileUrl] : [],
			),
		];
		const reference = formatDiaryRecordId(entry.number);
		const positionCode = publicClientText(position?.code);
		if (isDelay(entry.work) || (position?.name && isDelay(position.name))) {
			const description = publicClientText(entry.comments) || "Delay reported";
			delays.push({ date: entry.date, reference, description });
			associateDiaryPhotos(entry.id, photoUrls, {
				kind: "delay",
				date: entry.date,
				reference,
				positionCode,
				label: description,
			});
			continue;
		}
		const measurement = raw ? workerWorkMeasurement(raw) : null;
		const occurrence = measurement?.location.trim()
			? workOccurrenceKey(
					position && state.document
						? {
								...measurement,
								position: {
									documentId: state.document.id,
									positionId: position.id,
								},
							}
						: measurement,
				)
			: null;
		const genericAdditional =
			isAdditionalWork(entry.work) ||
			Boolean(position?.name && isAdditionalWork(position.name));
		const name = genericAdditional
			? publicClientText(entry.comments) ||
				publicClientText(entry.work) ||
				"Additional work reported"
			: publicClientText(entry.work) || "Work reported";
		const location = publicClientText(entry.location);
		const unit = clientUnit(entry.unit);
		const additional = Boolean(position?.additionalWork) || genericAdditional;
		const quantity =
			unit && (!entry.sharedQuantity || measurement) ? entry.quantity : null;
		const key = JSON.stringify([
			entry.date,
			additional,
			genericAdditional ? name : (position?.id ?? name),
			location,
			normalizeForma2QuantityUnit(unit),
			quantity === null,
		]);
		let work = occurrence ? occurrences.get(occurrence) : undefined;
		if (!work) {
			work = groupedWork.get(key);
			if (work && work.quantity !== null && quantity !== null)
				work.quantity += quantity;
			if (!work) {
				work = {
					reference,
					positionCode,
					date: entry.date,
					name,
					location,
					unit,
					quantity,
					additional,
				};
				groupedWork.set(key, work);
			}
			if (occurrence) occurrences.set(occurrence, work);
		}
		associateDiaryPhotos(entry.id, photoUrls, {
			kind: work.additional ? "additionalWork" : "work",
			date: work.date,
			reference,
			...(work.reference !== reference
				? { reportReference: work.reference }
				: {}),
			positionCode: work.positionCode,
			label: [work.name, work.location].filter(Boolean).join(" · "),
		});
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
		const reference = deviationNumber(deviation.number);
		sectionRows.deviations.push(
			`${date}: ${reference} (${status})${details ? ` - ${details}` : ""}`,
		);
		for (const url of deviation.photos)
			addPhoto(url, {
				kind: "deviation",
				date,
				reference,
				label: publicClientText(deviation.description) || reference,
			});
	}
	for (const inspection of args.inspections) {
		const date = inspection.inspectionDate.toISOString().slice(0, 10);
		if (!inWeek(date, args.week)) continue;
		const reference = inspectionNumber(inspection.number);
		const description = publicClientText(inspection.description);
		for (const url of inspection.photos)
			addPhoto(url, {
				kind: "inspection",
				date,
				reference,
				label: description || inspectionProblemNames(inspection.problems, "en"),
			});
		if (!inspection.problems.some((problem) => problem !== "none")) {
			cleanInspections.push({ date, reference, description });
			continue;
		}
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
			const details = [inspectionProblemNames(problems, "en"), description]
				.filter(Boolean)
				.join(" - ");
			sectionRows[category].push(`${date}: ${reference} - ${details}`);
		}
	}
	for (const photo of args.gallery) {
		if (!photo.fileUrl) continue;
		if (photo.diaryRecordId) {
			const source = approvedSources.get(photo.diaryRecordId);
			if (source) addPhoto(photo.fileUrl, source);
			continue;
		}
		const date = photo.Date?.toISOString().slice(0, 10);
		if (date && inWeek(date, args.week))
			addPhoto(photo.fileUrl, {
				kind: "site",
				date,
				reference: "",
				label: publicClientText(photo.Location),
			});
	}
	const photoReferences = new Set(
		[...photos.values()].flatMap((photo) =>
			photo.sources.map((source) => source.reportReference ?? source.reference),
		),
	);
	const number = new Intl.NumberFormat("en-GB", {
		maximumFractionDigits: 3,
		useGrouping: false,
	});
	const appendDay = (date: string, line: string) => {
		const index = args.week.days.indexOf(date);
		if (index >= 0)
			content.days[index] = [content.days[index], line]
				.filter(Boolean)
				.join("\n");
	};
	for (const work of [...groupedWork.values()].sort(
		(a, b) =>
			a.date.localeCompare(b.date) ||
			a.name.localeCompare(b.name) ||
			a.location.localeCompare(b.location),
	)) {
		const line = [
			photoReferences.has(work.reference) ? work.reference : "",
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
		else appendDay(work.date, line);
	}
	for (const delay of delays) {
		const line = [
			photoReferences.has(delay.reference) ? delay.reference : "",
			delay.description,
		]
			.filter(Boolean)
			.join(" - ");
		sectionRows.delays.push(`${delay.date}: ${line}`);
	}
	for (const inspection of cleanInspections) {
		if (photoReferences.has(inspection.reference))
			appendDay(
				inspection.date,
				[
					inspection.reference,
					"Acceptance inspection: No defects",
					inspection.description,
				]
					.filter(Boolean)
					.join(" - "),
			);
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
				select: {
					...diaryReviewFields,
					diaryNumber: true,
					photoAttachments: {
						where: {
							siteId,
							OR: [{ organizationId }, { organizationId: null }],
							AND: [siteDiaryPhotoPurposeWhere()],
						},
						select: { fileUrl: true },
						orderBy: { id: "asc" },
					},
				},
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
					diaryRecordId: null,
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
