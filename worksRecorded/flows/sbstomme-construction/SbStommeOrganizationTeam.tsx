"use client";

import {
	AlertTriangle,
	ArrowDown,
	ArrowUp,
	ArrowUpDown,
	Bell,
	Ellipsis,
	ExternalLink,
	FolderKey,
	Pencil,
	Plus,
	Search,
	Send,
	Trash2,
} from "lucide-react";
import Link from "next/link";
import {
	cloneElement,
	type ReactElement,
	useEffect,
	useId,
	useMemo,
	useState,
} from "react";
import { toast } from "sonner";
import { useRefreshSettings } from "@/components/settings/SettingsRefreshContext";
import { Button } from "@/components/ui/button";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "@/components/ui/dialog";
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuSeparator,
	DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { getPhoneDigits } from "@/lib/utils/phone/international-phone";
import {
	getSbTeamProjects,
	runSbTeamAction,
	saveSbTeamContact,
	saveSbTeamReminder,
} from "@/server/actions/settings-actions";
import {
	contactSchema,
	isManager,
	managerRoles,
	phoneClash,
	reminderSchema,
	roles,
	type TeamAccount,
	type TeamRole,
	type TeamRow,
	type TeamWorker,
	teamPhone,
	teamRows,
	validTeamPhone,
	workerRoles,
} from "./organization-team";
import { workerLanguageLabels } from "./whatsapp-language";

type Props = {
	users: TeamAccount[];
	workers: TeamWorker[];
	userId: string;
	language?: string | null;
	hideReminders?: boolean;
};
type Panel =
	| { type: "add" }
	| {
			type: "edit" | "reminders" | "projects" | "send" | "remove";
			row: TeamRow;
	  };
type Column =
	| "name"
	| "role"
	| "phone"
	| "email"
	| "language"
	| "reminders"
	| "status";
type Group = "all" | "user" | "worker";
type Translate = (lv: string, en: string) => string;
const selectClass =
	"h-9 w-full rounded-md border border-input bg-background px-3 text-sm shadow-xs focus-visible:outline-ring disabled:opacity-60";
function roleLabels(t: Translate) {
	return {
		unassigned: t("Loma nav norādīta", "Role not set"),
		"site manager": t("Objekta vadītājs", "Site manager"),
		"project manager": t("Projekta vadītājs", "Project manager"),
		worker: t("Darbinieks", "Worker"),
		quality_control: t("Kvalitātes kontrole", "Quality control"),
	};
}
function fullName(row: TeamRow) {
	return (
		[row.firstName, row.lastName].filter(Boolean).join(" ") || row.email || "—"
	);
}
function issue(row: TeamRow, t: Translate) {
	if (row.duplicate) return t("Dublēts numurs", "Duplicate number");
	if (!row.phone) return t("Nav numura", "Missing phone");
	if (!validTeamPhone(`+${row.phone}`))
		return t("Nederīgs numurs", "Invalid number");
	return "";
}
function statusLabel(row: TeamRow, t: Translate) {
	if (row.status === "pending") return t("Uzaicināts", "Invited");
	if (row.status === "active") return t("Aktīvs", "Active");
	return row.status || "—";
}
function rowText(row: TeamRow, column: Column, t: Translate) {
	switch (column) {
		case "name":
			return fullName(row);
		case "role":
			return roleLabels(t)[row.role];
		case "phone":
			return row.phone ? `+${row.phone}` : "";
		case "email":
			return row.email;
		case "language":
			return row.whatsappLanguage?.toUpperCase() ?? "LV";
		case "reminders":
			return row.remindersEnabled
				? row.reminderTime || t("Ieslēgti", "On")
				: t("Izslēgti", "Off");
		case "status":
			return statusLabel(row, t);
	}
}
function searchable(text: string) {
	return text.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "").trim();
}

export function SbStommeOrganizationTeam({
	users,
	workers,
	userId,
	language,
	hideReminders = false,
}: Props) {
	const t: Translate = (lv, en) => (language === "en" ? en : lv);
	const [panel, setPanel] = useState<Panel | null>(null);
	const [group, setGroup] = useState<Group>("all");
	const [role, setRole] = useState<TeamRole | "">("");
	const [query, setQuery] = useState("");
	const [sort, setSort] = useState<{ column: Column; asc: boolean }>({
		column: "name",
		asc: true,
	});
	const rows = useMemo(() => teamRows(users, workers), [users, workers]);
	const groups: [Group, string, number][] = [
		["all", t("Visi", "All"), rows.length],
		["user", t("Vadītāji", "Managers"), users.length],
		["worker", t("Darbinieki", "Workers"), workers.length],
	];
	const columns: [Column, string][] = [
		["name", t("Vārds, uzvārds", "Name")],
		["role", t("Loma", "Role")],
		["phone", t("Tālrunis", "Phone")],
		["email", t("E-pasts", "Email")],
		["language", t("WhatsApp valoda", "WhatsApp language")],
		["reminders", t("Atgādinājumi", "Reminders")],
		["status", t("Statuss", "Status")],
	];
	const visibleColumns = columns.filter(
		([id]) => !hideReminders || id !== "reminders",
	);
	const filter = searchable(query);
	const digits = /^[+\d ().-]+$/.test(query)
		? getPhoneDigits(query).replace(/^00/, "")
		: "";
	const collator = new Intl.Collator(language === "en" ? "en" : "lv", {
		sensitivity: "base",
		numeric: true,
	});
	const visible = rows
		.filter(
			(row) =>
				(group === "all" || row.kind === group) &&
				(!role || row.role === role) &&
				(searchable(`${fullName(row)} ${row.email}`).includes(filter) ||
					(digits && row.phone.includes(digits))),
		)
		.sort(
			(a, b) =>
				(sort.asc ? 1 : -1) *
					collator.compare(
						rowText(a, sort.column, t),
						rowText(b, sort.column, t),
					) || collator.compare(fullName(a), fullName(b)),
		);
	const roleOptions = roles.filter((value) => {
		if (value === "unassigned" && !rows.some((row) => row.role === value))
			return false;
		return group === "all" || (group === "user") === isManager(value);
	});
	const labels = roleLabels(t);
	const titleId = useId();
	return (
		<section
			aria-labelledby={titleId}
			className="min-w-0 space-y-4 rounded-lg border bg-card p-4 text-card-foreground sm:p-5"
		>
			<header className="flex flex-wrap items-center justify-between gap-3 border-b pb-4">
				<h2 id={titleId} className="text-xl font-semibold tracking-tight">
					{t("Organizācijas komanda", "Organization team")}
				</h2>
				<Button type="button" onClick={() => setPanel({ type: "add" })}>
					<Plus className="size-4" />
					{t("Pievienot", "Add")}
				</Button>
			</header>
			<div className="flex flex-wrap gap-2">
				{groups.map(([id, label, count]) => (
					<Button
						type="button"
						key={id}
						size="sm"
						variant={group === id ? "default" : "outline"}
						aria-pressed={group === id}
						onClick={() => {
							setGroup(id);
							setRole("");
						}}
					>
						{label} ({count})
					</Button>
				))}
			</div>
			<div className="flex flex-wrap gap-3">
				<div className="relative min-w-48 flex-1">
					<Search
						className="absolute left-3 top-2.5 size-4 text-muted-foreground"
						aria-hidden
					/>
					<Input
						type="search"
						className="h-9 pl-9 placeholder:text-gray-400"
						value={query}
						onChange={(e) => setQuery(e.currentTarget.value)}
						aria-label={t("Meklēt komandā", "Search team")}
						placeholder={t(
							"Meklēt pēc vārda, tālruņa vai e-pasta",
							"Search name, phone or email",
						)}
					/>
				</div>
				<select
					aria-label={t("Filtrēt pēc lomas", "Filter by role")}
					className={`${selectClass} sm:w-56 ${!role ? "text-muted-foreground" : ""}`}
					value={role}
					onChange={(e) => setRole(e.currentTarget.value as TeamRole | "")}
				>
					<option value="">{t("Visas lomas", "All roles")}</option>
					{roleOptions.map((id) => (
						<option key={id} value={id}>
							{labels[id]}
						</option>
					))}
				</select>
				{(query || role) && (
					<Button
						variant="ghost"
						type="button"
						onClick={() => {
							setQuery("");
							setRole("");
						}}
					>
						{t("Notīrīt filtrus", "Clear filters")}
					</Button>
				)}
			</div>
			<div className="overflow-x-auto rounded-lg border">
				<table className="w-full whitespace-nowrap text-left text-sm">
					<thead className="bg-muted/50">
						<tr>
							{visibleColumns.map(([column, label]) => {
								const active = column === sort.column;
								const Icon = !active
									? ArrowUpDown
									: sort.asc
										? ArrowUp
										: ArrowDown;
								return (
									<th
										key={column}
										scope="col"
										aria-sort={
											active ? (sort.asc ? "ascending" : "descending") : "none"
										}
										className="px-3 py-3 text-xs font-medium"
									>
										<button
											type="button"
											className="flex items-center gap-1 hover:underline"
											onClick={() =>
												setSort({ column, asc: !active || !sort.asc })
											}
										>
											{label}
											<Icon aria-hidden className="size-3" />
										</button>
									</th>
								);
							})}
							<th scope="col" className="sticky right-0 bg-muted px-2">
								<span className="sr-only">{t("Darbības", "Actions")}</span>
							</th>
						</tr>
					</thead>
					<tbody className="divide-y">
						{visible.map((row) => {
							const warning = issue(row, t);
							return (
								<tr
									key={row.key}
									className={
										warning
											? "bg-amber-50/60 dark:bg-amber-950/20"
											: "hover:bg-muted/30"
									}
								>
									{visibleColumns.map(([column]) => {
										const value = rowText(row, column, t);
										return (
											<td key={column} className="px-3 py-2.5">
												{column === "status" ? (
													<span className="inline-flex items-center gap-1.5 text-xs">
														<span
															aria-hidden
															className={
																"size-1.5 rounded-full " +
																(row.status === "active"
																	? "bg-emerald-500"
																	: row.status === "pending"
																		? "bg-amber-500"
																		: "bg-muted-foreground")
															}
														/>
														{value}
													</span>
												) : column === "name" ? (
													<button
														type="button"
														className="text-left font-medium hover:underline"
														onClick={() => setPanel({ type: "edit", row })}
													>
														{value}
													</button>
												) : column === "phone" && warning ? (
													<div className="space-y-0.5">
														{value}
														<span className="flex items-center gap-1 text-xs font-medium text-amber-800 dark:text-amber-300">
															<AlertTriangle aria-hidden className="size-3.5" />
															{warning}
														</span>
													</div>
												) : column === "reminders" ? (
													<button
														type="button"
														className={
															row.remindersEnabled
																? "font-medium tabular-nums hover:underline"
																: "text-muted-foreground hover:underline"
														}
														onClick={() => setPanel({ type: "reminders", row })}
													>
														{value}
													</button>
												) : (
													<span
														className={!value ? "text-muted-foreground" : ""}
													>
														{value || "—"}
													</span>
												)}
											</td>
										);
									})}
									<td className="sticky right-0 w-12 bg-card px-2 text-right">
										<DropdownMenu>
											<DropdownMenuTrigger asChild>
												<Button
													type="button"
													size="icon"
													variant="ghost"
													className="size-8"
													aria-label={`${t("Darbības", "Actions")} · ${fullName(row)}`}
												>
													<Ellipsis className="size-4" />
												</Button>
											</DropdownMenuTrigger>
											<DropdownMenuContent align="end">
												<DropdownMenuItem
													onSelect={() => setPanel({ type: "edit", row })}
												>
													<Pencil />
													{t("Rediģēt", "Edit")}
												</DropdownMenuItem>
												{!hideReminders && (
													<>
														<DropdownMenuItem
															onSelect={() =>
																setPanel({ type: "reminders", row })
															}
														>
															<Bell />
															{t(
																"Atgādinājumu iestatījumi",
																"Reminder settings",
															)}
														</DropdownMenuItem>
														<DropdownMenuItem
															disabled={!!warning || row.status !== "active"}
															onSelect={() => setPanel({ type: "send", row })}
														>
															<Send />
															{t("Nosūtīt atgādinājumu", "Send reminder")}
														</DropdownMenuItem>
													</>
												)}
												{row.kind === "user" && (
													<DropdownMenuItem
														onSelect={() => setPanel({ type: "projects", row })}
													>
														<FolderKey />
														{t("Projektu piekļuve", "Project access")}
													</DropdownMenuItem>
												)}
												{!(row.kind === "user" && row.id === userId) && (
													<>
														<DropdownMenuSeparator />
														<DropdownMenuItem
															className="text-destructive"
															onSelect={() => setPanel({ type: "remove", row })}
														>
															<Trash2 />
															{t("Dzēst", "Delete")}
														</DropdownMenuItem>
													</>
												)}
											</DropdownMenuContent>
										</DropdownMenu>
									</td>
								</tr>
							);
						})}
						{!visible.length && (
							<tr>
								<td
									className="p-8 text-center text-muted-foreground"
									colSpan={visibleColumns.length + 1}
								>
									{t(
										"Nav atrasts neviens komandas dalībnieks.",
										"No team members found.",
									)}
								</td>
							</tr>
						)}
					</tbody>
				</table>
			</div>
			{panel && (
				<TeamDialog
					panel={panel}
					t={t}
					rows={rows}
					userId={userId}
					close={() => setPanel(null)}
				/>
			)}
		</section>
	);
}

function Field({
	label,
	children,
}: {
	label: string;
	children: ReactElement<{ id?: string }>;
}) {
	const id = useId();
	return (
		<div className="grid min-w-0 gap-1.5 text-sm font-medium">
			<label htmlFor={id}>{label}</label>
			{cloneElement(children, { id })}
		</div>
	);
}

function ProjectLinks({ id, t }: { id: string; t: Translate }) {
	const [projects, setProjects] = useState<Awaited<
		ReturnType<typeof getSbTeamProjects>
	> | null>();
	useEffect(() => {
		let stale = false;
		getSbTeamProjects(id).then(
			(list) => {
				if (!stale) setProjects(list);
			},
			() => {
				if (!stale) setProjects(null);
			},
		);
		return () => {
			stale = true;
		};
	}, [id]);
	if (projects === undefined)
		return <output>{t("Ielādē projektus…", "Loading projects…")}</output>;
	if (!projects)
		return (
			<p role="alert">
				{t("Neizdevās ielādēt projektus.", "Could not load projects.")}
			</p>
		);
	return (
		<div className="space-y-3 text-sm">
			<p className="text-muted-foreground">
				{t(
					"Lomas pārvalda katra projekta iestatījumos. Sarakstā ir jums pieejamie projekti.",
					"Manage roles in each project's settings. Only projects you can access are listed.",
				)}
			</p>
			{!projects.length && (
				<p>{t("Nav pieejamu projektu.", "No available projects.")}</p>
			)}
			<ul className="divide-y">
				{projects.map((project) => (
					<li key={project.id}>
						<Link
							href={
								"/dashboard/sites/" +
								encodeURIComponent(project.id) +
								"/settings?section=team"
							}
							className="flex items-center justify-between gap-2 py-3 hover:underline"
						>
							<span className="min-w-0 break-words font-medium">
								{project.name}
							</span>
							<span className="ml-auto whitespace-nowrap text-xs text-muted-foreground">
								{project.assigned
									? t("Ir piekļuve", "Has access")
									: t("Bez piekļuves", "No access")}
							</span>
							<ExternalLink className="size-4 shrink-0" aria-hidden />
						</Link>
					</li>
				))}
			</ul>
		</div>
	);
}

function TeamDialog({
	panel,
	rows,
	t,
	close,
	userId,
}: {
	panel: Panel;
	rows: TeamRow[];
	t: Translate;
	close: () => void;
	userId: string;
}) {
	const refresh = useRefreshSettings();
	const row = panel.type === "add" ? undefined : panel.row;
	const [role, setRole] = useState<TeamRole>(row?.role ?? "worker");
	const [firstName, setFirstName] = useState(row?.firstName ?? "");
	const [lastName, setLastName] = useState(row?.lastName ?? "");
	const [phone, setPhone] = useState(row?.phone ? `+${row.phone}` : "");
	const [email, setEmail] = useState(row?.email ?? "");
	const [language, setLanguage] = useState(row?.whatsappLanguage ?? "lv");
	const [enabled, setEnabled] = useState(row?.remindersEnabled ?? false);
	const [time, setTime] = useState(row?.reminderTime ?? "");
	const [message, setMessage] = useState(row?.reminderText ?? "");
	const [saving, setSaving] = useState(false);
	const [error, setError] = useState("");
	const manager = isManager(role);
	const contact = panel.type === "edit" || panel.type === "add";
	const conflict = contact ? phoneClash(rows, phone, row) : undefined;
	const labels = roleLabels(t);
	const target = row ? { id: row.id, kind: row.kind } : undefined;
	const choices = row
		? manager
			? managerRoles
			: workerRoles
		: [...workerRoles, ...managerRoles];
	const titles = {
		add: t("Pievienot komandas dalībnieku", "Add team member"),
		edit: t("Rediģēt dalībnieku", "Edit team member"),
		reminders: t("Atgādinājumu iestatījumi", "Reminder settings"),
		projects: t("Projektu piekļuve", "Project access"),
		remove: t("Dzēst dalībnieku?", "Delete team member?"),
		send: t("Nosūtīt atgādinājumu?", "Send reminder?"),
	};
	const submitText =
		panel.type === "add"
			? manager
				? t("Nosūtīt uzaicinājumu", "Send invitation")
				: t("Pievienot", "Add")
			: panel.type === "remove"
				? t("Dzēst", "Delete")
				: panel.type === "send"
					? t("Nosūtīt", "Send")
					: t("Saglabāt", "Save");
	const reminderIssue =
		panel.type === "reminders" && row && enabled
			? row.status !== "active"
				? t(
						"Atgādinājumus var ieslēgt pēc konta aktivizēšanas.",
						"Enable reminders after the account is activated.",
					)
				: issue(row, t)
					? t(
							"Vispirms pārbaudiet tālruņa numuru.",
							"Check the phone number first.",
						)
					: ""
			: "";
	const invalidPhone = t(
		"Ievadiet derīgu tālruņa numuru ar valsts kodu.",
		"Enter a valid phone number with country code.",
	);
	const failed = t(
		"Darbība neizdevās. Lūdzu, mēģiniet vēlreiz.",
		"Could not complete the action. Please try again.",
	);
	const duplicate = t(
		"Šis numurs jau tiek izmantots komandā.",
		"This number is already in use on the team.",
	);
	async function submit() {
		if (saving || conflict || reminderIssue) return;
		setSaving(true);
		setError("");
		try {
			if (contact) {
				if (!validTeamPhone(phone)) return setError(invalidPhone);
				const parsed = contactSchema.safeParse({
					firstName,
					lastName,
					phone,
					role,
					whatsappLanguage: manager ? undefined : language,
				});
				if (!parsed.success)
					return setError(
						t(
							"Pārbaudiet vārdu un uzvārdu.",
							"Check the first and last names.",
						),
					);
				const result = await saveSbTeamContact(
					parsed.data,
					target,
					manager && !row ? email.trim() : undefined,
				);
				if (!result.ok) {
					const errors = {
						duplicate,
						email: t(
							"Šis e-pasts jau ir reģistrēts.",
							"This email is already registered.",
						),
						invalid: t(
							"Pārbaudiet ievadītos datus.",
							"Check the contact details.",
						),
						delivery: t(
							"Neizdevās nosūtīt uzaicinājumu.",
							"Could not send invitation.",
						),
						missing: t(
							"Dalībnieks vairs nav komandā.",
							"This person is no longer on the team.",
						),
					};
					return setError(errors[result.error]);
				}
			} else if (panel.type === "reminders" && target) {
				const data = reminderSchema.safeParse({
					remindersEnabled: enabled,
					reminderTime: time,
					reminderText: message,
				});
				if (!data.success)
					return setError(
						t(
							"Pārbaudiet atgādinājuma laiku un tekstu.",
							"Check the reminder time and text.",
						),
					);
				if (!(await saveSbTeamReminder(target, data.data)).ok)
					return setError(failed);
			} else if ((panel.type === "send" || panel.type === "remove") && target) {
				if (!(await runSbTeamAction(target, panel.type)).ok)
					return setError(failed);
			} else return;
			toast.success(
				panel.type === "send"
					? t("Atgādinājums nosūtīts.", "Reminder sent.")
					: panel.type === "remove"
						? t("Dalībnieks dzēsts.", "Member deleted.")
						: panel.type === "add" && manager
							? t("Uzaicinājums nosūtīts.", "Invitation sent.")
							: t("Izmaiņas saglabātas.", "Changes saved."),
			);
			refresh(row?.kind === "user" && row.id === userId && row.role !== role);
			close();
		} catch {
			setError(failed);
		} finally {
			setSaving(false);
		}
	}
	return (
		<Dialog
			open
			onOpenChange={(open) => {
				if (!open && !saving) close();
			}}
		>
			<DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-lg">
				<DialogHeader>
					<DialogTitle>{titles[panel.type]}</DialogTitle>
					<DialogDescription>
						{row
							? fullName(row)
							: t(
									"Izvēlieties lomu un norādiet kontaktinformāciju.",
									"Select a role and enter the contact details.",
								)}
					</DialogDescription>
				</DialogHeader>
				<form
					className="space-y-4"
					onSubmit={(e) => {
						e.preventDefault();
						void submit();
					}}
					onChange={() => setError("")}
				>
					<fieldset className="min-w-0 space-y-4" disabled={saving}>
						{contact && (
							<>
								<Field label={t("Loma", "Role")}>
									<select
										className={selectClass}
										value={role}
										onChange={(e) => setRole(e.target.value as TeamRole)}
									>
										{row?.role === "unassigned" && (
											<option value="unassigned">{labels.unassigned}</option>
										)}
										{choices.map((value) => (
											<option key={value} value={value}>
												{labels[value]}
											</option>
										))}
									</select>
								</Field>
								{manager && (
									<Field label={t("E-pasts", "Email")}>
										<Input
											type="email"
											autoComplete="email"
											value={email}
											onChange={(e) => setEmail(e.target.value)}
											required
											disabled={!!row}
										/>
									</Field>
								)}
								<div className="grid gap-3 sm:grid-cols-2">
									<Field label={t("Vārds", "First name")}>
										<Input
											value={firstName}
											required={!manager}
											maxLength={50}
											autoComplete="given-name"
											onChange={(e) => setFirstName(e.target.value)}
										/>
									</Field>
									<Field label={t("Uzvārds", "Last name")}>
										<Input
											value={lastName}
											required={!manager}
											maxLength={50}
											autoComplete="family-name"
											onChange={(e) => setLastName(e.target.value)}
										/>
									</Field>
								</div>
								<Field label={t("Tālrunis", "Phone")}>
									<Input
										type="tel"
										autoComplete="tel"
										placeholder="+371 2000 0000"
										maxLength={40}
										value={phone}
										aria-invalid={!!conflict}
										onChange={(e) => setPhone(e.target.value)}
									/>
								</Field>
								{conflict ? (
									<p role="alert" className="text-sm text-destructive">
										{duplicate} {fullName(conflict)} · {labels[conflict.role]}
									</p>
								) : row?.duplicate && row.phone === teamPhone(phone) ? (
									<p className="text-sm text-amber-700">
										{t(
											"Šo numuru izmanto arī cits dalībnieks. Pārbaudiet kontaktinformāciju.",
											"Another member uses this number. Check the contact details.",
										)}
									</p>
								) : null}
								{manager ? (
									<p className="text-sm text-muted-foreground">
										{t(
											"Projektu piekļuvi un lomas pārvalda atsevišķi projektu iestatījumos.",
											"Project access and roles are managed separately in project settings.",
										)}
									</p>
								) : (
									<Field label={t("WhatsApp valoda", "WhatsApp language")}>
										<select
											className={selectClass}
											value={language}
											onChange={(e) =>
												setLanguage(e.currentTarget.value as typeof language)
											}
										>
											{Object.entries(workerLanguageLabels).map(
												([code, label]) => (
													<option key={code} value={code}>
														{label}
													</option>
												),
											)}
										</select>
									</Field>
								)}
							</>
						)}
						{panel.type === "reminders" && row && (
							<>
								<label className="flex items-center gap-2 text-sm">
									<input
										type="checkbox"
										checked={enabled}
										onChange={(e) => setEnabled(e.target.checked)}
									/>
									{t("Ieslēgt atgādinājumus", "Enable reminders")}
								</label>
								{reminderIssue && (
									<p role="alert" className="text-sm text-destructive">
										{reminderIssue}
									</p>
								)}
								<Field label={t("Atgādinājuma laiks", "Reminder time")}>
									<Input
										type="time"
										value={time}
										required={enabled}
										onChange={(e) => setTime(e.target.value)}
									/>
								</Field>
								<Field label={t("Atgādinājuma teksts", "Reminder message")}>
									<textarea
										rows={3}
										className="rounded-md border bg-background p-3 text-sm"
										maxLength={300}
										value={message}
										onChange={(e) => setMessage(e.target.value)}
									/>
								</Field>
							</>
						)}
						{panel.type === "projects" && (
							<ProjectLinks id={panel.row.id} t={t} />
						)}
						{panel.type === "send" && (
							<div className="space-y-2 text-sm">
								<p>WhatsApp · +{panel.row.phone}</p>
								<p className="whitespace-pre-wrap">
									{panel.row.reminderText ||
										t("Noklusējuma atgādinājums", "Default reminder")}
								</p>
							</div>
						)}
						{panel.type === "remove" && (
							<p className="text-sm">
								{t(
									"Dalībnieks tiks izņemts no organizācijas. Šo darbību nevar atsaukt.",
									"This person will be removed from the organization. This cannot be undone.",
								)}
							</p>
						)}
					</fieldset>
					{error && (
						<p role="alert" className="text-sm text-destructive">
							{error}
						</p>
					)}
					<DialogFooter>
						<Button
							type="button"
							variant="outline"
							disabled={saving}
							onClick={close}
						>
							{panel.type === "projects"
								? t("Aizvērt", "Close")
								: t("Atcelt", "Cancel")}
						</Button>
						{panel.type !== "projects" && (
							<Button
								type="submit"
								variant={panel.type === "remove" ? "destructive" : "default"}
								disabled={saving || !!conflict || !!reminderIssue}
							>
								{saving ? t("Lūdzu, uzgaidiet…", "Please wait…") : submitText}
							</Button>
						)}
					</DialogFooter>
				</form>
			</DialogContent>
		</Dialog>
	);
}
