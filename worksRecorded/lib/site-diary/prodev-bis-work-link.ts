import { z } from "zod";

const bisNumber = z.string().regex(/^\d+$/);
const materialDraftSchema = z.object({
	id: z.string().uuid(),
	label: z.string().min(1).max(120),
});
const workLinkSchema = z.object({
	caseId: bisNumber,
	recordId: bisNumber,
	number: bisNumber,
	status: z.enum(["draft", "approving", "approved", "rejected"]),
	materialDrafts: z.array(materialDraftSchema).optional().catch(undefined),
});

export type ProdevBisWorkLink = z.infer<typeof workLinkSchema>;
export type ProdevMaterialDraftLink = z.infer<typeof materialDraftSchema>;

export function readProdevMaterialDeliveryDraft(metadata: unknown) {
	const value = (metadata as { prodevMaterialDeliveryDraft?: unknown } | null)
		?.prodevMaterialDeliveryDraft;
	const result = materialDraftSchema.safeParse(value);
	return result.success ? result.data : undefined;
}

export function readProdevBisWorkLink(metadata: unknown) {
	const value = (metadata as { prodevBisWorkLink?: unknown } | null)
		?.prodevBisWorkLink;
	const result = workLinkSchema.safeParse(value);
	return result.success ? result.data : undefined;
}

export function getProdevBisWorkUrl(link: ProdevBisWorkLink) {
	return `https://bis.gov.lv/bisp/lv/portal/logbooks/performed_works/${link.recordId}/edit`;
}
