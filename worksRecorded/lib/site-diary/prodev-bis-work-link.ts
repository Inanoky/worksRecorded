import { z } from "zod";

const bisNumber = z.string().regex(/^\d+$/);
const workLinkSchema = z.object({
	caseId: bisNumber,
	recordId: bisNumber,
	number: bisNumber,
	status: z.enum(["draft", "approving", "approved"]),
});

export type ProdevBisWorkLink = z.infer<typeof workLinkSchema>;

export function readProdevBisWorkLink(metadata: unknown) {
	const value = (metadata as { prodevBisWorkLink?: unknown } | null)
		?.prodevBisWorkLink;
	const result = workLinkSchema.safeParse(value);
	return result.success ? result.data : undefined;
}

export function getProdevBisWorkUrl(link: ProdevBisWorkLink) {
	return `https://bis.gov.lv/bisp/lv/portal/logbooks/performed_works/${link.recordId}/edit`;
}
