import "server-only";

import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/utils/db";
import { isSuperUserId } from "@/lib/utils/super-user";

export async function getAuthorizedProjectSite(
	userId: string,
	siteId: string,
	db: Pick<Prisma.TransactionClient, "site"> = prisma,
) {
	return db.site.findFirst({
		where: isSuperUserId(userId)
			? { id: siteId }
			: {
					id: siteId,
					organization: {
						users: {
							some: { id: userId },
						},
					},
				},
		select: {
			id: true,
			name: true,
			organizationId: true,
			bisCaseId: true,
			bisCaseNumber: true,
			siteDiaryRecordsMap: true,
			organization: {
				select: { orgLanguage: true, name: true },
			},
		},
	});
}
