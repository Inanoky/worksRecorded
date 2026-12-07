"use client";

import { ChevronDown, Search } from "lucide-react";
import { useId, useState } from "react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import {
	Popover,
	PopoverContent,
	PopoverTrigger,
} from "@/components/ui/popover";

function searchKey(value: string) {
	return value
		.normalize("NFD")
		.replace(/\p{M}/gu, "")
		.toLocaleLowerCase("lv")
		.trim();
}

export function LimeniComparisonProjectPicker({
	projects,
	selectedIds,
	onToggle,
}: {
	projects: { id: string; name: string; rate: number | null }[];
	selectedIds: ReadonlySet<string>;
	onToggle: (id: string) => void;
}) {
	const [search, setSearch] = useState("");
	const pickerId = useId();
	const query = searchKey(search);
	const filtered = projects.filter(({ name }) =>
		searchKey(name).includes(query),
	);

	return (
		<div className="grid min-w-0 max-w-full gap-2 text-sm font-medium">
			<span>Projekti</span>
			<Popover
				onOpenChange={(open) => {
					if (!open) setSearch("");
				}}
			>
				<PopoverTrigger asChild>
					<Button
						type="button"
						variant="outline"
						aria-label="Atlasīt projektus grafikā"
						className="min-w-40 justify-between font-normal"
					>
						{selectedIds.size
							? `Projekti (${selectedIds.size})`
							: "Visi projekti"}
						<ChevronDown aria-hidden="true" className="text-muted-foreground" />
					</Button>
				</PopoverTrigger>
				<PopoverContent
					align="start"
					aria-label="Projekti grafikā"
					collisionPadding={12}
					className="flex max-h-[var(--radix-popover-content-available-height)] w-80 max-w-[calc(100vw-1.5rem)] flex-col gap-2 p-2"
				>
					<div className="relative shrink-0">
						<Search
							aria-hidden="true"
							className="pointer-events-none absolute top-2.5 left-2.5 size-4 text-muted-foreground"
						/>
						<Input
							aria-label="Meklēt projektu"
							placeholder="Meklēt projektu…"
							autoComplete="off"
							value={search}
							onChange={(event) => setSearch(event.target.value)}
							className="h-9 pl-8 font-normal"
						/>
					</div>
					{filtered.length ? (
						<fieldset className="max-h-64 min-h-0 overflow-y-auto overscroll-contain">
							<legend className="sr-only">Izvēlieties projektus</legend>
							{filtered.map((project) => (
								<label
									key={project.id}
									htmlFor={`${pickerId}-${project.id}`}
									className="flex cursor-pointer items-start gap-2.5 rounded px-2 py-2 text-sm hover:bg-muted"
								>
									<Checkbox
										id={`${pickerId}-${project.id}`}
										checked={selectedIds.has(project.id)}
										onCheckedChange={() => onToggle(project.id)}
										className="mt-0.5"
									/>
									<span className="min-w-0 grow break-words">
										{project.name}
									</span>
									{project.rate === null && (
										<span className="shrink-0 text-xs leading-5 text-muted-foreground">
											Nav likmes
										</span>
									)}
								</label>
							))}
						</fieldset>
					) : (
						<output className="block px-2 py-3 text-sm text-muted-foreground">
							Projekti nav atrasti.
						</output>
					)}
				</PopoverContent>
			</Popover>
		</div>
	);
}
