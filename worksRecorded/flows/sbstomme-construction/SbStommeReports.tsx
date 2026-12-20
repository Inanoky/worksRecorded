"use client";

import { useState } from "react";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import type { ReportPerson } from "./internal-report-query";
import { SbStommeClientWeeklyReport } from "./SbStommeClientWeeklyReport";
import { SbStommeInternalReports } from "./SbStommeInternalReports";

export function SbStommeReports({
	siteId,
	projectName,
	initialMonth,
	initialWeek,
	people,
}: {
	siteId: string;
	projectName: string;
	initialMonth: string;
	initialWeek: string;
	people: ReportPerson[];
}) {
	const [active, setActive] = useState("internal");
	const [clientOpened, setClientOpened] = useState(false);

	return (
		<Tabs
			value={active}
			onValueChange={(value) => {
				setActive(value);
				if (value === "client") setClientOpened(true);
			}}
			className="mx-auto w-full max-w-6xl gap-0"
		>
			<div className="px-4 pt-5 sm:px-6">
				<TabsList aria-label="Atskaišu sadaļas">
					<TabsTrigger value="internal">Iekšējās Excel</TabsTrigger>
					<TabsTrigger value="client">Klienta PDF</TabsTrigger>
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
					initialMonth={initialMonth}
					people={people}
				/>
			</TabsContent>
			<TabsContent
				value="client"
				forceMount
				hidden={active !== "client"}
				className="data-[state=inactive]:hidden"
			>
				{clientOpened && (
					<SbStommeClientWeeklyReport
						siteId={siteId}
						projectName={projectName}
						initialWeek={initialWeek}
					/>
				)}
			</TabsContent>
		</Tabs>
	);
}
