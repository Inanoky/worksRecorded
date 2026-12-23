import "server-only";

import { createHash } from "node:crypto";
import type { Prisma } from "@prisma/client";
import { normalizeDiaryPhotoUrls } from "@/flows/default-construction/lib/diary-photos";
import { normalizeDiaryQuantityUnit } from "@/flows/default-construction/lib/diary-quantity-units";
import {
	DEFAULT_CONSTRUCTION_FORMA2_ANALYTICS_KEY,
	type Forma2Position,
	normalizeDefaultConstructionForma2State,
} from "@/flows/default-construction/lib/forma2-analytics";
import {
	getForma2DiaryQuantity,
	normalizeForma2QuantityUnit,
} from "@/flows/default-construction/lib/forma2-quantities";
import { siteDiaryPhotoPurposeWhere } from "@/lib/photos/media-purpose";
import {
	type ClientAdditionalEntry,
	type ClientAdditionalPeriod,
	type ClientAdditionalPhoto,
	type ClientAdditionalSource,
	type ClientAdditionalWork,
	publicClientAdditionalUnit,
} from "./client-additional-report";
import { clientReportPhoto } from "./client-report-media";
import { ClientWeeklyError, publicClientText } from "./client-weekly-report";
import type { buildSbStommeDiary } from "./diary-data";
import { createSbStommeDiaryPositionLookup } from "./diary-position-codes";
import {
	diaryMetadata,
	diaryRecordScope,
	diaryReviewFields,
	isDiaryApprovalCurrent,
	isSubmittedDiaryWork,
} from "./diary-record";
import { workerWorkMeasurement, workOccurrenceKey } from "./shared-work";

type DiaryRecord = Parameters<
	typeof buildSbStommeDiary
>[0]["records"][number] & {
	photoAttachments?: { fileUrl: string | null }[];
};
type ReportSite = {
	id: string;
	organizationId: string;
	name: string;
	siteDiaryRecordsMap: unknown;
};

function measuredQuantity(
	record: DiaryRecord,
	position: Forma2Position,
	unit: string,
	config: Parameters<typeof getForma2DiaryQuantity>[1],
) {
	const { form, management } = diaryMetadata(record);
	const quantity =
		form || management
			? record.Amounts
			: getForma2DiaryQuantity(record, config);
	return unit &&
		quantity !== null &&
		Number.isFinite(quantity) &&
		quantity > 0 &&
		normalizeForma2QuantityUnit(record.Units ?? "") ===
			normalizeForma2QuantityUnit(position.unit)
		? quantity
		: null;
}

function clientWorkDescription(value: string | null | undefined) {
	const description = publicClientText(
		(value ?? "").replace(
			/(?<![\p{L}\p{N}])\d+(?:[.,]\d+)?\s*(?:h|hrs?|hours?|stund\p{L}*|tim(?:me|mar|men|marna)?|mins?|minutes?|minūt\p{L}*|мин(?:ут\p{L}*)?|ч(?:ас\p{L}*)?)(?![\p{L}\p{N}])/giu,
			"",
		),
	);
	return /^[\p{P}\s]*$/u.test(description) ? "" : description;
}

export function buildClientAdditionalSource(args: {
	projectName: string;
	period: ClientAdditionalPeriod;
	analytics: unknown;
	siteDiaryRecordsMap: unknown;
	records: DiaryRecord[];
}): ClientAdditionalSource {
	const root = args.analytics as Record<string, unknown> | null;
	const state = normalizeDefaultConstructionForma2State(
		root?.[DEFAULT_CONSTRUCTION_FORMA2_ANALYTICS_KEY],
	);
	const config =
		args.siteDiaryRecordsMap &&
		typeof args.siteDiaryRecordsMap === "object" &&
		!Array.isArray(args.siteDiaryRecordsMap)
			? args.siteDiaryRecordsMap
			: {};
	const resolvePosition = createSbStommeDiaryPositionLookup(state, config);
	const works = new Map<string, ClientAdditionalWork>();
	const entries = new Map<string, ClientAdditionalEntry>();
	const descriptions = new Map<string, Set<string>>();
	const photos = new Map<string, ClientAdditionalPhoto>();
	let pendingCount = 0;

	for (const record of args.records) {
		const date = record.Date?.toISOString().slice(0, 10);
		if (
			!date ||
			date < args.period.from ||
			date > args.period.through ||
			!isSubmittedDiaryWork(record)
		)
			continue;
		const position = resolvePosition(record);
		if (!position?.additionalWork || !state.document) continue;
		if (!isDiaryApprovalCurrent(record)) {
			pendingCount++;
			continue;
		}
		let work = works.get(position.id);
		if (!work) {
			const recordedUnit = normalizeDiaryQuantityUnit(position.unit);
			work = {
				id: position.id,
				code: publicClientText(position.code),
				name: publicClientText(position.name) || "Additional work",
				unit:
					recordedUnit === "st"
						? "h"
						: publicClientAdditionalUnit(position.unit),
				entries: [],
			};
			works.set(position.id, work);
		}
		const measurement = workerWorkMeasurement(record);
		const occurrence = measurement?.location.trim()
			? workOccurrenceKey({
					...measurement,
					position: { documentId: state.document.id, positionId: position.id },
				})
			: null;
		const id = occurrence
			? `shared:${createHash("sha256").update(occurrence).digest("hex")}`
			: record.id;
		let entry = entries.get(id);
		if (!entry) {
			entry = {
				id,
				date,
				location: publicClientText(record.Location),
				quantity: measuredQuantity(record, position, work.unit, config),
				description: "",
			};
			entries.set(id, entry);
			descriptions.set(id, new Set());
			work.entries.push(entry);
		}
		const description = clientWorkDescription(record.Comments);
		if (description) descriptions.get(id)?.add(description);

		const urls = normalizeDiaryPhotoUrls([
			...(record.Photos ?? []),
			...(record.photoAttachments ?? []).map(({ fileUrl }) => fileUrl),
		]);
		for (const url of urls) {
			const photo = clientReportPhoto(
				url,
				date,
				[work.code, work.name].filter(Boolean).join(" · "),
			);
			if (!photo) continue;
			const previous = photos.get(photo.key);
			if (!previous) photos.set(photo.key, { ...photo, entryIds: [id] });
			else if (!previous.entryIds.includes(id)) previous.entryIds.push(id);
		}
	}
	for (const [id, entry] of entries)
		entry.description = [...(descriptions.get(id) ?? [])].join("\n");

	return {
		projectName: args.projectName,
		period: args.period,
		pendingCount,
		works: [...works.values()]
			.map((work) => ({
				...work,
				entries: work.entries.sort(
					(a, b) =>
						a.date.localeCompare(b.date) ||
						a.location.localeCompare(b.location),
				),
			}))
			.sort(
				(a, b) =>
					a.code.localeCompare(b.code, "lv", { numeric: true }) ||
					a.name.localeCompare(b.name),
			),
		photos: [...photos.values()].sort(
			(a, b) => a.date.localeCompare(b.date) || a.label.localeCompare(b.label),
		),
	};
}

export async function readClientAdditionalSource(
	tx: Prisma.TransactionClient,
	site: ReportSite,
	period: ClientAdditionalPeriod,
) {
	const { id: siteId, organizationId } = site;
	const end = new Date(`${period.through}T00:00:00.000Z`);
	end.setUTCDate(end.getUTCDate() + 1);
	const [analytics, records] = await Promise.all([
		tx.analytics.findUnique({
			where: { siteId },
			select: { currentWeekProgress: true },
		}),
		tx.sitediaryrecords.findMany({
			where: {
				...diaryRecordScope(siteId, organizationId),
				Date: { gte: new Date(`${period.from}T00:00:00.000Z`), lt: end },
				Works: { not: null },
			},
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
	]);
	return buildClientAdditionalSource({
		projectName: site.name,
		period,
		analytics: analytics?.currentWeekProgress,
		siteDiaryRecordsMap: site.siteDiaryRecordsMap,
		records,
	});
}

export function selectClientAdditionalPhotos(
	source: ClientAdditionalSource,
	works: ClientAdditionalWork[],
	photoKeys: string[],
) {
	const availableWorks = new Map(source.works.map((work) => [work.id, work]));
	const references = new Map<string, string>();
	for (const work of works) {
		const original = availableWorks.get(work.id);
		if (!original || original.code !== work.code)
			throw new ClientWeeklyError(
				400,
				"Papildu darbs vairs nav pieejams šajā periodā. Atjaunojiet atskaiti.",
			);
		if (
			(work.unit === "h" || work.unit === "min") &&
			original.unit !== work.unit
		)
			throw new ClientWeeklyError(
				400,
				"Darba laika mērvienībai jāatbilst Forma 2 pozīcijai.",
			);
		const availableEntries = new Map(
			original.entries.map((entry) => [entry.id, entry.date]),
		);
		for (const entry of work.entries) {
			if (availableEntries.get(entry.id) !== entry.date)
				throw new ClientWeeklyError(
					400,
					"Darba ieraksts vairs nav pieejams šajā periodā. Atjaunojiet atskaiti.",
				);
			references.set(
				entry.id,
				[work.code || work.name, entry.date].join(" · "),
			);
		}
	}
	const availablePhotos = new Map(
		source.photos.map((photo) => [photo.key, photo]),
	);
	return photoKeys.map((key) => {
		const photo = availablePhotos.get(key);
		const labels = photo?.entryIds.flatMap((id) => {
			const reference = references.get(id);
			return reference ? [reference] : [];
		});
		if (!photo || !labels?.length)
			throw new ClientWeeklyError(
				400,
				"Izvēlētais foto vairs nav pieejams atlasītajiem papildu darbiem.",
			);
		return { photo, reference: [...new Set(labels)].join(" / ") };
	});
}
