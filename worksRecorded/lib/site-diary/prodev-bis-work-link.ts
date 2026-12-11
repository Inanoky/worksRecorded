import { z } from "zod";

const bisNumber = z.string().regex(/^\d+$/);
const materialDraftSchema = z.object({
	id: z.string().uuid(),
	label: z.string().min(1).max(120),
});
const bisRecordReferenceSchema = z.object({
	caseId: bisNumber,
	recordId: bisNumber,
	number: bisNumber,
});
const workLinkSchema = bisRecordReferenceSchema.extend({
	status: z.enum(["draft", "approving", "approved", "rejected"]),
	materialDrafts: z.array(materialDraftSchema).optional().catch(undefined),
});

export type ProdevBisMaterialReceiptLink = z.infer<
	typeof bisRecordReferenceSchema
>;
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

export function readProdevBisMaterialReceiptLink(metadata: unknown) {
	const value = (metadata as { bisMaterialReceipt?: unknown } | null)
		?.bisMaterialReceipt;
	const result = bisRecordReferenceSchema.safeParse(value);
	return result.success ? result.data : undefined;
}

export function getProdevBisWorkUrl(link: ProdevBisWorkLink) {
	return `https://bis.gov.lv/bisp/lv/portal/logbooks/performed_works/${link.recordId}/edit`;
}

export function getProdevBisMaterialReceiptUrl(
	link: ProdevBisMaterialReceiptLink,
) {
	return `https://bis.gov.lv/bisp/lv/portal/logbooks/received_construction_products/${link.recordId}/edit`;
}
