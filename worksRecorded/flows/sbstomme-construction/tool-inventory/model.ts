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

export type ToolPerson = {
	key: string;
	name: string;
	kind: "worker" | "manager";
	siteIds: string[];
};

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
		responsiblePersonKey: string | null;
		writtenOffAt: string | null;
		writtenOffByName: string | null;
		writeOffReason: string | null;
		canWriteOff: boolean;
		photoUpdatedAt?: string | null;
		historyCount?: number;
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
	transferRequest?: { workerName: string } | null;
};

export type ToolAssignmentEvent = {
	id: string;
	actorName: string;
	fromPersonKey: string | null;
	fromPersonName: string | null;
	toPersonKey: string | null;
	toPersonName: string | null;
	createdAt: string;
};

export const changeLabels = {
	name: "Instrumenta nosaukums",
	model: "Modelis",
	manufacturer: "Ražotājs",
	serialNumber: "Sērijas nr.",
	owner: "Īpašnieks",
	purchaseDate: "Iegādes datums",
	warrantyUntil: "Garantijas termiņš",
	photo: "Foto",
} as const;

export const maxToolPhotoBytes = 4 * 1024 * 1024;

export type ToolChange = {
	id: string;
	field: keyof typeof changeLabels;
	actorName: string;
	fromValue: string | null;
	toValue: string | null;
	createdAt: string;
};

export type ToolHistory = {
	changes?: ToolChange[];
	movements: ToolMovement[];
	assignments: ToolAssignmentEvent[];
};

export type InventoryData = {
	projects: ToolProject[];
	people: ToolPerson[];
	tools: InventoryTool[];
	directInventory?: boolean;
	transferRequestsEnabled?: boolean;
	registrationRequestsEnabled?: boolean;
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

export function responsiblePersonLabel(
	tool: Pick<InventoryTool, "responsiblePerson" | "responsiblePersonKey">,
	people: ToolPerson[],
) {
	return (
		people.find((person) => person.key === tool.responsiblePersonKey)?.name ??
		tool.responsiblePerson
	);
}

export function responsiblePersonStatus(
	tool: Pick<InventoryTool, "responsiblePerson" | "responsiblePersonKey">,
	people: ToolPerson[],
) {
	if (tool.responsiblePersonKey)
		return people.some((person) => person.key === tool.responsiblePersonKey)
			? "assigned"
			: "unavailable";
	return tool.responsiblePerson ? "unlinked" : "unassigned";
}

export function toolPersonOptionLabel(
	person: ToolPerson,
	people: ToolPerson[],
	projects: ToolProject[],
) {
	const role = person.kind === "worker" ? "Darbinieks" : "Vadītājs";
	const names = projects
		.filter(({ id }) => person.siteIds.includes(id))
		.map(({ name }) => name)
		.join(", ");
	const duplicate = people.some(
		(other) =>
			other.key !== person.key &&
			normalizedText(other.name) === normalizedText(person.name),
	);
	return [
		person.name,
		role,
		names,
		duplicate ? `ID ${person.key.slice(-8)}` : "",
	]
		.filter(Boolean)
		.join(" · ");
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
const personKey = z
	.string()
	.regex(/^(worker|user):.+$/u)
	.max(500)
	.nullable();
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
		responsiblePersonKey: personKey.optional(),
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

const toolSelectionSchema = z
	.array(
		z.object({ id: z.string().uuid(), revision: z.number().int().positive() }),
	)
	.min(1)
	.max(5000)
	.refine((tools) => new Set(tools.map(({ id }) => id)).size === tools.length);

export const toolBulkEditSchema = z.object({
	action: z.literal("bulk"),
	tools: toolSelectionSchema,
	changes: z
		.object({
			location: bulkLocationSchema.optional(),
			owner: optionalText.optional(),
			responsiblePersonKey: personKey.optional(),
		})
		.strict()
		.refine((value) =>
			Object.values(value).some((field) => field !== undefined),
		),
});

export type ToolBulkEdit = z.infer<typeof toolBulkEditSchema>;

export const toolWriteOffSchema = z.object({
	action: z.literal("writeoff"),
	tools: toolSelectionSchema,
	reason: z.string().trim().min(1).max(500),
});

export type ToolWriteOff = z.infer<typeof toolWriteOffSchema>;
