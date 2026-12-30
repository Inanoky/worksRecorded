import "server-only";
import { prisma } from "@/lib/utils/db";
import { LIMENI_ORGANIZATION_ID } from "../../lib/diary-photos";

export async function scheduleCalendarRefresh(
	target: { siteId: string } | { userId: string },
) {
	if (!process.env.LIMENI_GOOGLE_CLIENT_ID) return;
	try {
		const { after } = await import("next/server");
		after(async () => {
			try {
				if (
					"siteId" in target &&
					!(await prisma.site.findFirst({
						where: {
							id: target.siteId,
							organizationId: LIMENI_ORGANIZATION_ID,
						},
						select: { id: true },
					}))
				)
					return;
				const { syncCalendars } = await import("./sync");
				await syncCalendars("userId" in target ? target.userId : undefined);
			} catch {
				console.error("[limeni-calendar] Background sync failed");
			}
		});
	} catch {
		console.error("[limeni-calendar] Background scheduling failed");
	}
}
