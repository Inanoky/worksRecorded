"use client";

import {
	CalendarDays,
	ChevronDown,
	Ellipsis,
	Images,
	List,
	Search,
	SlidersHorizontal,
	X,
} from "lucide-react";
import { type ReactNode, useEffect, useId, useRef, useState } from "react";
import type {
	DiaryLayout,
	DiaryToolbarProps,
	DiaryView,
} from "@/components/sitediary/DiaryToolbarProps";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
	fimaDiaryFilterOptions,
	fimaReviewFilterOptions,
} from "@/lib/fima/diary-filters";
import { cn } from "@/lib/utils/utils";

const views = {
	list: { label: "Saraksts", Icon: List },
	calendar: { label: "Kalendārs", Icon: CalendarDays },
	gallery: { label: "Galerija", Icon: Images },
};

function Actions({ label, children }: { label?: string; children: ReactNode }) {
	const [open, setOpen] = useState(false);
	const root = useRef<HTMLDivElement>(null);
	const trigger = useRef<HTMLButtonElement>(null);
	const id = useId();
	useEffect(() => {
		if (!open) return;
		function dismiss(event: Event) {
			if (!root.current?.contains(event.target as Node)) setOpen(false);
		}
		function onEscape(event: KeyboardEvent) {
			if (event.key !== "Escape" || event.defaultPrevented) return;
			setOpen(false);
			trigger.current?.focus();
		}
		document.addEventListener("pointerdown", dismiss);
		document.addEventListener("focusin", dismiss);
		document.addEventListener("keydown", onEscape);
		return () => {
			document.removeEventListener("pointerdown", dismiss);
			document.removeEventListener("focusin", dismiss);
			document.removeEventListener("keydown", onEscape);
		};
	}, [open]);

	return (
		<div
			className={cn("shrink-0", label ? "relative" : "sm:relative")}
			ref={root}
		>
			<Button
				ref={trigger}
				type="button"
				variant={open ? "secondary" : "ghost"}
				size={label ? "icon" : "default"}
				aria-controls={id}
				aria-expanded={open}
				aria-label={label}
				className="px-2 font-normal"
				onClick={() => setOpen(!open)}
			>
				{label ? (
					<Ellipsis />
				) : (
					<>
						Darbības{" "}
						<ChevronDown className={cn("size-4", open && "rotate-180")} />
					</>
				)}
			</Button>
			<fieldset
				id={id}
				aria-label={label ?? "Žurnāla darbības"}
				hidden={!open}
				className="absolute right-0 top-full z-40 min-w-0 mt-1 max-h-[65dvh] w-60 max-w-[calc(100vw-2rem)] overflow-y-auto overscroll-contain rounded-lg border bg-popover p-1.5 text-popover-foreground shadow-lg [&_button:not([role])]:h-9 [&_button:not([role])]:w-full [&_button:not([role])]:justify-start [&_button:not([role])]:border-0 [&_button:not([role])]:bg-transparent [&_button:not([role])]:px-3 [&_button:not([role])]:font-normal [&_button:not([role])]:shadow-none [&_button:not([role])]:hover:bg-muted [&_label]:flex [&_label]:cursor-pointer [&_label]:items-center [&_label]:gap-2 [&_label]:rounded-md [&_label]:border-0 [&_label]:px-3 [&_label]:py-2 [&_label]:text-sm [&_label]:hover:bg-muted"
			>
				{children}
			</fieldset>
		</div>
	);
}

function activeFilters(filters: DiaryToolbarProps["filters"]) {
	const chips: { key: string; label: string; remove: () => void }[] = [];
	if (filters.from)
		chips.push({
			key: "from",
			label: `No ${filters.from.toLocaleDateString("lv-LV")}`,
			remove: filters.removeFrom,
		});
	if (filters.to)
		chips.push({
			key: "to",
			label: `Līdz ${filters.to.toLocaleDateString("lv-LV")}`,
			remove: filters.removeTo,
		});
	if (filters.work !== "__ALL__")
		chips.push({
			key: "work",
			label: filters.work,
			remove: filters.removeWork,
		});
	if (filters.location !== "__ALL__")
		chips.push({
			key: "location",
			label: filters.location,
			remove: filters.removeLocation,
		});
	const bis = filters.bis;
	if (!bis) return chips;
	const reviews = bis.review?.split(",").filter(Boolean) ?? [];
	for (const review of reviews) {
		chips.push({
			key: `review-${review}`,
			label:
				fimaReviewFilterOptions.find((option) => option.value === review)
					?.label ?? review,
			remove: () =>
				filters.setBis({
					...bis,
					review:
						reviews.filter((value) => value !== review).join(",") || undefined,
				}),
		});
	}
	for (const { key, options } of fimaDiaryFilterOptions) {
		const selected = options.find((option) => option.value === bis[key]);
		if (selected)
			chips.push({
				key,
				label: selected.label,
				remove: () => filters.setBis({ ...bis, [key]: undefined }),
			});
	}
	return chips;
}

function Toolbar({
	title,
	view,
	onViewChange,
	search,
	filters,
	register,
	exports: exportActions,
	tools,
	refresh,
}: DiaryToolbarProps) {
	const { Icon } = views[view];
	const list = view === "list";
	const chips = list ? activeFilters(filters) : [];
	return (
		<header className="mb-3 border-b bg-background py-3">
			<div className="flex flex-wrap items-center gap-x-2 gap-y-2">
				<h2 className="mr-auto text-lg font-semibold tracking-tight sm:mr-1 sm:border-r sm:pr-4 sm:text-xl">
					{title}
				</h2>
				<label className="relative flex h-9 items-center rounded-md text-sm hover:bg-muted">
					<Icon
						className="pointer-events-none absolute left-2 size-4"
						aria-hidden="true"
					/>
					<select
						value={view}
						aria-label="Žurnāla skats"
						onChange={(event) => onViewChange(event.target.value as DiaryView)}
						className="h-full cursor-pointer appearance-none rounded-md bg-transparent pr-7 pl-8 focus-visible:ring-2 focus-visible:ring-ring"
					>
						{Object.entries(views).map(([key, { label }]) => (
							<option key={key} value={key} className="bg-background">
								{label}
							</option>
						))}
					</select>
					<ChevronDown
						className="pointer-events-none absolute right-2 size-4"
						aria-hidden="true"
					/>
				</label>
				<div className="relative ml-auto flex w-full flex-wrap items-center justify-between gap-1 sm:justify-end sm:gap-2 md:w-auto lg:w-full xl:w-auto">
					{list && (
						<>
							<div className="relative w-full sm:w-52">
								<Search
									className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
									aria-hidden="true"
								/>
								<Input
									ref={search.inputRef}
									type="search"
									defaultValue={search.value}
									onChange={search.onChange}
									aria-label="Meklēt ierakstus"
									placeholder="Meklēt ierakstus…"
									className="h-9 border-transparent bg-muted/60 pl-9 shadow-none"
								/>
							</div>
							<Button
								variant={filters.open || chips.length ? "secondary" : "ghost"}
								type="button"
								aria-expanded={filters.open}
								onClick={filters.toggle}
								className="px-2 font-normal"
							>
								<SlidersHorizontal /> Filtri
								{chips.length > 0 && (
									<span className="font-semibold text-emerald-700 dark:text-emerald-400">
										{chips.length}
									</span>
								)}
							</Button>
						</>
					)}
					<Actions>
						<div className="grid gap-0.5">{exportActions}</div>
						<div className="my-1 grid gap-0.5 border-y py-1">{tools}</div>
						<div className="grid gap-0.5">{refresh}</div>
					</Actions>
					{register}
				</div>
			</div>
			{chips.length > 0 && (
				<fieldset
					className="mt-2 flex min-w-0 flex-wrap items-center gap-1.5"
					aria-label="Aktīvie filtri"
				>
					{chips.map(({ key, label, remove }) => (
						<button
							key={key}
							type="button"
							className="inline-flex max-w-full items-center gap-1 rounded-full bg-muted px-2.5 py-1 text-xs hover:bg-accent"
							aria-label={`Noņemt filtru ${label}`}
							onClick={remove}
						>
							<span className="max-w-60 truncate">{label}</span>
							<X className="size-3 shrink-0" aria-hidden="true" />
						</button>
					))}
					<button
						type="button"
						className="px-2 py-1 text-xs text-muted-foreground hover:underline"
						onClick={filters.clear}
					>
						Notīrīt filtrus
					</button>
				</fieldset>
			)}
		</header>
	);
}

export const ozoluDiaryLayout: DiaryLayout = { Toolbar, DayActions: Actions };
