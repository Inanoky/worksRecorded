"use client";

import { useId, useState } from "react";
import { Input } from "@/components/ui/input";
import {
	normalizedText,
	type ToolPerson,
	type ToolProject,
	toolPersonOptionLabel,
} from "./model";

const selectClass =
	"h-9 w-full rounded-md border border-input bg-background px-3 text-sm shadow-xs";

export function InventoryPersonPicker({
	people,
	projects,
	projectId,
	value,
	onChange,
	keepLabel,
	disabled = false,
}: {
	people: ToolPerson[];
	projects: ToolProject[];
	projectId?: string | null;
	value: string | null | undefined;
	onChange: (value: string | null | undefined) => void;
	keepLabel?: string;
	disabled?: boolean;
}) {
	const id = useId();
	const [query, setQuery] = useState("");
	const search = normalizedText(query);
	const matching = people.filter(
		(person) =>
			!search ||
			normalizedText(toolPersonOptionLabel(person, people, projects)).includes(
				search,
			),
	);
	const visible = people.filter(
		(person) => person.key === value || matching.includes(person),
	);
	const local = projectId
		? visible.filter((person) => person.siteIds.includes(projectId))
		: [];
	const others = projectId
		? visible.filter((person) => !person.siteIds.includes(projectId))
		: visible;
	const personOption = (person: ToolPerson) => (
		<option key={person.key} value={person.key}>
			{toolPersonOptionLabel(person, people, projects)}
		</option>
	);

	return (
		<div className="space-y-1.5">
			<label htmlFor={id} className="text-sm font-medium">
				Atbildīgā persona
			</label>
			<Input
				aria-label="Meklēt atbildīgo personu"
				placeholder="Meklēt pēc vārda vai objekta…"
				value={query}
				disabled={disabled}
				onChange={(event) => setQuery(event.target.value)}
			/>
			<select
				id={id}
				className={selectClass}
				value={value === undefined ? "__keep__" : (value ?? "__none__")}
				disabled={disabled}
				onChange={(event) => {
					const selected = event.target.value;
					onChange(
						selected === "__keep__"
							? undefined
							: selected === "__none__"
								? null
								: selected,
					);
				}}
			>
				<option value="__keep__" disabled={!keepLabel}>
					{keepLabel ?? "Izvēlieties personu"}
				</option>
				<option value="__none__">Nav atbildīgās personas</option>
				{local.length > 0 && (
					<optgroup label="Šī objekta darbinieki un vadītāji">
						{local.map(personOption)}
					</optgroup>
				)}
				{others.length > 0 && (
					<optgroup
						label={
							projectId
								? "Pārējie organizācijas darbinieki un vadītāji"
								: "Organizācijas darbinieki un vadītāji"
						}
					>
						{others.map(personOption)}
					</optgroup>
				)}
			</select>
			{search && !matching.length && (
				<p className="text-xs text-muted-foreground">
					Meklēšanai atbilstošas personas nav atrastas.
				</p>
			)}
		</div>
	);
}
