import { ArrowRight, Pencil, UserPlus, Users, X } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { navigate } from "./navigation";
import {
	directory,
	type Member,
	projectManager,
	removeMember,
	saveMember,
	useProjectDetails,
} from "./project";

const roles = [
	...new Set([
		...directory.map((person) => person.role),
		"Projekta vadītājs",
		"Būvdarbu vadītājs",
		"Būvuzraugs",
		"Projekta koordinators",
		"Tāmētājs",
		"Pārdošanas vadītājs",
		"Inženieris",
		"Sagādnieks",
		"Grāmatvedis",
		"Apakšuzņēmējs",
		"Pasūtītāja pārstāvis",
	]),
].sort((a, b) => a.localeCompare(b, "lv"));
const blank: Member = { id: "", name: "", email: "", role: "" };
export function OzoluTeam({ active }: { active: boolean }) {
	const project = useProjectDetails();
	const manager = projectManager(project);
	const [edit, setEdit] = useState<Member | null>(null);
	const [pending, setPending] = useState<Member | null>(null);
	const [error, setError] = useState("");
	const available = directory.filter(
		(person) => !project.team.some((member) => member.id === person.id),
	);
	const editing = edit && project.team.some((p) => p.id === edit.id);
	function open(person: Member) {
		setError("");
		setEdit(person);
	}
	function change(fn: () => void) {
		try {
			fn();
			setPending(null);
			setEdit(null);
		} catch (err) {
			setError(
				err instanceof Error && !(err instanceof DOMException)
					? err.message
					: "Izmaiņas nevar saglabāt šajā pārlūkā.",
			);
		}
	}
	return (
		<div className="mx-auto max-w-5xl space-y-5">
			<div className="flex flex-wrap items-center justify-between gap-3">
				<div>
					<h1 className="text-2xl font-semibold tracking-tight">Komanda</h1>
					<p className="mt-1 text-sm text-muted-foreground">
						Projekta dalībnieki un viņu pienākumi
					</p>
				</div>
				<Button onClick={() => open(available[0] ?? blank)}>
					<UserPlus />
					Pievienot dalībnieku
				</Button>
			</div>
			<Card className="flex-row flex-wrap items-center justify-between gap-3 p-5 shadow-none">
				<div>
					<p className="text-xs text-muted-foreground">Projekta vadītājs</p>
					<p className="mt-1 font-semibold">
						{manager?.name ?? "Nav piešķirts"}
					</p>
				</div>
				<Button
					variant="outline"
					size="sm"
					onClick={() => navigate("estimate")}
				>
					{manager ? "Mainīt vadītāju" : "Nodot projektu"} <ArrowRight />
				</Button>
			</Card>
			<Card className="gap-0 overflow-hidden py-0 shadow-none">
				<h2 className="flex items-center gap-2 border-b bg-muted/30 px-5 py-4 font-semibold">
					<Users className="size-4 text-emerald-700" />
					Dalībnieki ({project.team.length})
				</h2>
				<ul className="divide-y">
					{project.team.map((person) => (
						<li
							key={person.id}
							className="flex flex-wrap items-center gap-3 px-4 py-4 sm:px-5"
						>
							<span
								aria-hidden="true"
								className="flex size-10 shrink-0 items-center justify-center rounded-full bg-emerald-50 text-sm font-medium text-emerald-800"
							>
								{person.name
									.split(" ")
									.slice(0, 2)
									.map((s) => s[0])
									.join("")}
							</span>
							<div className="min-w-0 flex-1 basis-40">
								<div className="break-words font-medium">{person.name}</div>
								{person.email && (
									<a
										href={`mailto:${person.email}`}
										className="break-all text-xs text-muted-foreground hover:underline"
									>
										{person.email}
									</a>
								)}
								<div className="mt-1 text-sm text-muted-foreground sm:hidden">
									{person.role}
								</div>
							</div>
							<span className="hidden min-w-0 flex-1 break-words text-sm text-muted-foreground sm:block">
								{person.role}
							</span>
							{person.id === manager?.id && (
								<span className="rounded-full bg-emerald-50 px-2.5 py-1 text-xs text-emerald-800">
									Projekta vadītājs
								</span>
							)}
							<div className="ml-auto flex gap-1">
								<Button
									size="icon"
									variant="ghost"
									title="Labot"
									aria-label={`Labot · ${person.name}`}
									onClick={() => open(person)}
								>
									<Pencil />
								</Button>
								<Button
									size="icon"
									variant="ghost"
									disabled={manager?.id === person.id}
									title={
										manager?.id === person.id
											? "Vispirms mainiet projekta vadītāju"
											: "Noņemt no projekta"
									}
									aria-label={`Noņemt · ${person.name}`}
									onClick={() => {
										setError("");
										setPending(person);
									}}
								>
									<X />
								</Button>
							</div>
						</li>
					))}
				</ul>
				{!project.team.length && (
					<p className="p-6 text-sm text-muted-foreground">
						Pievienojiet pirmo komandas dalībnieku.
					</p>
				)}
				<p className="border-t bg-muted/30 px-5 py-3 text-xs text-muted-foreground">
					Izmaiņas saglabājas šajā pārlūkā. Dalībnieki nesaņem uzaicinājumus vai
					piekļuvi sistēmai.
				</p>
			</Card>
			{active && edit && (
				<Dialog
					open
					onOpenChange={(v) => {
						if (!v) setEdit(null);
					}}
				>
					<DialogContent>
						<DialogTitle>
							{editing ? "Labot dalībnieku" : "Pievienot dalībnieku"}
						</DialogTitle>
						<DialogDescription>
							Norādiet dalībnieka lomu šajā projektā. Projekta vadītāju piešķir,
							nododot projektu sadaļā Pārdošana.
						</DialogDescription>
						<form
							className="grid gap-4 text-sm"
							onSubmit={(e) => {
								e.preventDefault();
								change(() =>
									saveMember({ ...edit, id: edit.id || crypto.randomUUID() }),
								);
							}}
						>
							{!editing && (
								<label className="grid gap-1">
									Dalībnieks
									<select
										className="h-9 w-full rounded-md border bg-background px-2"
										value={edit.id}
										onChange={(event) =>
											open(
												available.find((p) => p.id === event.target.value) ??
													blank,
											)
										}
									>
										{available.map((person) => (
											<option key={person.id} value={person.id}>
												{person.name}
											</option>
										))}
										<option value="">Jauna persona</option>
									</select>
								</label>
							)}
							{(!edit.id || !directory.some((p) => p.id === edit.id)) && (
								<label htmlFor="oz-member-name" className="grid gap-1">
									Vārds un uzvārds
									<Input
										id="oz-member-name"
										required
										maxLength={100}
										value={edit.name}
										onChange={(e) => setEdit({ ...edit, name: e.target.value })}
									/>
								</label>
							)}
							<label htmlFor="oz-member-role" className="grid gap-1">
								Loma projektā
								<select
									id="oz-member-role"
									className="h-9 w-full rounded-md border bg-background px-2"
									required
									value={edit.role}
									onChange={(e) => setEdit({ ...edit, role: e.target.value })}
								>
									<option value="" disabled>
										Izvēlieties lomu
									</option>
									{edit.role && !roles.includes(edit.role) && (
										<option value={edit.role}>{edit.role}</option>
									)}
									{roles.map((role) => (
										<option key={role} value={role}>
											{role}
										</option>
									))}
								</select>
							</label>
							<label htmlFor="oz-member-email" className="grid gap-1">
								E-pasts
								<Input
									id="oz-member-email"
									type="email"
									maxLength={180}
									value={edit.email}
									onChange={(e) => setEdit({ ...edit, email: e.target.value })}
								/>
							</label>
							{error && (
								<p role="alert" className="text-destructive">
									{error}
								</p>
							)}
							<DialogFooter>
								<Button
									type="button"
									variant="outline"
									onClick={() => setEdit(null)}
								>
									Atcelt
								</Button>
								<Button type="submit">
									{editing ? "Saglabāt" : "Pievienot"}
								</Button>
							</DialogFooter>
						</form>
					</DialogContent>
				</Dialog>
			)}
			{active && pending && (
				<Dialog
					open
					onOpenChange={(v) => {
						if (!v) setPending(null);
					}}
				>
					<DialogContent>
						<DialogTitle>Noņemt no projekta?</DialogTitle>
						<DialogDescription>
							{pending.name} vairs nebūs komandas sarakstā. Līdzšinējie darba
							ieraksti saglabāsies.
						</DialogDescription>
						{error && (
							<p role="alert" className="text-destructive">
								{error}
							</p>
						)}
						<DialogFooter>
							<Button variant="outline" onClick={() => setPending(null)}>
								Atcelt
							</Button>
							<Button
								variant="destructive"
								onClick={() => change(() => removeMember(pending.id))}
							>
								Noņemt
							</Button>
						</DialogFooter>
					</DialogContent>
				</Dialog>
			)}
		</div>
	);
}
