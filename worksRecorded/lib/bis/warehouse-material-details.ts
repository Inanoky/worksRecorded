export type WarehouseMaterialDetails = {
	name?: string | null;
	cost?: number | null;
	costCode?: string | null;
	measurementUnit?: string | null;
	invoiceDate?: Date | null;
	materialDate?: Date | null;
	supplierName?: string | null;
};

const sharedPhotoFields = [
	"invoiceDate",
	"materialDate",
	"supplierName",
] as const;

export type WarehousePhotoEdit = {
	siteId: string;
	sourcePhoto: string;
	positionCount: number;
	fields: (typeof sharedPhotoFields)[number][];
};

export function getWarehousePhotoChanges(
	details: WarehouseMaterialDetails,
	fields: WarehousePhotoEdit["fields"],
) {
	return Object.fromEntries(
		sharedPhotoFields
			.filter((field) => fields.includes(field) && details[field] !== undefined)
			.map((field) => [field, details[field]]),
	) as Pick<WarehouseMaterialDetails, (typeof sharedPhotoFields)[number]>;
}

export function normalizeWarehouseSupplierName(value?: string | null) {
	return value?.trim().replace(/\s+/g, " ") || null;
}

export function getWarehouseSupplierNames(
	values: Iterable<string | null | undefined>,
) {
	const byName = new Map<string, string>();
	for (const value of values) {
		const name = normalizeWarehouseSupplierName(value);
		if (!name) continue;
		const key = name.toLocaleLowerCase("lv");
		if (!byName.has(key)) byName.set(key, name);
	}
	return Array.from(byName.values()).sort((left, right) =>
		left.localeCompare(right, "lv"),
	);
}
