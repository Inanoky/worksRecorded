import type { Prisma } from "@prisma/client";
import { diaryEditFields, sameDiaryValue } from "./diary-edit-input";
import { reconcileDiaryQuantityUnit } from "./diary-quantity-units";

type DiaryField = keyof typeof diaryEditFields.shape;
type DiaryFields = Partial<Record<DiaryField, unknown>>;
const fields = Object.keys(diaryEditFields.shape) as DiaryField[];

function isJsonObject(
	value: Prisma.JsonValue | undefined,
): value is Prisma.JsonObject {
	return value != null && typeof value === "object" && !Array.isArray(value);
}

export function readDiaryHumanEdit(metadata: Prisma.JsonValue | undefined) {
	const edit = isJsonObject(metadata) ? metadata.diaryHumanEdit : undefined;
	if (!isJsonObject(edit)) return null;
	const edited = edit.fields;
	return {
		fields: Array.isArray(edited)
			? fields.filter((field) => edited.includes(field))
			: [],
		work: typeof edit.work === "string" ? edit.work : null,
	};
}

export function recordDiaryHumanEdit(
	prior: DiaryFields & { evalMetadata?: Prisma.JsonValue },
	submitted: Record<string, unknown>,
	saved: Record<string, unknown>,
	userId: string,
	quantity: { unit: string | null | undefined; useActualQuantity: boolean },
): Prisma.InputJsonObject | null {
	const derived: DiaryFields =
		Object.hasOwn(saved, "Works") &&
		!sameDiaryValue("Works", prior.Works, saved.Works)
			? reconcileDiaryQuantityUnit(
					prior,
					quantity.unit,
					quantity.useActualQuantity,
				)
			: {};
	const editedFields = fields.filter(
		(field) =>
			Object.hasOwn(saved, field) &&
			Object.hasOwn(submitted, field) &&
			submitted[field] !== undefined &&
			!(
				Object.hasOwn(derived, field) &&
				sameDiaryValue(field, derived[field], saved[field])
			) &&
			!sameDiaryValue(field, prior[field], saved[field]) &&
			sameDiaryValue(field, submitted[field], saved[field]),
	);
	const metadata = prior.evalMetadata;
	if (!editedFields.length || (metadata != null && !isJsonObject(metadata)))
		return null;
	const previous = readDiaryHumanEdit(metadata);
	const work = editedFields.includes("Works") ? saved.Works : previous?.work;
	return {
		...metadata,
		diaryHumanEdit: {
			editedAt: new Date().toISOString(),
			editedByUserId: userId,
			fields: [...new Set([...(previous?.fields ?? []), ...editedFields])],
			work: typeof work === "string" && work.trim() ? work : null,
		},
	};
}
