import "server-only";
import {
	approvedActor,
	readApprovedProjectActor,
} from "@/flows/sbstomme-construction/access";
import { getSbStommeOwnerAccess } from "@/flows/sbstomme-construction/owner-access";
import { projectPermissions } from "@/flows/sbstomme-construction/permissions";
import {
	resolveFlowModuleKeyForRuntime,
	resolveProjectUiFlow,
} from "@/lib/flows/resolve-flow-module-server";
import { FLOW_MODULE_KEYS } from "@/lib/flows/types";
import { prisma } from "@/lib/utils/db";

export type Forma2Access = "read" | "write" | "delete";

export async function requireForma2FlowAccess(
	userId: string,
	siteId: string,
	organizationId: string | null,
	sbStommeAccess?: Forma2Access,
) {
	const context = { siteId, organizationId };
	const flow =
		sbStommeAccess === "delete"
			? (await resolveProjectUiFlow(context)).flowModuleKey
			: await resolveFlowModuleKeyForRuntime(context);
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
		const principal = { kind: "user", id: userId } as const;
		if (sbStommeAccess === "delete") {
			const approval = organizationId
				? await readApprovedProjectActor(
						prisma,
						siteId,
						organizationId,
						principal,
					)
				: null;
			if (approval?.actor.role !== "project_manager")
				throw new Error("Nav piekļuves Forma 2 dzēšanai.");
			return { sbStomme: true };
		}
		const approval = await approvedActor(
			prisma,
			siteId,
			principal,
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
