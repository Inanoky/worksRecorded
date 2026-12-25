import "server-only";
import type { Prisma } from "@prisma/client";
import type { ToolPerson } from "./model";

export async function readInventoryPeople(
	db: Prisma.TransactionClient,
	organizationId: string,
): Promise<ToolPerson[]> {
	const membershipWhere = {
		site: { organizationId },
		approvedAt: { not: null },
		approvedByUserId: { not: null },
	};
	const [workers, users] = await Promise.all([
		db.workers.findMany({
			where: {
				OR: [
					{ organizationId },
					{ organizationId: null, Site: { organizationId } },
				],
			},
			select: {
				id: true,
				name: true,
				surname: true,
				Site: { select: { id: true, organizationId: true } },
				sbStommeProjectMemberships: {
					where: { ...membershipWhere, role: "worker" },
					select: { siteId: true },
				},
			},
		}),
		db.user.findMany({
			where: { organizationId, status: "active" },
			select: {
				id: true,
				firstName: true,
				lastName: true,
				email: true,
				Site: { where: { organizationId }, select: { id: true } },
				sbStommeProjectMemberships: {
					where: {
						...membershipWhere,
						role: { in: ["foreman", "project_manager"] },
					},
					select: { siteId: true },
				},
			},
		}),
	]);
	const people: ToolPerson[] = [
		...workers.map(
			(worker): ToolPerson => ({
				key: `worker:${worker.id}`,
				name:
					[worker.name?.trim(), worker.surname?.trim()]
						.filter(Boolean)
						.join(" ") || `Darbinieks (${worker.id.slice(-8)})`,
				kind: "worker",
				siteIds: [
					...new Set([
						...(worker.Site && worker.Site.organizationId === organizationId
							? [worker.Site.id]
							: []),
						...worker.sbStommeProjectMemberships.map(({ siteId }) => siteId),
					]),
				],
			}),
		),
		...users.map(
			(user): ToolPerson => ({
				key: `user:${user.id}`,
				name:
					[user.firstName.trim(), user.lastName.trim()]
						.filter(Boolean)
						.join(" ") || user.email,
				kind: "manager",
				siteIds: [
					...new Set([
						...user.Site.map(({ id }) => id),
						...user.sbStommeProjectMemberships.map(({ siteId }) => siteId),
					]),
				],
			}),
		),
	];
	return people.sort(
		(a, b) => a.name.localeCompare(b.name, "lv") || a.key.localeCompare(b.key),
	);
}
