import {
	locationFilterKey,
	locationLabel,
	type ToolLocation,
	type ToolProject,
} from "../model";
import { normalizePhotoSerials, photoSerialKey } from "../photo-model";

export type MoveTool = ToolLocation & {
	id: string;
	name: string;
	manufacturer: string | null;
	model: string | null;
	serialNumber: string | null;
	revision: number;
	photoUpdatedAt: string | null;
};

export type MoveInventory = {
	site: ToolProject;
	projects: ToolProject[];
	tools: MoveTool[];
};

export type Destination = ToolLocation & {
	key: string;
	title: string;
};

export function destinations(projects: ToolProject[]): Destination[] {
	return [
		...projects.map(({ id, name }) => ({
			key: `project:${id}`,
			title: name,
			locationKind: "project" as const,
			locationSiteId: id,
			locationName: name,
		})),
		{
			key: "warehouse",
			title: "Noliktava",
			locationKind: "warehouse",
			locationSiteId: null,
			locationName: null,
		},
		{
			key: "repair",
			title: "Remonts",
			locationKind: "repair",
			locationSiteId: null,
			locationName: null,
		},
	];
}

function fold(value: string) {
	return value
		.normalize("NFKD")
		.replace(/\p{M}/gu, "")
		.toLowerCase()
		.replace(/[^\p{L}\p{N}]+/gu, "");
}

export function matches(query: string, value: string) {
	const text = fold(value);
	return query
		.trim()
		.split(/\s+/)
		.every((word) => text.includes(fold(word)));
}

export function toolSearchText(tool: MoveTool, projects: ToolProject[]) {
	return [
		tool.name,
		tool.manufacturer,
		tool.model,
		tool.serialNumber,
		locationLabel(tool, projects),
	]
		.filter(Boolean)
		.join(" ");
}

export function resolveScans(serials: string[], tools: MoveTool[]) {
	const matched = new Set<string>();
	const unresolved: string[] = [];
	for (const serial of normalizePhotoSerials(serials)) {
		const key = photoSerialKey(serial);
		const candidates = tools.filter(
			(t) => photoSerialKey(t.serialNumber) === key,
		);
		if (candidates.length === 1) matched.add(candidates[0].id);
		else unresolved.push(serial);
	}
	return { matched: [...matched], unresolved };
}

export function moveRequest(selection: MoveTool[], target: Destination) {
	return {
		action: "bulk" as const,
		tools: selection
			.filter((t) => locationFilterKey(t) !== target.key)
			.map(({ id, revision }) => ({ id, revision })),
		changes: {
			location: {
				locationKind: target.locationKind,
				locationSiteId: target.locationSiteId,
				locationName: target.locationName,
			},
		},
	};
}

export type MoveRequest = ReturnType<typeof moveRequest>;
