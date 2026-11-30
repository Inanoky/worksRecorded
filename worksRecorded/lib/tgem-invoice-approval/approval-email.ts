import { render } from "@react-email/render";
import { z } from "zod";
import { TgemApprovalEmail } from "@/components/email/TgemApprovalEmail";

export const tgemApprovalEmailPayloadSchema = z.object({
	from: z
		.string()
		.min(1)
		.max(320)
		.regex(/^[^\r\n]+$/),
	to: z.string().email(),
	subject: z.string(),
	text: z.string(),
	html: z.string(),
});

export type TgemApprovalEmailPayload = z.infer<
	typeof tgemApprovalEmailPayloadSchema
>;

export async function buildTgemApprovalEmail(input: {
	invoiceCaseId: string;
	siteId: string;
	to: string;
	from: string;
	appUrl: string;
}): Promise<TgemApprovalEmailPayload> {
	const origin = new URL(input.appUrl);
	if (origin.protocol !== "https:" || origin.username || origin.password) {
		throw new Error("notification_app_url_invalid");
	}
	const link = new URL("/dashboard/invoices", origin.origin);
	link.searchParams.set("project", input.siteId);
	link.searchParams.set("view", "approval");
	link.searchParams.set("invoice", input.invoiceCaseId);
	const reference = input.invoiceCaseId
		.replace(/[^a-zA-Z0-9-]/g, "")
		.slice(0, 8);
	const intro = "TGEM ir dokuments, kas gaida Jūsu apstiprinājumu.";
	const details = `Atsauce: ${reference}. Dokumenta dati ir redzami tikai pēc pierakstīšanās.`;
	const action = "Atvērt dokumentu";
	const footer =
		"Saite nepiešķir piekļuves tiesības un neapstiprina dokumentu. Ja dokuments jau ir apstiprināts, papildu darbība nav nepieciešama.";
	return tgemApprovalEmailPayloadSchema.parse({
		from: input.from,
		to: input.to.trim().toLowerCase(),
		subject: "TGEM — dokuments gaida Jūsu apstiprinājumu",
		text: `${intro}\n\n${details}\n\n${action}: ${link.href}\n\n${footer}`,
		html: await render(
			TgemApprovalEmail({ reference, documentUrl: link.href }),
		),
	});
}

export async function sendTgemApprovalEmail(
	payload: TgemApprovalEmailPayload,
	idempotencyKey: string,
) {
	const key = process.env.RESEND_API_KEY;
	if (!key) throw new Error("notification_provider_not_configured");
	const response = await fetch("https://api.resend.com/emails", {
		method: "POST",
		headers: {
			Authorization: `Bearer ${key}`,
			"Content-Type": "application/json",
			"Idempotency-Key": idempotencyKey,
		},
		body: JSON.stringify(payload),
		signal: AbortSignal.timeout(10_000),
	});
	if (!response.ok) throw new Error(`email_provider_http_${response.status}`);
	const result: unknown = await response.json();
	const parsed = z.object({ id: z.string().min(1) }).safeParse(result);
	if (!parsed.success) throw new Error("email_provider_response_invalid");
	return parsed.data.id;
}
