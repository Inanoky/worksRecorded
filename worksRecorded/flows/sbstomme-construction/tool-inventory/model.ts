import { z } from "zod";

export const locationKinds = [
	"unknown",
	"project",
	"warehouse",
	"repair",
	"unmapped",
] as const;
export type LocationKind = (typeof locationKinds)[number];
export type ToolProject = { id: string; name: string };

export type ToolLocation = {
	locationKind: LocationKind;
	locationSiteId: string | null;
	locationName: string | null;
};

export type ToolFields = {
	name: string;
	model: string | null;
	manufacturer: string | null;
	serialNumber: string | null;
	owner: string | null;
	purchaseDate: string | null;
	warrantyUntil: string | null;
	responsiblePerson: string | null;
};

export type InventoryTool = ToolFields &
	ToolLocation & {
		id: string;
		revision: number;
		sourceSheet: string | null;
		sourceRow: number | null;
	};

export type ImportTool = ToolFields &
	ToolLocation & {
		sourceKey: string;
		sourceSheet: string;
		sourceRow: number;
		alreadyImported: boolean;
		warnings: string[];
	};

export type ToolMovement = {
	id: string;
	actorName: string;
	fromLocation: string | null;
	toLocation: string;
	createdAt: string;
};

export type InventoryData = {
	projects: ToolProject[];
	tools: InventoryTool[];
};

export const locationLabels: Record<LocationKind, string> = {
	unknown: "Nav norādīta",
	project: "Objekts",
	warehouse: "Noliktava",
	repair: "Remonts",
	unmapped: "Nepiesaistīta vieta",
};

export function locationLabel(
	location: ToolLocation,
	projects: ToolProject[] = [],
) {
	if (location.locationKind === "project") {
		const project = projects.find(({ id }) => id === location.locationSiteId);
		return project?.name ?? location.locationName ?? locationLabels.project;
	}
	return location.locationName ?? locationLabels[location.locationKind];
}

export function locationFilterKey(location: ToolLocation) {
	if (location.locationKind === "project" && location.locationSiteId) {
		return `project:${location.locationSiteId}`;
	}
	if (location.locationKind === "project") return "unmapped";
	return location.locationKind;
}

export function normalizedText(value: string) {
	return value
		.normalize("NFKC")
		.trim()
		.replace(/\s+/g, " ")
		.toLocaleLowerCase("lv");
}

export function normalizedOwner(value: string | null) {
	if (!value) return null;
	const normalized = normalizedText(value);
	if (normalized === "fleet" || normalized === "hilti fleet")
		return "Hilti Fleet";
	if (normalized === "sb stomme" || normalized === "sbstomme")
		return "SB Stomme";
	return value;
}

export function normalizeInventoryDate(value: string | null): string | null {
	if (!value) return null;
	const text = value.trim();
	if (!text) return null;
	const yearFirst = /^(\d{4})[./-](\d{1,2})(?:[./-](\d{1,2}))?$/.exec(text);
	const dayFirst = /^(\d{1,2})[./-](\d{1,2})[./-](\d{4})\.?$/.exec(text);
	const parts = yearFirst
		? {
				year: Number(yearFirst[1]),
				month: Number(yearFirst[2]),
				day: yearFirst[3] ? Number(yearFirst[3]) : null,
			}
		: dayFirst
			? {
					year: Number(dayFirst[3]),
					month: Number(dayFirst[2]),
					day: Number(dayFirst[1]),
				}
			: null;
	if (!parts || parts.year < 1000 || parts.month < 1 || parts.month > 12)
		return text;
	const month = `${parts.year}-${String(parts.month).padStart(2, "0")}`;
	if (parts.day === null) return month;
	const date = new Date(Date.UTC(parts.year, parts.month - 1, parts.day));
	return date.getUTCMonth() === parts.month - 1 &&
		date.getUTCDate() === parts.day
		? `${month}-${String(parts.day).padStart(2, "0")}`
		: text;
}

export function inventoryDatePickerValue(value: string | null) {
	const normalized = normalizeInventoryDate(value);
	if (!normalized) return "";
	if (/^\d{4}-(0[1-9]|1[0-2])$/.test(normalized)) return `${normalized}-01`;
	const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(normalized);
	if (!match) return "";
	const date = new Date(
		Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])),
	);
	return date.toISOString().slice(0, 10) === normalized ? normalized : "";
}

export function resolveImportedLocation(
	value: string | null,
	projects: ToolProject[],
): ToolLocation {
	if (!value)
		return {
			locationKind: "unknown",
			locationSiteId: null,
			locationName: null,
		};
	const normalized = normalizedText(value);
	const matches = projects.filter(
		({ name }) => normalizedText(name) === normalized,
	);
	if (matches.length === 1) {
		return {
			locationKind: "project",
			locationSiteId: matches[0].id,
			locationName: matches[0].name,
		};
	}
	if (["noliktava", "noliktavā", "warehouse"].includes(normalized)) {
		return {
			locationKind: "warehouse",
			locationSiteId: null,
			locationName: null,
		};
	}
	if (["remonts", "remontā", "repair", "in repair"].includes(normalized)) {
		return { locationKind: "repair", locationSiteId: null, locationName: null };
	}
	return {
		locationKind: "unmapped",
		locationSiteId: null,
		locationName: value,
	};
}

export function serialKey(serial: string | null) {
	return serial ? normalizedText(serial) : null;
}

export function serialCounts(tools: { serialNumber: string | null }[]) {
	const counts = new Map<string, number>();
	for (const { serialNumber } of tools) {
		const key = serialKey(serialNumber);
		if (key) counts.set(key, (counts.get(key) ?? 0) + 1);
	}
	return counts;
}

export function toolWarnings(
	tool: ToolFields & ToolLocation,
	counts: Map<string, number>,
) {
	const warnings: string[] = [];
	const key = serialKey(tool.serialNumber);
	if (!key) warnings.push("Nav sērijas nr.");
	else {
		if (key.includes("?")) warnings.push("Nepilnīgs sērijas nr.");
		if ((counts.get(key) ?? 0) > 1) warnings.push("Sērijas nr. atkārtojas");
	}
	if (!tool.owner) warnings.push("Nav īpašnieka");
	if (tool.purchaseDate && !inventoryDatePickerValue(tool.purchaseDate)) {
		warnings.push("Jāpārbauda iegādes datums");
	}
	if (
		tool.warrantyUntil &&
		!/^\d{4}-\d{2}(-\d{2})?$/.test(tool.warrantyUntil)
	) {
		warnings.push("Jāpārbauda garantijas termiņš");
	}
	if (tool.locationKind === "unknown") warnings.push("Nav atrašanās vietas");
	if (locationFilterKey(tool) === "unmapped")
		warnings.push("Jāpiesaista atrašanās vieta");
	return warnings;
}

const optionalText = z
	.string()
	.trim()
	.max(500)
	.nullable()
	.transform((value) => value || null);
export const toolEditSchema = z
	.object({
		id: z.string().uuid().optional(),
		revision: z.number().int().positive().optional(),
		name: z.string().trim().min(1).max(500),
		model: optionalText,
		manufacturer: optionalText,
		serialNumber: optionalText,
		owner: optionalText,
		purchaseDate: optionalText,
		warrantyUntil: optionalText,
		responsiblePerson: optionalText,
		locationKind: z.enum(locationKinds),
		locationSiteId: z.string().min(1).nullable(),
		locationName: optionalText,
	})
	.refine((value) => !value.id || value.revision !== undefined);

export type ToolEdit = z.infer<typeof toolEditSchema>;

const bulkLocationSchema = z.object({
	locationKind: z.enum(["unknown", "project", "warehouse", "repair"]),
	locationSiteId: z.string().min(1).nullable(),
	locationName: optionalText,
});

export const toolBulkEditSchema = z.object({
	action: z.literal("bulk"),
	tools: z
		.array(
			z.object({
				id: z.string().uuid(),
				revision: z.number().int().positive(),
			}),
		)
		.min(1)
		.max(5000)
		.refine(
			(tools) => new Set(tools.map(({ id }) => id)).size === tools.length,
		),
	changes: z
		.object({
			location: bulkLocationSchema.optional(),
			owner: optionalText.optional(),
			responsiblePerson: optionalText.optional(),
		})
		.refine((value) =>
			Object.values(value).some((field) => field !== undefined),
		),
});

export type ToolBulkEdit = z.infer<typeof toolBulkEditSchema>;
