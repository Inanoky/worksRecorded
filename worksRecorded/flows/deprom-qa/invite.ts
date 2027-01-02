import "server-only";
import { prisma } from "@/lib/utils/db";
import type { ResolvedWhatsAppIdentity } from "@/lib/utils/whatsapp-helpers/meta/identity";
import { issueTicket, type Project, project } from "./store";

export async function sendInvitation(p: Project) {
	const sender = process.env.META_PHONE_NUMBER_ID;
	const access = process.env.META_ACCESS_TOKEN;
	if (!access || !sender || !p.waId)
		throw Error("Missing registered sender or inspector");
	const flow_token = await issueTicket(p);
	const res = await fetch(
		"https://graph.facebook.com/v25.0/" + sender + "/messages",
		{
			method: "POST",
			headers: {
				Authorization: "Bearer " + access,
				"Content-Type": "application/json",
			},
			body: JSON.stringify({
				messaging_product: "whatsapp",
				to: p.waId,
				type: "interactive",
				interactive: {
					type: "flow",
					header: { type: "text", text: "DEPROM · Factory QA" },
					body: {
						text: [
							p.name,
							"Choose a panel and inspection. Record each check, deviation and photo.",
							"View panel status and photos\nhttps://www.worksrecorded.com/deprom-qa/" +
								encodeURIComponent(p.siteId),
							"With this project selected, send any text to start another inspection.",
						].join("\n\n"),
					},
					action: {
						name: "flow",
						parameters: {
							flow_message_version: "3",
							mode: "published",
							flow_token,
							flow_id: p.state.flowId,
							flow_cta: "Start inspection",
							flow_action: "data_exchange",
						},
					},
				},
			}),
		},
	);
	const out = await res.json();
	if (!res.ok || !out.messages?.[0]?.id)
		throw Error(
			"WhatsApp send failed: " + String(out.error?.code ?? res.status),
		);
	return String(out.messages[0].id);
}
export async function handleQaRequest(sender: string, from: string) {
	if (!from || sender !== process.env.META_PHONE_NUMBER_ID) return false;
	const identity = await prisma.whatsAppIdentity.findFirst({
		where: {
			provider: "meta",
			status: "active",
			waId: from,
			businessPhoneNumberId: sender,
		},
		select: { id: true },
	});
	if (!identity) return false;
	const rows = await prisma.sitediarysettings.findMany({
		where: { targets: { path: ["identityId"], equals: identity.id } },
		select: { siteId: true },
		take: 2,
	});
	if (rows.length !== 1 || !rows[0].siteId) return false;
	const p = await project(rows[0].siteId);
	if (!p || p.waId !== from || p.state.identityId !== identity.id) return false;
	await sendInvitation(p);
	return true;
}
export async function handleSelectedQaText(
	sender: string,
	resolved: ResolvedWhatsAppIdentity,
	body: string,
) {
	const { user, worker, identity, replyTarget } = resolved;
	const siteId = user?.lastSelectedSiteIdforWhatsapp;
	const organizationId = user?.organizationId;
	const text = body.trim().toLowerCase();
	if (
		!text ||
		!siteId ||
		!organizationId ||
		!identity?.id ||
		!user.id ||
		worker ||
		!sender ||
		sender !== process.env.META_PHONE_NUMBER_ID ||
		!replyTarget ||
		["change", "project", "projekts"].includes(text)
	)
		return false;
	const p = await project(siteId, { organizationId, identityId: identity.id });
	if (
		!p ||
		p.org !== organizationId ||
		p.inspector?.id !== user.id ||
		p.waId !== replyTarget ||
		p.state.identityId !== identity.id
	)
		return false;
	await sendInvitation(p);
	return true;
}
