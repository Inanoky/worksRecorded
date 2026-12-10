import type { PlanningImage } from "./planning-image";
import { preparePlanningImageForSend } from "./planning-share-client";
import type { PlanningWhatsAppSiteContact } from "./planning-whatsapp";

export type PlanningWhatsAppSendResult = {
	sendId: string;
	status: "sent" | "partial" | "failed" | "processing";
	siteContact?: PlanningWhatsAppSiteContact;
	items: Array<{
		ordinal: number;
		page: number;
		section: string | null;
		status: string;
		metaMessageId: string | null;
		error: string | null;
	}>;
};

export async function readWasenderTaskReceipt(
	siteId: string,
	sendId: string,
	signal: AbortSignal,
) {
	const response = await fetch(
		`/api/sites/${encodeURIComponent(siteId)}/visual/whatsapp-task?sendId=${encodeURIComponent(sendId)}`,
		{ signal, cache: "no-store" },
	);
	if (!response.ok) throw new Error("Neizdevās pārbaudīt WhatsApp nosūtīšanu.");
	return (await response.json()) as PlanningWhatsAppSendResult;
}

export async function sendPlanningWhatsAppTask(args: {
	siteId: string;
	planId: string;
	planVersion: number;
	recipient: string;
	group?: { id: string; sender: string };
	message: string;
	siteContact: string;
	clientRequestId: string;
	images: PlanningImage[];
	signal: AbortSignal;
}) {
	const form = new FormData();
	form.set("planId", args.planId);
	form.set("planVersion", String(args.planVersion));
	form.set("recipient", args.recipient);
	if (args.group) {
		form.set("groupId", args.group.id);
		form.set("groupSender", args.group.sender);
	}
	form.set("message", args.message);
	form.set("siteContact", args.siteContact);
	form.set("clientRequestId", args.clientRequestId);
	form.set(
		"imageMetadata",
		JSON.stringify(
			args.images.map(({ page, section }) => ({
				page,
				...(section ? { section } : {}),
			})),
		),
	);
	for (const [index, image] of args.images.entries()) {
		const blob = await preparePlanningImageForSend(image.blob, args.signal);
		form.append("images", blob, `work-task-${index + 1}.jpg`);
	}
	const response = await fetch(
		`/api/sites/${encodeURIComponent(args.siteId)}/visual/whatsapp-task`,
		{ method: "POST", body: form, signal: args.signal },
	);
	const payload = await response.json().catch(() => null);
	if (!response.ok)
		throw new Error(
			typeof payload?.error === "string"
				? payload.error
				: "Neizdevās nosūtīt WhatsApp darba uzdevumu.",
		);
	return payload as PlanningWhatsAppSendResult;
}
