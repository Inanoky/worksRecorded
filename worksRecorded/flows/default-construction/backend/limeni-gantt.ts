import "server-only";
import { z } from "zod";
import { loadDashboardFlowModuleKey } from "@/lib/dashboard/dashboard-request-data";
import { FLOW_MODULE_KEYS } from "@/lib/flows/types";
import { prisma } from "@/lib/utils/db";
import { isSuperUserId } from "@/lib/utils/super-user";
import { LIMENI_ORGANIZATION_ID } from "../lib/diary-photos";
import { reschedule } from "../planner/master";
import { dateSchema } from "../planner/model";
import { VISUAL_PLAN_TYPE } from "../visual/planning-model";
import {
	createRevision,
	serializeVisualPlan,
	updatePlanningRow,
} from "../visual/planning-store";
import { requireVisualAccess } from "../visual/store";
import { readGantt } from "./limeni-gantt-data";

export async function ganttScope(userId: string) {
	if (isSuperUserId(userId)) return null;
	const account = await prisma.user.findUnique({
		where: { id: userId },
		select: { organizationId: true, status: true },
	});
	if (
		account?.organizationId !== LIMENI_ORGANIZATION_ID ||
		(account.status !== null && account.status !== "active") ||
		(await loadDashboardFlowModuleKey(account.organizationId, false)) !==
			FLOW_MODULE_KEYS.DEFAULT_CONSTRUCTION
	)
		return null;
	return `${userId}:${account.organizationId}`;
}

const version = z.number().int().positive();
const uuid = z.string().uuid();
const changeSchema = z
	.object({
		kind: z.literal("schedule"),
		siteId: uuid,
		edit: z
			.object({
				id: uuid,
				version,
				startDate: dateSchema,
				endDate: dateSchema,
				predecessors: z.array(uuid).max(200).optional(),
			})
			.strict(),
		versions: z.record(uuid, version),
	})
	.strict();

export async function saveGantt(userId: string, input: unknown) {
	const change = changeSchema.parse(input);
	const { siteId } = change;
	await requireVisualAccess(userId, siteId);
	await prisma.$transaction(
		async (tx) => {
			const data = await readGantt(tx, siteId);
			const next = reschedule(data, change);
			const changed = next.tasks.filter(
				(t) => t.version !== change.versions[t.id],
			);
			const scope = { siteId, planType: VISUAL_PLAN_TYPE, archivedAt: null };
			const rows = await tx.constructionPlan.findMany({
				where: { ...scope, id: { in: changed.map((t) => t.id) } },
			});
			const order = changed.sort((a, b) => a.id.localeCompare(b.id));
			for (const item of order) {
				const row = rows.find((r) => r.id === item.id);
				if (!row) throw Error("Uzdevums nav atrasts.");
				const plan = serializeVisualPlan(row);
				const geometry = {
					...plan.geometry,
					predecessorIds: item.predecessors,
				};
				delete geometry.mutationId;
				const saved = await updatePlanningRow(
					tx,
					{ ...scope, id: row.id, version: change.versions[row.id] },
					{
						startDate: new Date(item.startDate),
						date: new Date(item.endDate),
						visualAreas: geometry,
						updatedBy: userId,
					},
				);
				await createRevision(tx, saved, "update", userId);
			}
		},
		{ isolationLevel: "Serializable", timeout: 15000 },
	);
}
