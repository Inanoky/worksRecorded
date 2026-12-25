import type { Prisma } from "@prisma/client";

export function organizationWorkerWhere(
	organizationId: string,
): Prisma.workersWhereInput {
	return {
		OR: [
			{ organizationId },
			{ organizationId: null, Site: { organizationId } },
		],
	};
}
