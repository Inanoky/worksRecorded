import { z } from "zod";

import { locationKinds } from "./model";

export const transferToolLimit = 10;
export const toolDropdownLimit = 200;

export const transferDestinations = ["project", "warehouse", "repair"] as const;
export type TransferDestination = (typeof transferDestinations)[number];

export type TransferCounts = {
	selected: number;
	requested: number;
	alreadyThere: number;
	pending: number;
};

export const transferItemOutcomeLabels = {
	registered: "Pievienots",
	moved: "Pārvietots",
	written_off: "Izlaists (norakstīts)",
	already_at_destination: "Jau galamērķī",
};

export const transferItemSchema = z.object({
	id: z.string().uuid(),
	revision: z.number().int().positive(),
	name: z.string(),
	serialNumber: z.string().nullable(),
	fromLocation: z.string(),
	registration: z
		.object({
			intake: z.string().uuid().optional(),
			manufacturer: z.string().max(80).nullable(),
			model: z.string().max(80).nullable(),
		})
		.optional(),
	outcome: z
		.enum(["registered", "moved", "written_off", "already_at_destination"])
		.optional(),
	snapshot: z
		.object({
			model: z.string().nullable(),
			manufacturer: z.string().nullable(),
			locationKind: z.enum(locationKinds),
			locationSiteId: z.string().nullable(),
		})
		.optional(),
});

export type TransferItem = z.infer<typeof transferItemSchema>;

export function transferApprovalSummary(items: TransferItem[]) {
	if (items[0]?.outcome === "registered")
		return "Instruments pievienots reģistram.";
	if (!items.some(({ outcome }) => outcome)) return null;
	const moved = items.filter(({ outcome }) => outcome === "moved").length;
	const writtenOff = items.filter(
		({ outcome }) => outcome === "written_off",
	).length;
	const alreadyThere = items.filter(
		({ outcome }) => outcome === "already_at_destination",
	).length;
	return [
		`Pārvietoti instrumenti: ${moved} no ${items.length}.`,
		writtenOff ? `Norakstīti un izlaisti: ${writtenOff}.` : "",
		alreadyThere ? `Jau galamērķī: ${alreadyThere}.` : "",
	]
		.filter(Boolean)
		.join(" ");
}

export const transferDecisionSchema = z.object({
	action: z.literal("decide-transfer"),
	requestId: z.string().uuid(),
	decision: z.enum(["approved", "declined"]),
});

export type TransferDecision = z.infer<typeof transferDecisionSchema>;

export const transferStatusLabels = {
	draft: "Melnraksts",
	pending: "Gaida apstiprinājumu",
	approved: "Apstiprināts",
	declined: "Noraidīts",
};

export type TransferRequest = {
	id: string;
	status: keyof typeof transferStatusLabels;
	workerName: string;
	items: TransferItem[];
	destinationName: string;
	submittedAt: string | null;
	decidedAt: string | null;
	decidedByName: string | null;
};
