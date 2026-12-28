import { ArrowRight, ClipboardCheck } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogTitle,
} from "@/components/ui/dialog";
import { windowTotal } from "../windows";
import { navigate } from "./navigation";
import { money } from "./offer";
import {
	assignManager,
	dateLabel,
	handoverChecks,
	projectManager,
	useProjectDetails,
	warrantyEnd,
} from "./project";

export function SalesHandover({ onClose }: { onClose: () => void }) {
	const project = useProjectDetails();
	const [reviewed] = useState(project.sales);
	const [selected, setSelected] = useState(projectManager(project)?.id ?? "");
	const [checks, setChecks] = useState(() => handoverChecks.map(() => false));
	const [error, setError] = useState("");
	const complete = checks.every(Boolean);
	const facts = [
		[reviewed.customer, reviewed.contact, reviewed.email]
			.filter(Boolean)
			.join(" · "),
		`${money(windowTotal)} · ${reviewed.scope}`,
		"Dokumenti un to versijas",
		`${dateLabel(reviewed.start)} – ${dateLabel(reviewed.deadline)} · Garantija līdz ${dateLabel(warrantyEnd(reviewed))}`,
		reviewed.terms,
	];
	function goToTeam() {
		onClose();
		navigate("team");
	}
	return (
		<Dialog
			open
			onOpenChange={(v) => {
				if (!v) onClose();
			}}
		>
			<DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-xl">
				<DialogTitle>Nodot projektu izpildei</DialogTitle>
				<DialogDescription>
					Pirms projekta vadītāja piešķiršanas apstipriniet visus piecus
					punktus.
				</DialogDescription>
				<form
					className="grid gap-4"
					onSubmit={(e) => {
						e.preventDefault();
						try {
							assignManager(selected, checks, reviewed);
							onClose();
							toast.success("Projekts nodots vadītājam.");
						} catch (err) {
							setError(
								err instanceof Error && !(err instanceof DOMException)
									? err.message
									: "Neizdevās saglabāt projekta vadītāju.",
							);
						}
					}}
				>
					<div className="divide-y rounded-lg border">
						{handoverChecks.map((label, i) => (
							<div key={label} className="flex items-start gap-3 p-3">
								<input
									id={`handover-${i}`}
									type="checkbox"
									className="mt-0.5 size-4 shrink-0 cursor-pointer accent-emerald-700"
									checked={checks[i]}
									onChange={(e) => {
										setChecks(
											checks.map((v, index) =>
												index === i ? e.target.checked : v,
											),
										);
										setError("");
									}}
								/>
								<div className="min-w-0 flex-1 text-sm">
									<label
										htmlFor={`handover-${i}`}
										className="block cursor-pointer font-medium"
									>
										{label}
									</label>
									{i === 2 ? (
										<button
											type="button"
											className="text-xs text-emerald-700 hover:underline"
											onClick={() => {
												onClose();
												navigate("contracts");
											}}
										>
											{facts[i]}
										</button>
									) : (
										<p className="mt-1 break-words text-xs text-muted-foreground">
											{facts[i] || "Nav norādīts"}
										</p>
									)}
								</div>
							</div>
						))}
					</div>
					<div className="space-y-2">
						<div className="flex justify-between gap-2 text-sm">
							<label htmlFor="ozolu-lead" className="font-medium">
								Projekta vadītājs
							</label>
							<span aria-live="polite" className="text-muted-foreground">
								{checks.filter(Boolean).length} / {checks.length}
							</span>
						</div>
						<select
							id="ozolu-lead"
							required
							className="h-10 w-full rounded-md border bg-background px-2 text-sm disabled:opacity-50"
							disabled={!complete}
							value={selected}
							onChange={(e) => setSelected(e.target.value)}
						>
							<option value="">Izvēlieties komandas dalībnieku</option>
							{project.team.map((person) => (
								<option key={person.id} value={person.id}>
									{person.name} · {person.role}
								</option>
							))}
						</select>
						<button
							type="button"
							onClick={goToTeam}
							className="inline-flex items-center gap-1 text-xs text-emerald-700 hover:underline"
						>
							Pārvaldīt komandu <ArrowRight className="size-3" />
						</button>
					</div>
					{error && (
						<p role="alert" className="text-sm text-destructive">
							{error}
						</p>
					)}
					<DialogFooter>
						<Button type="button" variant="outline" onClick={onClose}>
							Atcelt
						</Button>
						<Button disabled={!complete || !selected} type="submit">
							<ClipboardCheck />
							Piešķirt vadītāju
						</Button>
					</DialogFooter>
				</form>
			</DialogContent>
		</Dialog>
	);
}
