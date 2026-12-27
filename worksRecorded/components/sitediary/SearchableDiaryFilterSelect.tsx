"use client";

import { Check, ChevronsUpDown, Search } from "lucide-react";
import React from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
	Popover,
	PopoverContent,
	PopoverTrigger,
} from "@/components/ui/popover";
import { cn } from "@/lib/utils/utils";

export type SearchableFilterSelectOption = {
	value: string;
	label: string;
	count?: number;
	group?: string;
};

type SearchableFilterSelectProps = {
	options: SearchableFilterSelectOption[];
	allLabel?: string;
	placeholder: string;
	searchPlaceholder: string;
	className?: string;
	id?: string;
	emptyLabel?: string;
	ariaLabel?: string;
	required?: boolean;
	modal?: boolean;
	highlightSelection?: boolean;
	countLabel?: string;
	emptyOptionsToggle?: { show: string; hide: string };
} & (
	| {
			multiple: true;
			value: string[];
			onValueChange: (values: string[]) => void;
	  }
	| { multiple?: false; value: string; onValueChange: (value: string) => void }
);

function normalizeSearch(value: string) {
	return value.normalize("NFD").replace(/\p{M}/gu, "").toLocaleLowerCase("lv");
}

export function SearchableFilterSelect(props: SearchableFilterSelectProps) {
	const {
		options,
		allLabel,
		placeholder,
		searchPlaceholder,
		className,
		emptyLabel = "Nav atrasts",
	} = props;
	const [open, setOpen] = React.useState(false);
	const [search, setSearch] = React.useState("");
	const [showEmptyOptions, setShowEmptyOptions] = React.useState(false);
	const searchTerms = normalizeSearch(search)
		.trim()
		.split(/\s+/u)
		.filter(Boolean);
	const selected = props.multiple
		? props.value
		: props.value === "__ALL__"
			? []
			: [props.value];
	const searchedOptions = options.filter((option) => {
		const label = normalizeSearch(option.label);
		return searchTerms.every((term) => label.includes(term));
	});
	const emptyOptions = props.emptyOptionsToggle && searchTerms.length === 0;
	const emptyCount = emptyOptions
		? searchedOptions.filter(
				(option) => option.count === 0 && !selected.includes(option.value),
			).length
		: 0;
	const filteredOptions =
		emptyCount && !showEmptyOptions
			? searchedOptions.filter(
					(option) => option.count !== 0 || selected.includes(option.value),
				)
			: searchedOptions;
	const selectedLabel = selected
		.map(
			(value) =>
				options.find((option) => option.value === value)?.label ?? value,
		)
		.join(", ");
	const select = (value: string | null) => {
		if (props.multiple) {
			props.onValueChange(
				value === null
					? []
					: selected.includes(value)
						? selected.filter((item) => item !== value)
						: [...selected, value],
			);
			return;
		}
		props.onValueChange(value ?? "__ALL__");
		setOpen(false);
		setSearch("");
		setShowEmptyOptions(false);
	};

	return (
		<Popover
			open={open}
			modal={props.modal}
			onOpenChange={(nextOpen) => {
				setOpen(nextOpen);
				if (!nextOpen) {
					setSearch("");
					setShowEmptyOptions(false);
				}
			}}
		>
			<PopoverTrigger asChild>
				<Button
					id={props.id}
					type="button"
					variant="outline"
					size="sm"
					role="combobox"
					aria-expanded={open}
					aria-required={props.required}
					aria-label={
						props.ariaLabel ?? (props.multiple ? placeholder : undefined)
					}
					className={cn(
						"h-9 w-full min-w-0 max-w-full justify-between overflow-hidden text-left font-normal",
						props.highlightSelection &&
							selected.length > 0 &&
							"border-primary bg-accent/40",
						className,
					)}
				>
					<span
						className={cn(
							"min-w-0 flex-1 truncate",
							selected.length === 0 && "text-muted-foreground",
						)}
						title={selectedLabel || undefined}
					>
						{selectedLabel || allLabel || placeholder}
					</span>
					{props.multiple && selected.length > 1 ? (
						<Badge variant="secondary" className="ml-auto shrink-0">
							{selected.length}
						</Badge>
					) : null}
					<ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
				</Button>
			</PopoverTrigger>
			<PopoverContent
				align="start"
				collisionPadding={12}
				aria-label={props.modal ? props.ariaLabel : undefined}
				className="w-[var(--radix-popover-trigger-width)] min-w-[240px] max-w-[min(90vw,30rem)] overflow-hidden p-0"
			>
				<div className="flex items-center border-b px-3">
					<Search className="mr-2 h-4 w-4 shrink-0 opacity-50" />
					<Input
						value={search}
						onChange={(event) => setSearch(event.target.value)}
						placeholder={searchPlaceholder}
						aria-label={searchPlaceholder}
						className="h-10 border-0 px-0 shadow-none focus-visible:ring-0"
						autoFocus
					/>
				</div>
				<div
					className="max-h-[min(18rem,var(--radix-popover-content-available-height))] overflow-y-auto overscroll-contain p-1"
					onWheel={(event) => {
						event.stopPropagation();
					}}
				>
					{allLabel && (
						<button
							type="button"
							className="flex w-full min-w-0 items-start gap-2 rounded-sm px-2 py-2 text-left text-sm hover:bg-accent"
							aria-pressed={props.multiple ? selected.length === 0 : undefined}
							onClick={() => select(null)}
						>
							<Check
								className={`mt-0.5 h-4 w-4 shrink-0 ${selected.length === 0 ? "opacity-100" : "opacity-0"}`}
							/>
							<span className="min-w-0 truncate">{allLabel}</span>
						</button>
					)}
					{filteredOptions.map((option, index) => (
						<React.Fragment key={option.value}>
							{option.group &&
								option.group !== filteredOptions[index - 1]?.group && (
									<div className="px-2 pb-1 pt-2 text-xs font-medium text-muted-foreground">
										{option.group}
									</div>
								)}
							<button
								type="button"
								className="flex w-full min-w-0 items-start gap-2 rounded-sm px-2 py-2 text-left text-sm hover:bg-accent"
								aria-description={
									option.count !== undefined && props.countLabel
										? `${option.count} ${props.countLabel}`
										: undefined
								}
								aria-pressed={
									props.multiple ? selected.includes(option.value) : undefined
								}
								onClick={() => select(option.value)}
							>
								{props.multiple ? (
									<span
										aria-hidden="true"
										className="mt-0.5 flex size-4 shrink-0 items-center justify-center rounded-sm border"
									>
										{selected.includes(option.value) ? (
											<Check className="size-3" />
										) : null}
									</span>
								) : (
									<Check
										className={`mt-0.5 h-4 w-4 shrink-0 ${selected.includes(option.value) ? "opacity-100" : "opacity-0"}`}
									/>
								)}
								<span
									className={cn(
										"min-w-0 flex-1 whitespace-normal [overflow-wrap:anywhere]",
										option.count === 0 && "text-muted-foreground",
									)}
								>
									{option.label}
								</span>
								{option.count !== undefined && (
									<span
										aria-hidden="true"
										className="shrink-0 rounded bg-muted px-1.5 py-0.5 text-xs tabular-nums text-muted-foreground"
									>
										{option.count}
									</span>
								)}
							</button>
						</React.Fragment>
					))}
					{filteredOptions.length === 0 ? (
						<p className="px-3 py-6 text-center text-sm text-muted-foreground">
							{emptyLabel}
						</p>
					) : null}
				</div>
				{emptyCount > 0 && props.emptyOptionsToggle && (
					<button
						type="button"
						className="flex w-full items-center justify-between gap-2 border-t px-3 py-2 text-left text-xs font-medium text-muted-foreground hover:bg-accent hover:text-foreground"
						aria-expanded={showEmptyOptions}
						onClick={() => setShowEmptyOptions((current) => !current)}
					>
						{showEmptyOptions
							? props.emptyOptionsToggle.hide
							: props.emptyOptionsToggle.show}
						<span className="shrink-0 tabular-nums">{emptyCount}</span>
					</button>
				)}
			</PopoverContent>
		</Popover>
	);
}
