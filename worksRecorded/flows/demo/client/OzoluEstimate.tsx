"use client";

import {
	ArrowRight,
	Check,
	ChevronRight,
	ClipboardCheck,
	Download,
	FolderOpen,
	Pencil,
} from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { windowTotal } from "../windows";
import { navigate } from "./navigation";
import { OfferConversation } from "./OfferConversation";
import { downloadOffer, money, offerGroups, offerNumber } from "./offer";
import {
	dateLabel,
	needsReview,
	projectManager,
	saveSales,
	useProjectDetails,
} from "./project";
import { SalesArchive } from "./SalesArchive";
import { SalesHandover } from "./SalesHandover";

const fields = [
	["customer", "Pasūtītājs"],
	["contact", "Kontaktpersona"],
	["email", "E-pasts"],
	["phone", "Tālrunis"],
	["manager", "Pārdošanas vadītājs"],
	["scope", "Darbu apjoms"],
	["terms", "Apmaksas nosacījumi"],
	["start", "Darbu sākums"],
	["deadline", "Darbu beigu termiņš"],
	["warrantyMonths", "Garantija (mēneši)"],
] as const;

function SalesDetails({
	editing,
	setEditing,
}: {
	editing: boolean;
	setEditing: (v: boolean) => void;
}) {
	const { sales } = useProjectDetails();
	const [error, setError] = useState("");
	return (
		<Card className="gap-4 p-5 shadow-none">
			<div className="flex items-center justify-between gap-2">
				<h2 className="font-semibold">Pārdošanas informācija</h2>
				{!editing && (
					<Button
						variant="ghost"
						size="sm"
						onClick={() => {
							setError("");
							setEditing(true);
						}}
					>
						<Pencil />
						Labot
					</Button>
				)}
			</div>
			{editing ? (
				<form
					className="grid gap-3"
					onSubmit={(event) => {
						event.preventDefault();
						const form = new FormData(event.currentTarget);
						const next = { ...sales };
						for (const [key] of fields)
							next[key] = String(form.get(key) ?? "").trim();
						try {
							saveSales(next);
							setEditing(false);
							toast.success("Izmaiņas saglabātas šajā pārlūkā.");
						} catch (issue) {
							setError(
								issue instanceof Error && !(issue instanceof DOMException)
									? issue.message
									: "Neizdevās saglabāt izmaiņas šajā pārlūkā.",
							);
						}
					}}
				>
					{fields.map(([key, label]) => (
						<label
							htmlFor={`ozolu-sales-${key}`}
							key={key}
							className="grid gap-1 text-sm"
						>
							{label}
							{key === "terms" || key === "scope" ? (
								<Textarea
									id={`ozolu-sales-${key}`}
									name={key}
									defaultValue={sales[key]}
									maxLength={1500}
								/>
							) : (
								<Input
									id={`ozolu-sales-${key}`}
									name={key}
									type={
										key === "start" || key === "deadline"
											? "date"
											: key === "warrantyMonths"
												? "number"
												: key === "phone"
													? "tel"
													: key === "email"
														? "email"
														: "text"
									}
									min={key === "warrantyMonths" ? 1 : undefined}
									max={key === "warrantyMonths" ? 240 : undefined}
									required={key !== "manager" && key !== "phone"}
									defaultValue={sales[key]}
									maxLength={200}
								/>
							)}
						</label>
					))}
					<p className="text-xs text-muted-foreground">
						Izmaiņas saglabājas tikai šajā pārlūkā.
					</p>
					{error && (
						<p role="alert" className="text-sm text-destructive">
							{error}
						</p>
					)}
					<div className="flex justify-end gap-2">
						<Button
							variant="ghost"
							type="button"
							onClick={() => setEditing(false)}
						>
							Atcelt
						</Button>
						<Button type="submit">Saglabāt</Button>
					</div>
				</form>
			) : (
				<dl className="grid gap-3 text-sm">
					{fields.map(([key, label]) => (
						<div key={key}>
							<dt className="text-xs text-muted-foreground">{label}</dt>
							<dd className="mt-1 whitespace-pre-line break-words">
								{key === "start" || key === "deadline"
									? dateLabel(sales[key])
									: sales[key] || "—"}
							</dd>
						</div>
					))}
				</dl>
			)}
		</Card>
	);
}

export function OzoluEstimate({ active = true }: { active?: boolean } = {}) {
	const project = useProjectDetails();
	const lead = projectManager(project);
	const [handoff, setHandoff] = useState(false);
	const [editing, setEditing] = useState(false);

	return (
		<div className="mx-auto max-w-7xl space-y-5">
			<div className="flex flex-wrap items-center justify-between gap-3">
				<div className="flex items-center gap-3">
					<h1 className="text-2xl font-semibold tracking-tight">Pārdošana</h1>
					<span className="inline-flex items-center gap-1 rounded-full bg-emerald-600/10 px-2.5 py-1 text-xs font-medium text-emerald-800 dark:text-emerald-300">
						<Check className="size-3.5" />
						Apstiprināta
					</span>
				</div>
				<div className="flex flex-wrap gap-2">
					<Button variant="outline" onClick={downloadOffer}>
						<Download />
						Lejupielādēt CSV
					</Button>
					<Button variant="outline" onClick={() => navigate("forma2")}>
						Atvērt budžetu <ArrowRight />
					</Button>
					<Button disabled={editing} onClick={() => setHandoff(true)}>
						<ClipboardCheck />
						{lead
							? needsReview(project)
								? "Iesniegt atkārtoti"
								: "Mainīt vadītāju"
							: "Iesniegt"}
					</Button>
				</div>
			</div>
			<div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_22rem]">
				<div className="min-w-0 space-y-5">
					<Card className="gap-0 overflow-hidden py-0 shadow-none">
						<div className="flex flex-wrap items-center justify-between gap-3 border-b bg-muted/30 p-5">
							<div>
								<h2 className="font-semibold">Piedāvājums {offerNumber}</h2>
								<p className="mt-1 text-sm text-muted-foreground">
									Logu izgatavošana un montāža · Budžeta 5. sadaļa ·
									Apstiprināts 28.10.2026.
								</p>
							</div>
							<strong className="text-2xl font-semibold tabular-nums">
								{money(windowTotal)}
							</strong>
						</div>
						{offerGroups.map(({ category, items, subtotal }, index) => (
							<details
								key={category}
								open={index < 2}
								className="group border-b last:border-b-0"
							>
								<summary className="flex cursor-pointer list-none items-center gap-2 px-4 py-4 text-sm font-medium hover:bg-muted/40">
									<ChevronRight className="size-4 shrink-0 text-muted-foreground group-open:rotate-90" />
									{category}
									<span className="ml-auto shrink-0 tabular-nums">
										{money(subtotal)}
									</span>
								</summary>
								<div className="overflow-x-auto">
									<table className="w-full text-left text-sm">
										<thead className="bg-muted/40 text-xs text-muted-foreground">
											<tr>
												<th className="px-4 py-2 font-medium">Nr.</th>
												<th className="py-2 font-medium">Darbs</th>
												<th className="px-3 py-2 text-right font-medium">
													Daudzums
												</th>
												<th className="px-4 py-2 text-right font-medium">
													Summa
												</th>
											</tr>
										</thead>
										<tbody className="divide-y">
											{items.map((item) => (
												<tr key={item.code}>
													<td className="px-4 py-3 text-muted-foreground">
														{item.code}
													</td>
													<td className="min-w-36 py-3">{item.name}</td>
													<td className="whitespace-nowrap px-3 py-3 text-right tabular-nums">
														{item.quantity.toLocaleString("lv-LV")} {item.unit}
													</td>
													<td className="whitespace-nowrap px-4 py-3 text-right tabular-nums">
														{money(item.cents)}
													</td>
												</tr>
											))}
										</tbody>
									</table>
								</div>
							</details>
						))}
					</Card>
					<SalesArchive active={active} />
					<Card className="gap-4 p-5 shadow-none">
						<div className="flex flex-wrap items-center justify-between gap-2">
							<h2 className="font-semibold">Piedāvājuma vēsture</h2>
							<Button
								size="sm"
								variant="ghost"
								onClick={() => navigate("contracts")}
							>
								<FolderOpen />
								Dokumenti
							</Button>
						</div>
						<ol className="grid gap-3 text-sm">
							{[
								["09.10.2026.", "Saņemts cenu pieprasījums 20 PVC logiem"],
								[
									"16.10.2026.",
									"Nosūtīts piedāvājums logu izgatavošanai un montāžai",
								],
								[
									"23.10.2026.",
									"Precizēts L-02 vēršanās virziens un ārējās palodzes dziļums",
								],
								[
									"28.10.2026.",
									"Apstiprināts piedāvājums un rasējuma AR-05 2. versija",
								],
								["02.11.2026.", "Parakstīts līgums par darbu izpildi"],
							].map(([date, event]) => (
								<li className="flex items-baseline gap-3" key={date}>
									<span className="text-muted-foreground tabular-nums">
										{date}
									</span>
									{event}
								</li>
							))}
						</ol>
						<OfferConversation />
					</Card>
				</div>
				<div className="space-y-4">
					<Card className="gap-1 p-5 shadow-none">
						<h2 className="text-xs text-muted-foreground">Projekta vadītājs</h2>
						<p className="font-semibold">{lead?.name ?? "Nav piešķirts"}</p>
						<p className="text-xs text-muted-foreground">
							{needsReview(project)
								? "Pārdošanas dati mainīti. Atkārtoti pārbaudiet projekta informāciju."
								: project.handover
									? `Projekts nodots ${dateLabel(project.handover.date)}`
									: "Lai nodotu projektu izpildei, nospiediet “Iesniegt”."}
						</p>
					</Card>
					<SalesDetails editing={editing} setEditing={setEditing} />
				</div>
				{handoff && active && (
					<SalesHandover onClose={() => setHandoff(false)} />
				)}
			</div>
		</div>
	);
}
