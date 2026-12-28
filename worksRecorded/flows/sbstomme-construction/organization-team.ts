import { z } from "zod";
import {
	getPhoneDigits,
	normalizeInternationalPhoneForWhatsApp,
} from "@/lib/utils/phone/international-phone";
import { workerLanguage, workerLanguageSchema } from "./whatsapp-language";

export const managerRoles = ["site manager", "project manager"] as const;
export const workerRoles = ["worker", "quality_control"] as const;
export const roles = [...workerRoles, ...managerRoles, "unassigned"] as const;
export type TeamRole = (typeof roles)[number];
export type MemberKind = "user" | "worker";

export function isManager(role: TeamRole) {
	return (
		role === "site manager" ||
		role === "project manager" ||
		role === "unassigned"
	);
}

export function teamPhone(value?: string | null) {
	const digits = getPhoneDigits(value).replace(/^00/, "");
	return digits.length === 8 && !/^\s*(\+|00)/.test(value ?? "")
		? `371${digits}`
		: digits;
}

export function validTeamPhone(value: string) {
	return (
		!value.trim() ||
		(/^\+?[\d\s().-]+$/.test(value.trim()) &&
			!!normalizeInternationalPhoneForWhatsApp(teamPhone(value)))
	);
}

const name = z.string().trim().max(50);
const workerName = name.min(2).regex(/^[\p{L}' -]+$/u);
export const contactSchema = z
	.object({
		firstName: name,
		lastName: name,
		phone: z.string().trim().max(40).refine(validTeamPhone),
		role: z.enum(roles),
		whatsappLanguage: workerLanguageSchema.optional(),
	})
	.refine(
		(data) =>
			isManager(data.role) ||
			(workerName.safeParse(data.firstName).success &&
				workerName.safeParse(data.lastName).success),
	);
export type Contact = z.infer<typeof contactSchema>;

export const reminderSchema = z
	.object({
		remindersEnabled: z.boolean(),
		reminderTime: z
			.string()
			.regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/)
			.or(z.literal("")),
		reminderText: z.string().trim().max(300),
	})
	.refine((data) => !data.remindersEnabled || !!data.reminderTime);
export type Reminder = z.infer<typeof reminderSchema>;

export type Target = { kind: MemberKind; id: string };
type Common = {
	id: string;
	role: string | null;
	phone: string | null;
	reminderTime: string | Date | null;
	remindersEnabled: boolean | null;
	reminderText: string | null;
};
export type TeamAccount = Common & {
	firstName: string;
	lastName: string;
	email: string;
	status: string | null;
};
export type TeamWorker = Common & {
	name: string | null;
	surname: string | null;
	whatsappLanguage?: string | null;
};
export type TeamRow = Contact &
	Reminder &
	Target & {
		email: string;
		status: string | null;
		key: string;
		duplicate: boolean;
	};

function teamRow(kind: MemberKind, person: TeamAccount | TeamWorker): TeamRow {
	const manager = "email" in person;
	const time = person.reminderTime ? new Date(person.reminderTime) : null;
	return {
		id: person.id,
		key: `${kind}:${person.id}`,
		kind,
		firstName: manager ? person.firstName : (person.name ?? ""),
		lastName: manager ? person.lastName : (person.surname ?? ""),
		email: manager ? person.email : "",
		phone: teamPhone(person.phone),
		role: manager
			? person.role === "project manager" || person.role === "site manager"
				? person.role
				: "unassigned"
			: person.role === "quality_control"
				? "quality_control"
				: "worker",
		whatsappLanguage: manager
			? undefined
			: workerLanguage(person.whatsappLanguage),
		status: manager ? person.status : "active",
		remindersEnabled: !!person.remindersEnabled,
		reminderTime:
			time && Number.isFinite(time.getTime())
				? time.toISOString().slice(11, 16)
				: "",
		reminderText: person.reminderText ?? "",
		duplicate: false,
	};
}

export function teamRows(users: TeamAccount[], workers: TeamWorker[]) {
	const rows = [
		...users.map((user) => teamRow("user", user)),
		...workers.map((worker) => teamRow("worker", worker)),
	];
	const count = new Map<string, number>();
	for (const { phone } of rows)
		if (phone) count.set(phone, (count.get(phone) ?? 0) + 1);
	for (const row of rows) row.duplicate = (count.get(row.phone) ?? 0) > 1;
	return rows;
}

export function phoneClash(rows: TeamRow[], phone: string, editing?: TeamRow) {
	const normalized = teamPhone(phone);
	if (!normalized || normalized === editing?.phone) return undefined;
	return rows.find(
		(row) => row.phone === normalized && row.key !== editing?.key,
	);
}
