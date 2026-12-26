import { z } from "zod";

export const transferToolLimit = 10;

export const transferDestinations = ["project", "warehouse", "repair"] as const;
export type TransferDestination = (typeof transferDestinations)[number];

export type TransferCounts = {
	selected: number;
	requested: number;
	alreadyThere: number;
	pending: number;
};

export const transferItemSchema = z.object({
	id: z.string().uuid(),
	revision: z.number().int().positive(),
	name: z.string(),
	serialNumber: z.string().nullable(),
	fromLocation: z.string(),
	snapshot: z
		.object({
			model: z.string().nullable(),
			manufacturer: z.string().nullable(),
			locationKind: z.enum(transferDestinations),
			locationSiteId: z.string().nullable(),
		})
		.optional(),
});

export type TransferItem = z.infer<typeof transferItemSchema>;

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
