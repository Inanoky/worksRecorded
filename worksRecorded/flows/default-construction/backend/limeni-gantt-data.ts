import "server-only";
import { createHash } from "node:crypto";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/utils/db";
import { LIMENI_ORGANIZATION_ID } from "../lib/diary-photos";
import { getDefaultConstructionQuantityComparison } from "../lib/quantity-plan-actual";
import type { GanttData, GanttTask } from "../planner/master";
import { plannerToday } from "../planner/model";
import {
	readVisualLayerSettings,
	resolveVisualWorkLayer,
	visualLayerPositionIds,
	visualLayerStyles,
} from "../visual/layer-settings";
import { organizationPlanningContacts } from "../visual/organization-contacts";
import {
	applyVisualPlanProgressUpdate,
	compareVisualPlanProgress,
	summarizeVisualPlanProgress,
	VISUAL_PLAN_TYPE,
} from "../visual/planning-model";

const dateOnly = (date: Date) => date.toISOString().slice(0, 10);
const resourceKey = (id: string) =>
	createHash("sha256").update(id).digest("hex").slice(0, 24);
async function readSchedule(
	db: Prisma.TransactionClient = prisma,
	siteId?: string,
) {
	const organizationId = LIMENI_ORGANIZATION_ID;
	const [sites, plans, contacts] = await Promise.all([
		db.site.findMany({
			where: { organizationId, id: siteId },
			select: { id: true, name: true },
			orderBy: [{ name: "asc" }, { id: "asc" }],
		}),
		db.constructionPlan.findMany({
			where: {
				siteId,
				site: { organizationId },
				planType: VISUAL_PLAN_TYPE,
				archivedAt: null,
				startDate: { not: null },
			},
			orderBy: [{ startDate: "asc" }, { id: "asc" }],
			select: {
				id: true,
				siteId: true,
				work: true,
				location: true,
				startDate: true,
				date: true,
				version: true,
				unit: true,
				quantity: true,
				actualStartDate: true,
				visualDrawingId: true,
				visualAreas: true,
				visualPlanningContact: {
					select: { id: true, siteId: true, name: true },
				},
				progressUpdates: {
					select: { id: true, date: true, percent: true, version: true },
					orderBy: { date: "desc" },
				},
				whatsAppTaskSends: {
					where: { organizationId, status: "sent" },
					select: { recipientLabel: true, provider: true, recipient: true },
					orderBy: { createdAt: "desc" },
					take: 1,
				},
			},
		}),
		siteId ? [] : organizationPlanningContacts(organizationId),
	]);
	const people = new Map(contacts.map((c) => [c.id, c.name]));
	const schedule = plans.flatMap((p) => {
		if (!p.startDate) return [];
		const meta = (p.visualAreas ?? {}) as Record<string, unknown>;
		const ref =
			typeof meta.organizationContact === "string"
				? meta.organizationContact
				: null;
		const local =
			p.visualPlanningContact?.siteId === p.siteId
				? p.visualPlanningContact
				: null;
		const contact = (ref ? people.get(ref) : local?.name) ?? null;
		const send = p.whatsAppTaskSends[0];
		const crew =
			send && ["wasender", "whapi"].includes(send.provider)
				? send.recipientLabel?.trim() || null
				: null;
		const key = crew
			? `group:${send.recipient}`
			: contact
				? ref || local?.id
				: null;
		const fields = {
			id: p.id,
			siteId: p.siteId,
			work: p.work,
			location: p.location,
			version: p.version,
			startDate: dateOnly(p.startDate),
			endDate: dateOnly(p.date),
			quantity: p.quantity,
			unit: p.unit,
			archivedAt: null,
			drawingId: p.visualDrawingId,
			contact,
			crew,
			resourceId: key ? resourceKey(key) : null,
		};
		return [{ p, fields, meta }];
	});
	return { sites, plans, schedule };
}

export async function readCalendarSchedule() {
	const { sites, schedule } = await readSchedule();
	const names = new Map(sites.map((s) => [s.id, s.name]));
	return schedule.map(({ fields }) => {
		const project = names.get(fields.siteId);
		if (!project) throw Error("Projektu saraksts ir mainījies.");
		return { ...fields, project };
	});
}

export async function readGantt(
	db: Prisma.TransactionClient = prisma,
	siteId?: string,
): Promise<GanttData> {
	const organizationId = LIMENI_ORGANIZATION_ID;
	const today = plannerToday();
	const { sites, plans, schedule } = await readSchedule(db, siteId);
	const ids = [...new Set(plans.map((t) => t.siteId))];
	const projects = ids.length
		? await db.site.findMany({
				where: { id: { in: ids }, organizationId },
				select: {
					id: true,
					siteDiaryRecordsMap: true,
					sitediaryrecords: {
						where: {
							organizationId,
							archivedAt: null,
							Date: { gte: plans[0].startDate ?? undefined },
						},
						select: {
							id: true,
							Date: true,
							Works: true,
							Location: true,
							Units: true,
							Amounts: true,
							Comments_Custom_1: true,
						},
					},
				},
			})
		: [];
	const byProject = new Map(
		projects.map((s) => {
			const config = (s.siteDiaryRecordsMap ?? {}) as Record<string, unknown>;
			const settings = readVisualLayerSettings(config);
			const actuals = s.sitediaryrecords.flatMap((r) => {
				if (!r.Date) return [];
				const q = getDefaultConstructionQuantityComparison(r, config);
				return [
					{
						id: r.id,
						date: plannerToday(r.Date),
						work: r.Works ?? "",
						location: r.Location ?? "",
						unit: r.Units ?? "",
						quantity: q.enabled ? q.actualAmount : r.Amounts,
					},
				];
			});
			return [
				s.id,
				{
					actuals,
					settings,
					styles: visualLayerStyles(settings),
					positions: visualLayerPositionIds(config),
				},
			];
		}),
	);
	const active = new Map(plans.map((p) => [p.id, p.siteId]));
	const tasks: GanttTask[] = [];
	for (const { p, fields, meta } of schedule) {
		const project = byProject.get(p.siteId);
		if (!project) continue;
		const predecessors = Array.isArray(meta.predecessorIds)
			? meta.predecessorIds.filter(
					(id): id is string =>
						typeof id === "string" && active.get(id) === p.siteId,
				)
			: [];
		const manual = summarizeVisualPlanProgress(
			p.progressUpdates.map((e) => ({ ...e, date: dateOnly(e.date) })),
		);
		const progress = applyVisualPlanProgressUpdate(
			fields,
			{
				...compareVisualPlanProgress(fields, project.actuals, today),
				actualStartDate: p.actualStartDate ? dateOnly(p.actualStartDate) : null,
			},
			today,
			manual,
		);
		progress.actualIds = [];
		const category =
			project.styles[
				resolveVisualWorkLayer(p.work, project.settings, project.positions)
			]?.label ?? "Citi darbi";
		tasks.push({
			...fields,
			predecessors,
			category,
			progress,
		});
	}
	return { sites, tasks, today };
}
