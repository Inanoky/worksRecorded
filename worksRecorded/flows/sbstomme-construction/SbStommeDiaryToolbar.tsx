"use client";

import {
	CalendarDays,
	ChartNoAxesCombined,
	ChevronDown,
	Images,
	List,
	Search,
	SlidersHorizontal,
	Table2,
} from "lucide-react";
import { type ReactNode, useEffect, useId, useRef, useState } from "react";
import {
	type DiaryActiveFilter,
	DiaryActiveFilters,
} from "@/components/sitediary/DiaryActiveFilters";
import type {
	DiaryToolbarProps,
	DiaryView,
} from "@/components/sitediary/DiaryToolbarProps";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { getSiteDiaryListMessages } from "@/lib/dashboard-i18n";
import { cn } from "@/lib/utils/utils";

type View = DiaryView | "entries" | "analysis";

function DiaryActions({ lv, children }: { lv: boolean; children: ReactNode }) {
	const [open, setOpen] = useState(false);
	const container = useRef<HTMLDivElement>(null);
	const trigger = useRef<HTMLButtonElement>(null);
	const panel = useRef<HTMLFieldSetElement>(null);
	const id = useId();
	useEffect(() => {
		if (!open) return;
		function dismiss(event: Event) {
			if (!container.current?.contains(event.target as Node)) setOpen(false);
		}
		function onEscape(event: KeyboardEvent) {
			if (event.key !== "Escape" || event.defaultPrevented) return;
			setOpen(false);
			trigger.current?.focus();
		}
		function choose(event: MouseEvent) {
			if (
				event.target instanceof Element &&
				panel.current?.contains(event.target) &&
				event.target.closest("button:not([role])")
			) {
				setOpen(false);
				trigger.current?.focus();
			}
		}
		document.addEventListener("click", choose);
		document.addEventListener("pointerdown", dismiss);
		document.addEventListener("focusin", dismiss);
		document.addEventListener("keydown", onEscape);
		return () => {
			document.removeEventListener("click", choose);
			document.removeEventListener("pointerdown", dismiss);
			document.removeEventListener("focusin", dismiss);
			document.removeEventListener("keydown", onEscape);
		};
	}, [open]);
	return (
		<div ref={container} className="sm:relative">
			<Button
				ref={trigger}
				type="button"
				className="gap-1 px-2"
				variant={open ? "secondary" : "ghost"}
				onClick={() => setOpen(!open)}
				aria-expanded={open}
				aria-controls={id}
			>
				{lv ? "Darbības" : "Actions"}{" "}
				<ChevronDown className={cn("size-4", open && "rotate-180")} />
			</Button>
			<fieldset
				ref={panel}
				id={id}
				aria-label={lv ? "Žurnāla darbības" : "Diary actions"}
				hidden={!open}
				className="absolute right-0 top-full z-40 mt-1 max-h-[60dvh] w-72 max-w-[calc(100vw-2rem)] overflow-y-auto overscroll-contain rounded-lg border bg-popover p-1.5 text-popover-foreground shadow-lg [&_button:not([role])]:h-auto [&_button:not([role])]:min-h-9 [&_button:not([role])]:w-full [&_button:not([role])]:justify-start [&_button:not([role])]:whitespace-normal [&_button:not([role])]:border-0 [&_button:not([role])]:bg-transparent [&_button:not([role])]:px-3 [&_button:not([role])]:text-left [&_button:not([role])]:font-normal [&_button:not([role])]:shadow-none [&_button:not([role])]:hover:bg-accent [&_label]:flex [&_label]:items-center [&_label]:gap-2 [&_label]:px-3 [&_label]:py-2 [&_label]:text-sm"
			>
				{children}
			</fieldset>
		</div>
	);
}

export function SbStommeDiaryToolbar({
	language,
	view,
	onViewChange,
	search,
	open,
	toggle,
	filters,
	clear,
	recordCount,
	create,
	children,
}: {
	language: "lv" | "en";
	view: View;
	onViewChange: (view: View) => void;
	search: DiaryToolbarProps["search"];
	open: boolean;
	toggle: () => void;
	filters: DiaryActiveFilter[];
	clear: () => void;
	recordCount?: number;
	create?: ReactNode;
	children: ReactNode;
}) {
	const lv = language === "lv";
	const t = getSiteDiaryListMessages(language);
	const views = {
		list: { label: lv ? "Dienas" : "Days", Icon: List },
		entries: { label: lv ? "Ieraksti" : "Records", Icon: Table2 },
		analysis: { label: lv ? "Analīze" : "Analysis", Icon: ChartNoAxesCombined },
		calendar: { label: t.tabCalendar, Icon: CalendarDays },
		gallery: { label: t.tabGallery, Icon: Images },
	};
	const { Icon } = views[view];
	const list = view === "list";
	return (
		<header className="mb-3 border-b py-3">
			<div className="flex flex-wrap items-center gap-x-3 gap-y-2">
				<h2 className="mr-auto text-lg font-semibold tracking-tight sm:mr-0 sm:border-r sm:pr-4 sm:text-xl">
					{lv ? "Darbu žurnāls" : "Work diary"}
				</h2>
				<label className="relative flex h-9 items-center rounded-md text-sm hover:bg-muted">
					<Icon
						className="pointer-events-none absolute left-2 size-4"
						aria-hidden
					/>
					<select
						className="h-full cursor-pointer appearance-none rounded-md bg-transparent pr-7 pl-8 focus-visible:ring-2 focus-visible:ring-ring"
						aria-label={lv ? "Žurnāla skats" : "Diary view"}
						value={view}
						onChange={(event) => onViewChange(event.target.value as View)}
					>
						{Object.entries(views).map(([key, { label }]) => (
							<option key={key} value={key} className="bg-background">
								{label}
							</option>
						))}
					</select>
					<ChevronDown
						className="pointer-events-none absolute right-2 size-4"
						aria-hidden
					/>
				</label>
				<div className="relative ml-auto flex w-full flex-wrap items-center justify-between gap-1 sm:justify-end sm:gap-2 md:w-auto lg:w-full xl:w-auto">
					{list && (
						<>
							<div className="relative w-full sm:w-52">
								<Search
									aria-hidden
									className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
								/>
								<Input
									type="search"
									defaultValue={search.value}
									ref={search.inputRef}
									onChange={search.onChange}
									aria-label={lv ? "Meklēt ierakstus" : "Search records"}
									placeholder={lv ? "Meklēt ierakstus…" : "Search records…"}
									className="h-9 border-transparent bg-muted/60 pl-9 shadow-none"
								/>
							</div>
							<Button
								type="button"
								variant={open || filters.length ? "secondary" : "ghost"}
								className="gap-1.5 px-2"
								aria-expanded={open}
								onClick={toggle}
							>
								<SlidersHorizontal />
								{t.filters}
								{filters.length > 0 && (
									<span className="rounded bg-primary px-1.5 text-xs font-semibold text-primary-foreground">
										{filters.length}
									</span>
								)}
							</Button>
						</>
					)}
					<DiaryActions lv={lv}>{children}</DiaryActions>
					{list && create}
				</div>
			</div>
			{list && (filters.length > 0 || open) && (
				<div className="mt-2 flex flex-wrap items-center gap-2">
					<DiaryActiveFilters
						items={filters}
						label={lv ? "Aktīvie filtri" : "Active filters"}
						removeLabel={lv ? "Noņemt filtru" : "Remove filter"}
					/>
					{filters.length > 0 && (
						<button
							type="button"
							onClick={clear}
							className="text-xs text-muted-foreground hover:underline"
						>
							{t.clearFilters}
						</button>
					)}
					{recordCount !== undefined && (
						<span className="ml-auto text-xs text-muted-foreground">
							{recordCount}{" "}
							{lv
								? recordCount === 1
									? "ieraksts"
									: "ieraksti"
								: recordCount === 1
									? "record"
									: "records"}
						</span>
					)}
				</div>
			)}
		</header>
	);
}
