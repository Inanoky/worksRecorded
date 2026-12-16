import "server-only";
import { approvedActor } from "@/flows/sbstomme-construction/access";
import { getSbStommeOwnerAccess } from "@/flows/sbstomme-construction/owner-access";
import { projectPermissions } from "@/flows/sbstomme-construction/permissions";
import { resolveFlowModuleKeyForRuntime } from "@/lib/flows/resolve-flow-module-server";
import { FLOW_MODULE_KEYS } from "@/lib/flows/types";
import { prisma } from "@/lib/utils/db";

export async function requireForma2FlowAccess(
	userId: string,
	siteId: string,
	organizationId: string | null,
	sbStommeAccess?: "read" | "write",
) {
	const flow = await resolveFlowModuleKeyForRuntime({ siteId, organizationId });
	if (
		flow !== FLOW_MODULE_KEYS.SBSTOMME_CONSTRUCTION &&
		sbStommeAccess === "read" &&
		(await getSbStommeOwnerAccess(userId, organizationId))
	) {
		return { sbStomme: true };
	}
	if (flow === FLOW_MODULE_KEYS.DEFAULT_CONSTRUCTION)
		return { sbStomme: false };

	if (flow === FLOW_MODULE_KEYS.SBSTOMME_CONSTRUCTION && sbStommeAccess) {
		const approval = await approvedActor(
			prisma,
			siteId,
			{ kind: "user", id: userId },
			organizationId ?? undefined,
		);
		if (!approval) throw new Error("Nav piekļuves Forma 2.");
		const permissions = projectPermissions(approval.actor);
		if (!permissions.seeCosts) throw new Error("Nav piekļuves Forma 2.");
		if (sbStommeAccess === "write" && !permissions.changeForma2)
			throw new Error("Nav piekļuves Forma 2 labošanai.");
		return { sbStomme: true };
	}

	throw new Error(
		"Forma 2 analytics is available only for Default Construction",
	);
}
