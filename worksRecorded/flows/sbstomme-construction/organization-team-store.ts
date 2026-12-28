import "server-only";
import type { Prisma } from "@prisma/client";
import { z } from "zod";
import { SB_STOMME_ORGANIZATION_ID as organizationId } from "@/flows/default-construction/sb-stomme-inline-plan/model";
import { organizationWorkerWhere } from "@/lib/flows/worker-organization-scope";
import { prisma } from "@/lib/utils/db";
import { requireUser } from "@/lib/utils/requireUser";
import {
	type Contact,
	contactSchema,
	isManager,
	type Reminder,
	reminderSchema,
	type Target,
	teamPhone,
	validTeamPhone,
} from "./organization-team";

const targetSchema = z.object({
	id: z.string().min(1),
	kind: z.enum(["worker", "user"]),
});
const member = { organizationId };
const workers = organizationWorkerWhere(organizationId);
type Db = Prisma.TransactionClient;
type Result =
	| { ok: true; id: string }
	| {
			ok: false;
			error: "invalid" | "duplicate" | "email" | "missing" | "delivery";
	  };

export async function activeTeamUser() {
	const { id } = await requireUser();
	const viewer = await prisma.user.findFirst({
		where: { id, organizationId, status: "active" },
		select: { id: true },
	});
	if (!viewer) throw new Error("Nav piekļuves organizācijas komandai.");
	return viewer.id;
}

async function current(db: Db, target: Target) {
	return target.kind === "worker"
		? db.workers.findFirst({
				where: { ...workers, id: target.id },
				select: { phone: true },
			})
		: db.user.findFirst({
				where: { ...member, id: target.id },
				select: { phone: true, status: true },
			});
}

async function duplicate(db: Db, phone: string, target?: Target) {
	const select = { id: true, phone: true };
	const [accounts, employees] = await Promise.all([
		db.user.findMany({ where: member, select }),
		db.workers.findMany({ where: workers, select }),
	]);
	return (
		accounts.some(
			(row) =>
				(target?.kind !== "user" || row.id !== target.id) &&
				teamPhone(row.phone) === phone,
		) ||
		employees.some(
			(row) =>
				(target?.kind !== "worker" || row.id !== target.id) &&
				teamPhone(row.phone) === phone,
		)
	);
}

async function serialize<T>(task: (db: Db) => Promise<T>) {
	for (let attempt = 0; ; attempt++) {
		try {
			return await prisma.$transaction(task, {
				isolationLevel: "Serializable",
			});
		} catch (error) {
			if (
				attempt >= 2 ||
				!(
					error &&
					typeof error === "object" &&
					"code" in error &&
					error.code === "P2034"
				)
			)
				throw error;
		}
	}
}

export async function storeContact(
	input: Contact,
	target?: Target,
	invitation?: { email: string; deliver: (email: string) => Promise<boolean> },
): Promise<Result> {
	await activeTeamUser();
	const parsed = contactSchema.safeParse(input);
	if (
		!parsed.success ||
		(target !== undefined && !targetSchema.safeParse(target).success)
	)
		return { ok: false, error: "invalid" };
	const { role, firstName, lastName, whatsappLanguage } = parsed.data;
	const manager = isManager(role);
	if (target && manager !== (target.kind === "user"))
		return { ok: false, error: "invalid" };
	const email = z
		.string()
		.trim()
		.toLowerCase()
		.email()
		.safeParse(invitation?.email);
	if (
		manager &&
		!target &&
		(role === "unassigned" || !invitation || !email.success)
	)
		return { ok: false, error: "invalid" };
	const phone = teamPhone(parsed.data.phone) || null;
	const saved = await serialize<Result>(async (db) => {
		const existing = target ? await current(db, target) : null;
		if (target && !existing) return { ok: false, error: "missing" };
		const changed = !existing || teamPhone(existing.phone) !== (phone ?? "");
		if (phone && changed && (await duplicate(db, phone, target)))
			return { ok: false, error: "duplicate" };
		if (target && changed) {
			const field = target.kind === "worker" ? "workerId" : "userId";
			await db.whatsAppIdentity.updateMany({
				where: { [field]: target.id },
				data: { [field]: null },
			});
		}
		const contactPhone = changed ? { phone } : {};
		if (manager) {
			const data = {
				firstName,
				lastName,
				...(role === "unassigned" ? {} : { role }),
				...contactPhone,
			};
			if (target) {
				await db.user.update({
					where: { id: target.id, organizationId },
					data,
				});
				return { ok: true, id: target.id };
			}
			if (
				!email.success ||
				(await db.user.findFirst({
					where: { email: { equals: email.data, mode: "insensitive" } },
					select: { id: true },
				}))
			)
				return { ok: false, error: "email" };
			const created = await db.user.create({
				data: {
					id: crypto.randomUUID(),
					organizationId,
					...data,
					email: email.data,
					profileImage: "",
					status: "pending",
				},
				select: { id: true },
			});
			return { ok: true, id: created.id };
		}
		const data = {
			name: firstName,
			surname: lastName,
			...contactPhone,
			role: role === "worker" ? null : role,
			whatsappLanguage: whatsappLanguage ?? "lv",
		};
		if (target) {
			await db.workers.update({ where: { ...workers, id: target.id }, data });
			return { ok: true, id: target.id };
		}
		const created = await db.workers.create({
			data: {
				...data,
				organizationId,
				siteId: null,
				remindersEnabled: false,
				timezone: "Europe/Riga",
			},
			select: { id: true },
		});
		return { ok: true, id: created.id };
	});
	if (saved.ok && manager && !target && invitation && email.success) {
		let delivered = false;
		try {
			delivered = await invitation.deliver(email.data);
		} catch {
			delivered = false;
		}
		if (!delivered) {
			await prisma.user.deleteMany({
				where: {
					id: saved.id,
					organizationId,
					status: "pending",
					email: email.data,
				},
			});
			return { ok: false, error: "delivery" };
		}
	}
	return saved;
}

export async function requireTeamTarget(target: Target, forReminder = false) {
	const viewer = await activeTeamUser();
	if (!targetSchema.safeParse(target).success)
		throw new Error("Nederīgi dati.");
	const found = await current(prisma, target);
	if (!found) throw new Error("Komandas dalībnieks nav atrasts.");
	if (
		forReminder &&
		(("status" in found && found.status !== "active") ||
			!found.phone ||
			!validTeamPhone(found.phone) ||
			(await duplicate(prisma, teamPhone(found.phone), target)))
	)
		throw new Error("Pārbaudiet tālruņa numuru.");
	return viewer;
}

export async function storeReminder(target: Target, input: Reminder) {
	const parsed = reminderSchema.safeParse(input);
	if (!parsed.success) return { ok: false };
	const { remindersEnabled, reminderText, reminderTime } = parsed.data;
	await requireTeamTarget(target, remindersEnabled);
	const data = {
		reminderTime: reminderTime
			? new Date(`1970-01-01T${reminderTime}:00.000Z`)
			: null,
		remindersEnabled,
		reminderText: reminderText || null,
	};
	const result =
		target.kind === "worker"
			? await prisma.workers.updateMany({
					where: { ...workers, id: target.id },
					data,
				})
			: await prisma.user.updateMany({
					where: { ...member, id: target.id },
					data,
				});
	return { ok: result.count === 1 };
}
