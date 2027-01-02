import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { z } from "zod";
import { FLOW_MODULE_KEYS } from "@/lib/flows/types";
import { prisma } from "@/lib/utils/db";
import { isSuperUserId } from "@/lib/utils/super-user";
import { type Board, panelSchema, reportSchema } from "./model";

export const stateSchema = z.object({
	kind: z.literal("deprom-qa"),
	version: z.number().int(),
	identityId: z.string(),
	flowId: z.string().regex(/^\d+$/),
	images: z.array(z.string()).length(6),
	panels: z.array(panelSchema),
	reports: z.array(reportSchema),
	tickets: z.array(z.object({ digest: z.string(), expires: z.number() })),
});
export type State = z.infer<typeof stateSchema>;
export const digest = (token: string) =>
	createHash("sha256").update(token).digest("hex");
export const prefix = "depqa.";

export async function project(
	siteId: string,
	scope?: { organizationId: string; identityId: string },
) {
	const row = await prisma.sitediarysettings.findUnique({
		where: {
			siteId,
			...(scope
				? {
						organizationId: scope.organizationId,
						targets: { path: ["identityId"], equals: scope.identityId },
					}
				: {}),
		},
		select: {
			id: true,
			organizationId: true,
			targets: true,
			Site: { select: { organizationId: true, name: true } },
		},
	});
	const org = row?.organizationId;
	if (!row || !org || !row.Site || row.Site.organizationId !== org) return null;
	const parsed = stateSchema.safeParse(row.targets);
	if (!parsed.success) return null;
	const state = parsed.data;
	const [assignment, identity] = await Promise.all([
		prisma.flowAssignment.findUnique({
			where: { organizationId: org },
			select: { enabled: true, flowModuleKey: true },
		}),
		prisma.whatsAppIdentity.findFirst({
			where: {
				id: state.identityId,
				status: "active",
				provider: "meta",
				businessPhoneNumberId:
					process.env.META_PHONE_NUMBER_ID || "unconfigured",
			},
			select: { userId: true, waId: true, phone: true },
		}),
	]);
	if (
		!assignment?.enabled ||
		assignment.flowModuleKey !== FLOW_MODULE_KEYS.DEPROM_QA
	)
		return null;
	const inspector = identity?.userId
		? await prisma.user.findFirst({
				where: { id: identity.userId, status: "active" },
				select: { id: true, phone: true, firstName: true, lastName: true },
			})
		: null;
	const digits = (s: string | null | undefined) => s?.replace(/\D/g, "") || "";
	const active = !!(
		inspector &&
		identity?.waId &&
		digits(identity.phone) === digits(inspector.phone) &&
		digits(inspector.phone)
	);
	return {
		siteId,
		id: row.id,
		org,
		name: row.Site.name,
		state,
		inspector: active ? inspector : null,
		waId: active ? identity?.waId : null,
	};
}
export type Project = NonNullable<Awaited<ReturnType<typeof project>>>;
export async function updateState(p: Project, next: State) {
	const { count } = await prisma.sitediarysettings.updateMany({
		where: {
			id: p.id,
			siteId: p.siteId,
			organizationId: p.org,
			targets: { path: ["version"], equals: p.state.version },
		},
		data: { targets: { ...next, version: p.state.version + 1 } },
	});
	return count === 1;
}
export async function readBoard(
	siteId: string,
	userId: string,
): Promise<Board | null> {
	const p = await project(siteId);
	if (!p) return null;
	if (
		!isSuperUserId(userId) &&
		p.inspector?.id !== userId &&
		!(await prisma.user.findFirst({
			where: {
				id: userId,
				organizationId: p.org,
				OR: [{ status: null }, { status: "active" }],
			},
			select: { id: true },
		}))
	)
		return null;
	return {
		name: p.name,
		panels: p.state.panels,
		reports: p.state.reports.map((r) => ({ ...r, userId: "" })),
	};
}
export async function authenticatedProject(token: string) {
	const match = /^depqa\.([\da-f-]{36})\.[\w-]{43}$/.exec(token);
	if (!match) return null;
	const p = await project(match[1]);
	if (
		!p?.inspector ||
		!p.state.tickets.some(
			(t) => t.expires > Date.now() && t.digest === digest(token),
		)
	)
		return null;
	return { ...p, inspector: p.inspector };
}
export async function issueTicket(p: Project) {
	if (!p.inspector || !p.waId) throw Error("Inactive inspector");
	const token = prefix + p.siteId + "." + randomBytes(32).toString("base64url");
	const tickets = [
		...p.state.tickets.filter((t) => t.expires > Date.now()).slice(-7),
		{ digest: digest(token), expires: Date.now() + 7 * 86400000 },
	];
	if (!(await updateState(p, { ...p.state, tickets })))
		throw Error("Panel record changed");
	return token;
}
