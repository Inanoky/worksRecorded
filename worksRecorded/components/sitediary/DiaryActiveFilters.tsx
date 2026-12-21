"use client";

import { X } from "lucide-react";
import { cn } from "@/lib/utils/utils";

export type DiaryActiveFilter = {
	key: string;
	label: string;
	value: string;
	details?: string;
	onRemove: () => void;
};

export function DiaryActiveFilters({
	items,
	label,
	removeLabel,
	className,
}: {
	items: DiaryActiveFilter[];
	label: string;
	removeLabel: string;
	className?: string;
}) {
	if (!items.length) return null;
	return (
		<fieldset
			className={cn(
				"relative flex min-w-0 flex-wrap items-center gap-1.5",
				className,
			)}
		>
			<legend className="sr-only">{label}</legend>
			{items.map((item) => (
				<button
					key={item.key}
					type="button"
					aria-label={`${removeLabel} ${item.label}`}
					title={item.details ?? item.value}
					onClick={item.onRemove}
					className="inline-flex h-7 min-w-0 max-w-[min(100%,24rem)] items-center gap-1.5 overflow-hidden rounded-md border border-border bg-muted/40 px-2 text-xs hover:bg-accent focus-visible:outline-2 focus-visible:outline-offset-2"
				>
					<span className="shrink-0 text-muted-foreground">{item.label}</span>
					<span className="min-w-0 flex-1 truncate font-medium">
						{item.value}
					</span>
					<X
						aria-hidden="true"
						className="size-3 shrink-0 text-muted-foreground"
					/>
				</button>
			))}
		</fieldset>
	);
}
