"use client";

import { formatInTimeZone } from "date-fns-tz";
import { usePathname } from "next/navigation";
import { lazy, type ReactNode, Suspense, useContext, useState } from "react";
import {
	useWorkspaceNavigation,
	WorkspaceNavigationContext,
} from "@/components/projects/WorkspaceNavigation";
import { projectIdFromHref } from "@/components/projects/workspace-store";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { inspectionWeek } from "./inspection-fields";
import type { ReportPerson } from "./internal-report-query";
import { SbStommeClientProgressReport } from "./SbStommeClientProgressReport";
import { SbStommeInternalReports } from "./SbStommeInternalReports";

const SbStommeClientWeeklyReport = lazy(() =>
	import("./SbStommeClientWeeklyReport").then(
		({ SbStommeClientWeeklyReport }) => ({
			default: SbStommeClientWeeklyReport,
		}),
	),
);
const SbStommeClientAdditionalReport = lazy(() =>
	import("./SbStommeClientAdditionalReport").then(
		({ SbStommeClientAdditionalReport }) => ({
			default: SbStommeClientAdditionalReport,
		}),
	),
);

export function SbStommeReports({
	siteId,
	projectName,
	initialMonth,
	initialWeek,
	people,
	peopleFailed,
	onRetryPeople,
	loadingShell = false,
}: {
	siteId: string;
	projectName: string;
	initialMonth?: string;
	initialWeek?: string;
	people?: ReportPerson[];
	peopleFailed?: boolean;
	onRetryPeople?: () => void;
	loadingShell?: boolean;
}) {
	const [active, setActive] = useState("internal");
	const [clientOpened, setClientOpened] = useState(false);
	const [progressOpened, setProgressOpened] = useState(false);
	const [additionalOpened, setAdditionalOpened] = useState(false);
	const [month] = useState(
		() =>
			initialMonth ?? formatInTimeZone(new Date(), "Europe/Riga", "yyyy-MM"),
	);
	const [week] = useState(
		() =>
			initialWeek ?? inspectionWeek(undefined).start.toISOString().slice(0, 10),
	);

	return (
		<Tabs
			value={active}
			onValueChange={(value) => {
				setActive(value);
				if (value === "client") setClientOpened(true);
				if (value === "progress") setProgressOpened(true);
				if (value === "additional") setAdditionalOpened(true);
			}}
			className="mx-auto w-full max-w-6xl gap-0"
		>
			<div className="px-4 pt-5 sm:px-6">
				<TabsList
					aria-label="Atskaišu sadaļas"
					className="h-auto max-w-full flex-wrap justify-start gap-0.5"
				>
					<TabsTrigger value="internal" disabled={loadingShell}>
						Iekšējās Excel
					</TabsTrigger>
					<TabsTrigger value="client" disabled={loadingShell}>
						Klienta PDF
					</TabsTrigger>
					<TabsTrigger value="progress" disabled={loadingShell}>
						Izpilde Excel
					</TabsTrigger>
					<TabsTrigger value="additional" disabled={loadingShell}>
						Papildu darbi klientam
					</TabsTrigger>
				</TabsList>
			</div>
			<TabsContent
				value="internal"
				forceMount
				hidden={active !== "internal"}
				className="data-[state=inactive]:hidden"
			>
				<SbStommeInternalReports
					siteId={siteId}
					projectName={projectName}
					initialMonth={month}
					people={people}
					peopleFailed={peopleFailed}
					onRetryPeople={onRetryPeople}
					loadingShell={loadingShell}
				/>
			</TabsContent>
			<TabsContent
				value="client"
				forceMount
				hidden={active !== "client"}
				className="data-[state=inactive]:hidden"
			>
				{clientOpened && (
					<Suspense
						fallback={
							<main className="w-full space-y-5 px-4 py-6 sm:px-6 sm:py-8">
								<header className="border-b pb-5">
									<p className="text-sm text-muted-foreground">{projectName}</p>
									<h1 className="mt-1 text-2xl font-semibold tracking-tight sm:text-3xl">
										Atskaites
									</h1>
								</header>
								<output
									className="sr-only"
									aria-label="Ielādē klienta atskaiti…"
								>
									Ielādē klienta atskaiti…
								</output>
								<div
									aria-hidden="true"
									className="space-y-4 motion-safe:animate-pulse"
								>
									<div className="h-9 w-48 rounded bg-muted" />
									<div className="h-64 rounded-lg border bg-card" />
								</div>
							</main>
						}
					>
						<SbStommeClientWeeklyReport
							siteId={siteId}
							projectName={projectName}
							initialWeek={week}
						/>
					</Suspense>
				)}
			</TabsContent>
			<TabsContent
				value="progress"
				forceMount
				hidden={active !== "progress"}
				className="data-[state=inactive]:hidden"
			>
				{progressOpened && (
					<SbStommeClientProgressReport
						siteId={siteId}
						projectName={projectName}
					/>
				)}
			</TabsContent>
			<TabsContent
				value="additional"
				forceMount
				hidden={active !== "additional"}
				className="data-[state=inactive]:hidden"
			>
				{additionalOpened && (
					<Suspense
						fallback={
							<div className="space-y-4 px-4 py-6 sm:px-6">
								<output className="text-sm text-muted-foreground">
									Ielādē papildu darbu atskaiti…
								</output>
								<div
									aria-hidden="true"
									className="h-64 animate-pulse rounded-lg border bg-muted"
								/>
							</div>
						}
					>
						<SbStommeClientAdditionalReport
							siteId={siteId}
							projectName={projectName}
							initialWeek={week}
							initialMonth={month}
						/>
					</Suspense>
				)}
			</TabsContent>
		</Tabs>
	);
}

export function SbStommeReportsLoading({
	projectName = "",
}: {
	projectName?: string;
}) {
	return <SbStommeReports siteId="" projectName={projectName} loadingShell />;
}

export function SbStommeReportsRouteLoading() {
	const pathname = usePathname();
	const siteId = projectIdFromHref(pathname ?? "");
	const workspace = useWorkspaceNavigation();
	const descriptor = workspace?.store
		.getSnapshot()
		.find((entry) => entry.descriptor.siteId === siteId)?.descriptor;
	return <SbStommeReportsLoading projectName={descriptor?.name} />;
}

export function SbStommeReportsWorkspaceFallback({
	projectName,
	children,
}: {
	projectName: string;
	children: ReactNode;
}) {
	const workspace = useContext(WorkspaceNavigationContext);
	return workspace ? (
		<SbStommeReportsLoading projectName={projectName} />
	) : (
		children
	);
}
