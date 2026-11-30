"use client";

import { Bell, Check, Loader2, Plus, X } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { useRefreshSettings } from "@/components/settings/SettingsRefreshContext";
import {
	type TgemNotificationSettingsData,
	tgemNotificationRecipientsSchema,
	tgemNotificationSettingsSchema,
} from "@/lib/tgem-invoice-approval/notification-settings";
import {
	retryTgemApprovalNotifications,
	saveTgemNotificationSettings,
} from "@/server/actions/tgem-notification-settings-actions";

function getCopy(language?: string | null) {
	if (language === "lv")
		return {
			title: "Paziņojumi par rēķinu apstiprināšanu",
			description:
				"E-pasts pašreizējam apstiprinātājam ar saiti uz rēķinu. Viens paziņojums katrā apstiprināšanas solī; atkārtoti atgādinājumi netiek sūtīti.",
			enabled: "Sūtīt apstiprināšanas e-pastus",
			recipients: "Paziņojumu saņēmēji",
			recipientsHelp:
				"Paziņojumus saņem tikai šeit pievienotie lietotāji, kad pienāk viņu apstiprināšanas solis. Norādiet saņēmēja e-pastu; var izmantot arī konta adresi. Izmaiņas stājas spēkā pēc saglabāšanas.",
			selectRecipient: "Lietotājs, kuru pievienot",
			chooseRecipient: "Izvēlieties lietotāju",
			addRecipient: "Pievienot saņēmēju",
			removeRecipient: "Noņemt saņēmēju",
			email: "Paziņojumu e-pasts",
			useAccountEmail: "Izmantot konta e-pastu",
			noRecipients:
				"Saņēmēji nav pievienoti. Pievienojiet lietotāju, kuram sūtīt paziņojumus.",
			invalidRecipients:
				"Katram pievienotajam saņēmējam norādiet derīgu e-pasta adresi. Ja lietotāju saraksts ir mainījies, pārlādējiet iestatījumus.",
			days: "Sūtīšanas dienas",
			weekdays: [
				"Pirmdiena",
				"Otrdiena",
				"Trešdiena",
				"Ceturtdiena",
				"Piektdiena",
				"Sestdiena",
				"Svētdiena",
			],
			start: "Sūtīt no",
			end: "Sūtīt līdz",
			zone: "Laiks pēc Rīgas laika (Europe/Riga). Ārpus izvēlētā laika paziņojumi gaida rindā.",
			privacy: "E-pastā netiek iekļautas summas, piegādātāji vai pielikumi.",
			admin:
				"Šos iestatījumus var mainīt tikai organizācijas TGEM administrators.",
			service:
				"E-pasta sūtīšanas pakalpojums vēl nav sagatavots. Sazinieties ar sistēmas administratoru.",
			save: "Saglabāt paziņojumus",
			retryQueued: "Atkārtot gaidošo paziņojumu nosūtīšanu",
			queued: "Gaidošie paziņojumi nodoti apstrādei.",
			queueFailed:
				"Daži paziņojumi joprojām gaida nosūtīšanu. Mēģiniet vēlreiz.",
			saving: "Saglabā…",
			saved: "Paziņojumu iestatījumi saglabāti.",
			invalid:
				"Pārbaudiet sūtīšanas dienas un laiku. Beigu laikam jābūt vēlākam par sākuma laiku.",
			access: "Nav tiesību mainīt šos iestatījumus.",
			conflict:
				"Iestatījumus mainīja cits administrators. Pārskatiet jaunākās vērtības un mēģiniet vēlreiz.",
			failed: "Iestatījumus neizdevās saglabāt. Mēģiniet vēlreiz.",
		};
	if (language === "ru")
		return {
			title: "Уведомления о согласовании счетов",
			description:
				"Письмо текущему согласующему со ссылкой на счет. Одно уведомление на каждый шаг согласования; повторных напоминаний нет.",
			enabled: "Отправлять письма о согласовании",
			recipients: "Получатели уведомлений",
			recipientsHelp:
				"Уведомления получают только добавленные пользователи, когда наступает их шаг согласования. Укажите адрес; можно использовать почту аккаунта. Изменения вступают в силу после сохранения.",
			selectRecipient: "Пользователь для добавления",
			chooseRecipient: "Выберите пользователя",
			addRecipient: "Добавить получателя",
			removeRecipient: "Удалить получателя",
			email: "Почта для уведомлений",
			useAccountEmail: "Использовать почту аккаунта",
			noRecipients:
				"Получатели не добавлены. Добавьте пользователя для отправки уведомлений.",
			invalidRecipients:
				"Укажите действительный адрес для каждого добавленного получателя. Если список пользователей изменился, обновите настройки.",
			days: "Дни отправки",
			weekdays: [
				"Понедельник",
				"Вторник",
				"Среда",
				"Четверг",
				"Пятница",
				"Суббота",
				"Воскресенье",
			],
			start: "Отправлять с",
			end: "Отправлять до",
			zone: "Время Риги (Europe/Riga). Вне выбранного времени уведомления остаются в очереди.",
			privacy: "В письме нет сумм, поставщиков и приложений.",
			admin: "Изменять настройки может только администратор организации TGEM.",
			service:
				"Почтовая служба еще не настроена. Обратитесь к системному администратору.",
			save: "Сохранить уведомления",
			retryQueued: "Повторить отправку ожидающих уведомлений",
			queued: "Ожидающие уведомления переданы на обработку.",
			queueFailed:
				"Некоторые уведомления еще ожидают отправки. Повторите попытку.",
			saving: "Сохранение…",
			saved: "Настройки уведомлений сохранены.",
			invalid:
				"Проверьте дни и время отправки. Время окончания должно быть позже начала.",
			access: "Нет прав для изменения настроек.",
			conflict:
				"Другой администратор изменил настройки. Проверьте новые значения и повторите попытку.",
			failed: "Не удалось сохранить настройки. Повторите попытку.",
		};
	return {
		title: "Invoice approval notifications",
		description:
			"Email the current approver a link to the invoice. One notification per approval step; no repeated reminders.",
		enabled: "Send approval emails",
		recipients: "Notification recipients",
		recipientsHelp:
			"Only users added here receive notifications when their approval step becomes active. Provide a delivery address; their account email can also be used. Changes take effect after saving.",
		selectRecipient: "User to add",
		chooseRecipient: "Select a user",
		addRecipient: "Add recipient",
		removeRecipient: "Remove recipient",
		email: "Notification email",
		useAccountEmail: "Use account email",
		noRecipients: "No recipients added. Add a user to send them notifications.",
		invalidRecipients:
			"Provide a valid email address for each added recipient. If the user list has changed, reload settings.",
		days: "Sending days",
		weekdays: [
			"Monday",
			"Tuesday",
			"Wednesday",
			"Thursday",
			"Friday",
			"Saturday",
			"Sunday",
		],
		start: "Send from",
		end: "Send until",
		zone: "Riga time (Europe/Riga). Outside these hours, notifications wait in the queue.",
		privacy: "Emails omit amounts, suppliers and attachments.",
		admin: "Only an organization TGEM administrator can change these settings.",
		service:
			"The email service is not ready yet. Contact a system administrator.",
		save: "Save notifications",
		retryQueued: "Retry queued notifications",
		queued: "Queued notifications handed off for delivery.",
		queueFailed:
			"Some notifications are still waiting for delivery. Try again.",
		saving: "Saving…",
		saved: "Notification settings saved.",
		invalid: "Check sending days and times. The end must follow the start.",
		access: "You cannot change these settings.",
		conflict:
			"Another administrator changed these settings. Review the latest values and try again.",
		failed: "Could not save settings. Please try again.",
	};
}

export function TgemNotificationSettings({
	initial,
	language,
}: {
	initial: TgemNotificationSettingsData;
	language?: string | null;
}) {
	const copy = getCopy(language);
	const refresh = useRefreshSettings();
	const [settings, setSettings] = useState(initial.settings);
	const [base, setBase] = useState(initial.settings);
	const [recipients, setRecipients] = useState(initial.recipients);
	const [baseRecipients, setBaseRecipients] = useState(initial.recipients);
	const [selectedUserId, setSelectedUserId] = useState("");
	const availableRecipients = initial.availableRecipients.filter(
		(user) => !recipients.some((recipient) => recipient.userId === user.userId),
	);
	const [revision, setRevision] = useState(initial.revision);
	const [saving, setSaving] = useState(false);
	const [saved, setSaved] = useState(false);
	const [error, setError] = useState<string | null>(null);
	const dirty =
		JSON.stringify(settings) !== JSON.stringify(base) ||
		JSON.stringify(recipients) !== JSON.stringify(baseRecipients);

	return (
		<section
			aria-label={copy.title}
			className="mb-6 min-w-0 rounded-lg border p-4"
		>
			<h2 className="flex items-center gap-2 text-sm font-medium">
				<Bell className="h-4 w-4 shrink-0 text-tgem-primary" />
				{copy.title}
			</h2>
			<p className="mt-1 text-sm text-muted-foreground">{copy.description}</p>
			{!initial.canManage ? (
				<p className="mt-3 text-sm text-muted-foreground">{copy.admin}</p>
			) : null}
			{!initial.deliveryConfigured ? (
				<output className="mt-3 text-sm text-amber-700 dark:text-amber-400">
					{copy.service}
				</output>
			) : null}
			<form
				className="mt-4 min-w-0"
				onSubmit={async (event) => {
					event.preventDefault();
					if (!initial.canManage || saving || !dirty) return;
					const parsed = tgemNotificationSettingsSchema.safeParse(settings);
					if (!parsed.success) {
						setError(copy.invalid);
						return;
					}
					const parsedRecipients =
						tgemNotificationRecipientsSchema.safeParse(recipients);
					if (!parsedRecipients.success) {
						setError(copy.invalidRecipients);
						return;
					}
					setSaving(true);
					setSaved(false);
					setError(null);
					try {
						const result = await saveTgemNotificationSettings({
							expectedOrganizationId: initial.organizationId,
							settings: parsed.data,
							expectedRevision: revision,
							recipients: parsedRecipients.data,
						});
						if (!result.ok) {
							const message =
								result.error === "access_denied"
									? copy.access
									: result.error === "conflict"
										? copy.conflict
										: result.error === "invalid_recipient"
											? copy.invalidRecipients
											: copy.invalid;
							setError(message);
							toast.error(message);
							if (
								result.error === "conflict" ||
								result.error === "access_denied" ||
								result.error === "invalid_recipient"
							)
								refresh();
							return;
						}
						setSettings(result.settings);
						setBase(result.settings);
						setRevision(result.revision);
						const normalizedRecipients = recipients.map((recipient, index) => ({
							...recipient,
							...parsedRecipients.data[index],
						}));
						setRecipients(normalizedRecipients);
						setBaseRecipients(normalizedRecipients);
						setSaved(true);
						toast.success(copy.saved);
						if ("dispatch" in result && result.dispatch.failed)
							toast.error(copy.queueFailed);
						refresh();
					} catch {
						setError(copy.failed);
					} finally {
						setSaving(false);
					}
				}}
			>
				<fieldset
					disabled={!initial.canManage || saving}
					className="grid min-w-0 gap-4"
				>
					<label className="flex items-start gap-2 text-sm font-medium">
						<input
							type="checkbox"
							checked={settings.enabled}
							onChange={(event) => {
								setSettings({ ...settings, enabled: event.target.checked });
								setSaved(false);
							}}
							className="mt-0.5 shrink-0 accent-tgem-primary"
						/>
						{copy.enabled}
					</label>
					<fieldset className="min-w-0">
						<legend className="mb-2 text-sm font-medium">{copy.days}</legend>
						<div className="flex flex-wrap gap-x-4 gap-y-2">
							{copy.weekdays.map((name, index) => (
								<label key={name} className="flex items-center gap-2 text-sm">
									<input
										type="checkbox"
										checked={settings.weekdays.includes(index + 1)}
										onChange={(event) => {
											setSettings({
												...settings,
												weekdays: (event.target.checked
													? [...settings.weekdays, index + 1]
													: settings.weekdays.filter((day) => day !== index + 1)
												).sort((a, b) => a - b),
											});
											setSaved(false);
										}}
										className="shrink-0 accent-tgem-primary"
									/>
									{name}
								</label>
							))}
						</div>
					</fieldset>
					<div className="grid min-w-0 gap-3 sm:grid-cols-2">
						{(
							[
								["startTime", copy.start],
								["endTime", copy.end],
							] as const
						).map(([field, label]) => (
							<label key={field} className="grid min-w-0 gap-1 text-sm">
								{label}
								<input
									type="time"
									required
									value={settings[field]}
									onChange={(event) => {
										setSettings({ ...settings, [field]: event.target.value });
										setSaved(false);
									}}
									className="w-full min-w-0 rounded-md border bg-background px-3 py-2"
								/>
							</label>
						))}
					</div>
					<p className="text-xs text-muted-foreground">{copy.zone}</p>
					<p className="text-xs text-muted-foreground">{copy.privacy}</p>
					{initial.canManage ? (
						<fieldset className="min-w-0 border-t pt-4">
							<legend className="text-sm font-medium">{copy.recipients}</legend>
							<p className="mb-3 text-xs text-muted-foreground">
								{copy.recipientsHelp}
							</p>
							<div className="mb-4 flex min-w-0 flex-col gap-2 sm:flex-row sm:items-end">
								<label className="grid min-w-0 flex-1 gap-1 text-sm">
									{copy.selectRecipient}
									<select
										value={selectedUserId}
										onChange={(event) => setSelectedUserId(event.target.value)}
										className="w-full min-w-0 rounded-md border bg-background px-3 py-2"
										disabled={!availableRecipients.length}
									>
										<option value="">{copy.chooseRecipient}</option>
										{availableRecipients.map((user) => (
											<option key={user.userId} value={user.userId}>
												{user.name}
											</option>
										))}
									</select>
								</label>
								<button
									type="button"
									disabled={!selectedUserId}
									onClick={() => {
										const user = availableRecipients.find(
											(item) => item.userId === selectedUserId,
										);
										if (!user) return;
										setRecipients([...recipients, { ...user, enabled: true }]);
										setSelectedUserId("");
										setSaved(false);
									}}
									className="inline-flex max-w-full items-center justify-center gap-2 rounded-md border px-3 py-2 text-sm font-medium hover:bg-muted disabled:opacity-50"
								>
									<Plus className="h-4 w-4 shrink-0" />
									{copy.addRecipient}
								</button>
							</div>
							<div className="max-h-[32rem] min-w-0 space-y-3 overflow-y-auto">
								{recipients.map((recipient) => (
									<div
										key={recipient.userId}
										className="grid min-w-0 gap-3 rounded-md border p-3 sm:grid-cols-2"
									>
										<div className="flex min-w-0 items-start justify-between gap-2">
											<span className="min-w-0 break-words text-sm font-medium [overflow-wrap:anywhere]">
												{recipient.name}
											</span>
											<button
												type="button"
												aria-label={`${copy.removeRecipient}: ${recipient.name}`}
												onClick={() => {
													setRecipients(
														recipients.filter(
															(item) => item.userId !== recipient.userId,
														),
													);
													setSaved(false);
												}}
												className="shrink-0 rounded p-1 text-muted-foreground hover:bg-muted hover:text-destructive"
											>
												<X className="h-4 w-4" />
											</button>
										</div>
										<div className="min-w-0">
											<label className="grid min-w-0 gap-1 text-sm">
												{copy.email}
												<input
													type="email"
													autoComplete="off"
													required
													maxLength={320}
													aria-label={`${copy.email}: ${recipient.name}`}
													value={recipient.email}
													onChange={(event) => {
														setRecipients(
															recipients.map((item) =>
																item.userId === recipient.userId
																	? { ...item, email: event.target.value }
																	: item,
															),
														);
														setSaved(false);
													}}
													className="w-full min-w-0 rounded-md border bg-background px-3 py-2"
												/>
											</label>
											{recipient.email !== recipient.accountEmail ? (
												<button
													type="button"
													className="mt-1 max-w-full text-left text-xs text-tgem-primary underline underline-offset-2 disabled:opacity-50"
													onClick={() => {
														setRecipients(
															recipients.map((item) =>
																item.userId === recipient.userId
																	? { ...item, email: recipient.accountEmail }
																	: item,
															),
														);
														setSaved(false);
													}}
												>
													{copy.useAccountEmail}
												</button>
											) : null}
										</div>
									</div>
								))}
								{!recipients.length ? (
									<p className="text-sm text-muted-foreground">
										{copy.noRecipients}
									</p>
								) : null}
							</div>
						</fieldset>
					) : null}
					{initial.canManage ? (
						<button
							type="submit"
							disabled={saving || !dirty}
							className="inline-flex w-fit max-w-full items-center justify-center gap-2 rounded-md bg-tgem-primary px-4 py-2 text-sm font-semibold text-white hover:bg-tgem-primary-hover disabled:cursor-not-allowed disabled:opacity-50"
						>
							{saving ? (
								<Loader2 className="h-4 w-4 shrink-0 animate-spin" />
							) : null}
							{saving ? copy.saving : copy.save}
						</button>
					) : null}
					{initial.canManage && base.enabled ? (
						<button
							type="button"
							disabled={saving || dirty}
							onClick={async () => {
								setSaving(true);
								setError(null);
								try {
									const result = await retryTgemApprovalNotifications(
										initial.organizationId,
									);
									if (!result.ok) {
										setError(copy.access);
										return;
									}
									if (result.failed) {
										setError(copy.queueFailed);
										toast.error(copy.queueFailed);
									} else toast.success(copy.queued);
								} catch {
									setError(copy.failed);
								} finally {
									setSaving(false);
								}
							}}
							className="w-fit max-w-full rounded-md border px-3 py-2 text-left text-sm font-medium hover:bg-muted disabled:opacity-50"
						>
							{copy.retryQueued}
						</button>
					) : null}
				</fieldset>
				{error ? (
					<p role="alert" className="mt-3 text-sm text-destructive">
						{error}
					</p>
				) : null}
				{saved ? (
					<output className="mt-3 flex items-center gap-1.5 text-sm text-green-700 dark:text-green-400">
						<Check className="h-4 w-4" />
						{copy.saved}
					</output>
				) : null}
			</form>
		</section>
	);
}
