import { z } from "zod";

const timeSchema = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);

export const tgemNotificationSettingsSchema = z
	.object({
		enabled: z.boolean(),
		weekdays: z
			.array(z.number().int().min(1).max(7))
			.min(1)
			.max(7)
			.transform((days) => [...new Set(days)].sort((a, b) => a - b)),
		startTime: timeSchema,
		endTime: timeSchema,
		recipientHourlyLimit: z.number().int().min(1).max(20),
		recipientDailyLimit: z.number().int().min(1).max(100),
		organizationDailyLimit: z.number().int().min(1).max(200),
	})
	.refine((value) => value.startTime < value.endTime, {
		path: ["endTime"],
		message: "End time must follow start time",
	})
	.refine((value) => value.recipientHourlyLimit <= value.recipientDailyLimit, {
		path: ["recipientDailyLimit"],
		message: "Daily limit must not be lower than hourly limit",
	});

export type TgemNotificationSettings = z.infer<
	typeof tgemNotificationSettingsSchema
>;

export const DEFAULT_TGEM_NOTIFICATION_SETTINGS: TgemNotificationSettings = {
	enabled: false,
	weekdays: [1, 2, 3, 4, 5],
	startTime: "09:00",
	endTime: "18:00",
	recipientHourlyLimit: 3,
	recipientDailyLimit: 10,
	organizationDailyLimit: 100,
};

export const tgemNotificationRecipientSettingsSchema = z
	.object({
		userId: z.string().trim().min(1),
		enabled: z.boolean(),
		email: z
			.string()
			.trim()
			.toLowerCase()
			.max(320)
			.refine(
				(email) => email === "" || z.string().email().safeParse(email).success,
			),
	})
	.refine((value) => !value.enabled || value.email !== "", {
		path: ["email"],
		message: "Enabled recipients require an email address",
	});

export const tgemNotificationRecipientsSchema = z
	.array(tgemNotificationRecipientSettingsSchema)
	.max(1000)
	.refine(
		(recipients) =>
			new Set(recipients.map((recipient) => recipient.userId)).size ===
			recipients.length,
	);

export type TgemNotificationRecipient = z.infer<
	typeof tgemNotificationRecipientSettingsSchema
> & {
	name: string;
	accountEmail: string;
};

export type TgemNotificationSettingsData = {
	organizationId: string;
	settings: TgemNotificationSettings;
	revision: number;
	canManage: boolean;
	deliveryConfigured: boolean;
	recipients: TgemNotificationRecipient[];
	availableRecipients: TgemNotificationRecipient[];
};
