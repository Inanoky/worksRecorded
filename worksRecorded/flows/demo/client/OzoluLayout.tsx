"use client";

import {
	type LucideIcon,
	Menu,
	PanelLeftClose,
	PanelLeftOpen,
} from "lucide-react";
import { type ReactNode, useState } from "react";
import { FimaSuiteLogo } from "@/components/sitediary/FimaSuiteLogo";
import { Button } from "@/components/ui/button";
import {
	Dialog,
	DialogContent,
	DialogTitle,
	DialogTrigger,
} from "@/components/ui/dialog";
import { cn } from "@/lib/utils/utils";
import { navigate, useView, type ViewName } from "./navigation";

type ProjectTab = { view: ViewName; label: string; Icon: LucideIcon };

export function OzoluLayout({
	children,
	title,
	tabs,
}: {
	children: ReactNode;
	title: string;
	tabs: readonly ProjectTab[];
}) {
	const active = useView();
	const [collapsed, setCollapsed] = useState(false);
	const [mobileOpen, setMobileOpen] = useState(false);
	const diary = active === "bis" || active === "diary";

	function navigation(compact: boolean, mobile = false) {
		return (
			<nav
				aria-label="Projekta sadaļas"
				className="flex h-full flex-col gap-1 overflow-y-auto p-2"
			>
				<div
					className={cn(
						"mb-2 flex min-h-14 items-center justify-between border-b",
						compact ? "justify-center" : "px-2",
					)}
				>
					<a
						href="/dashboard"
						aria-label="WorksRecorded"
						className={
							compact ? "sr-only focus:not-sr-only" : "[&>span>span]:text-xl"
						}
						onClick={(event) => {
							if (window.history.state?.ozoluFrom) {
								event.preventDefault();
								window.history.back();
							}
						}}
					>
						{compact ? "WR" : <FimaSuiteLogo enabled={false} />}
					</a>
					{!mobile && (
						<Button
							variant="ghost"
							size="icon"
							aria-label={compact ? "Izvērst izvēlni" : "Sakļaut izvēlni"}
							aria-expanded={!compact}
							onClick={() => setCollapsed(!compact)}
						>
							{compact ? <PanelLeftOpen /> : <PanelLeftClose />}
						</Button>
					)}
				</div>
				{!compact && (
					<div className="px-3 py-2 text-sm font-semibold">{title}</div>
				)}
				{tabs.map(({ view, label, Icon }) => (
					<a
						key={view}
						href={`/demo#${view}`}
						aria-current={active === view ? "page" : undefined}
						title={label}
						aria-label={label}
						className={cn(
							"flex min-h-10 shrink-0 items-center gap-3 rounded-md px-3 text-sm text-muted-foreground hover:bg-muted hover:text-foreground",
							compact && "justify-center px-0",
							String(view) === "settings" && "mt-auto",
							active === view &&
								"bg-emerald-600/10 font-medium text-emerald-700 hover:bg-emerald-600/15 dark:text-emerald-400",
						)}
						onClick={(event) => {
							if (
								event.button !== 0 ||
								event.metaKey ||
								event.ctrlKey ||
								event.shiftKey ||
								event.altKey
							)
								return;
							event.preventDefault();
							setMobileOpen(false);
							if (view !== active) navigate(view);
						}}
					>
						<Icon className="size-4 shrink-0" aria-hidden="true" />
						{!compact && (view === "hours" ? "Darba laiks" : label)}
					</a>
				))}
			</nav>
		);
	}

	return (
		<div className="flex min-h-dvh min-w-0 flex-col items-stretch lg:flex-row lg:items-start">
			<aside
				className={cn(
					"sticky top-0 hidden h-dvh shrink-0 border-r bg-muted/30 lg:block",
					collapsed ? "w-16" : "w-60",
				)}
			>
				{navigation(collapsed)}
			</aside>
			<div className="flex items-center gap-2 border-b px-2 py-1 lg:hidden">
				<Dialog open={mobileOpen} onOpenChange={setMobileOpen}>
					<DialogTrigger asChild>
						<Button
							variant="ghost"
							size="icon"
							aria-label="Atvērt projekta izvēlni"
						>
							<Menu />
						</Button>
					</DialogTrigger>
					{mobileOpen && (
						<DialogContent
							aria-describedby={undefined}
							className="top-0 left-0 flex h-dvh w-72 translate-x-0 translate-y-0 flex-col gap-0 rounded-none p-0"
						>
							<DialogTitle className="sr-only">Projekta sadaļas</DialogTitle>
							{navigation(false, true)}
						</DialogContent>
					)}
				</Dialog>
				<span className="truncate text-sm font-medium">{title}</span>
			</div>
			<main className={cn("min-w-0 flex-1", !diary && "px-4 py-6")}>
				{children}
			</main>
		</div>
	);
}
