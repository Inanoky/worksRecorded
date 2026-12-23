import "server-only";

import { Prisma } from "@prisma/client";
import type { z } from "zod";
import { contentFingerprint } from "./client-report-translation";
import { readClientWeeklySource } from "./client-weekly-data";
import {
	type ClientWeek,
	type ClientWeeklyDraft,
	type ClientWeeklyEditorData,
	ClientWeeklyError,
	type ClientWeeklyPhoto,
	clientWeeklyContentSchema,
	type clientWeeklySaveSchema,
	clientWeeklyTranslationSchema,
} from "./client-weekly-report";

type WeeklySite = Parameters<typeof readClientWeeklySource>[1];
type SaveInput = z.infer<typeof clientWeeklySaveSchema>;

function dateFor(week: ClientWeek) {
	return new Date(`${week.start}T00:00:00.000Z`);
}

export function selectedClientPhotos(
	keys: string[],
	photos: ClientWeeklyPhoto[],
) {
	const byKey = new Map(photos.map((photo) => [photo.key, photo]));
	return keys.map((key) => {
		const photo = byKey.get(key);
		if (!photo)
			throw new ClientWeeklyError(
				400,
				"Izvēlētais foto vairs nav pieejams šajā projekta nedēļā.",
			);
		return photo;
	});
}

export async function readClientWeeklyEditor(
	tx: Prisma.TransactionClient,
	site: WeeklySite,
	week: ClientWeek,
	canSave: boolean,
): Promise<ClientWeeklyEditorData> {
	const [source, saved] = await Promise.all([
		readClientWeeklySource(tx, site, week),
		tx.sbStommeWeeklyClientReport.findFirst({
			where: {
				siteId: site.id,
				organizationId: site.organizationId,
				weekStart: dateFor(week),
			},
			select: { revision: true, english: true, swedish: true, photoKeys: true },
		}),
	]);
	let draft: ClientWeeklyDraft = {
		revision: 0,
		english: source.content,
		swedish: null,
		photoKeys: [],
	};
	if (saved) {
		const english = clientWeeklyContentSchema.parse(saved.english);
		const swedish =
			saved.swedish === null
				? null
				: clientWeeklyTranslationSchema.parse(saved.swedish);
		draft = {
			revision: saved.revision,
			english,
			swedish:
				swedish?.sourceFingerprint === contentFingerprint(english)
					? swedish
					: null,
			photoKeys: saved.photoKeys,
		};
	}
	return {
		projectName: site.name,
		week,
		draft,
		generated: source.content,
		photos: source.photos,
		canSave,
	};
}

export async function saveClientWeeklyDraft(
	tx: Prisma.TransactionClient,
	site: WeeklySite,
	week: ClientWeek,
	userId: string,
	input: SaveInput,
) {
	if (
		input.swedish &&
		input.swedish.sourceFingerprint !== contentFingerprint(input.english)
	)
		throw new ClientWeeklyError(
			409,
			"Avota teksts ir mainīts. Atjaunojiet zviedru tulkojumu.",
		);
	if (input.photoKeys.length)
		selectedClientPhotos(
			input.photoKeys,
			(await readClientWeeklySource(tx, site, week)).photos,
		);
	const data = {
		english: input.english as Prisma.InputJsonObject,
		swedish: input.swedish
			? (input.swedish as Prisma.InputJsonObject)
			: Prisma.DbNull,
		photoKeys: input.photoKeys,
		updatedByUserId: userId,
	};
	if (input.revision === 0) {
		try {
			await tx.sbStommeWeeklyClientReport.create({
				data: {
					siteId: site.id,
					organizationId: site.organizationId,
					weekStart: dateFor(week),
					...data,
				},
			});
		} catch (error) {
			if (
				error instanceof Prisma.PrismaClientKnownRequestError &&
				error.code === "P2002"
			)
				throw new ClientWeeklyError(
					409,
					"Melnraksts jau ir saglabāts. Atjaunojiet atskaiti.",
				);
			throw error;
		}
	} else {
		const updated = await tx.sbStommeWeeklyClientReport.updateMany({
			where: {
				siteId: site.id,
				organizationId: site.organizationId,
				weekStart: dateFor(week),
				revision: input.revision,
			},
			data: { ...data, revision: { increment: 1 } },
		});
		if (updated.count !== 1)
			throw new ClientWeeklyError(
				409,
				"Melnraksts ir mainīts. Atjaunojiet atskaiti pirms saglabāšanas.",
			);
	}
	return { revision: input.revision + 1 };
}
