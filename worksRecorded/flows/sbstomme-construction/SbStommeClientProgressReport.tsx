"use client";

import { Download } from "lucide-react";
import { useId, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
	clientProgressHref,
	clientProgressRange,
	clientProgressSelection,
} from "./client-progress-report";
import { inspectionToday } from "./inspection-fields";

export function SbStommeClientProgressReport({
	siteId,
	projectName,
}: {
	siteId: string;
	projectName: string;
}) {
	const dateId = useId();
	const [date, setDate] = useState(inspectionToday);
	const day = clientProgressSelection.safeParse({ mode: "day", date });
	const week = day.success
		? clientProgressRange({ mode: "week", date: day.data.date })
		: null;
	return (
		<section className="space-y-5 px-4 py-6 sm:px-6">
			<header className="border-b pb-5">
				<p className="text-sm text-muted-foreground">{projectName}</p>
				<h1 className="text-2xl font-semibold tracking-tight">
					Klienta izpildes atskaite
				</h1>
			</header>
			<div className="flex flex-wrap items-end gap-3">
				<div className="grid gap-1.5">
					<label className="text-sm font-medium" htmlFor={dateId}>
						Atskaites datums
					</label>
					<Input
						id={dateId}
						type="date"
						value={date}
						onChange={(event) => setDate(event.target.value)}
					/>
				</div>
				{day.success ? (
					<>
						<Button asChild variant="outline">
							<a href={clientProgressHref(siteId, day.data)} download>
								<Download aria-hidden="true" /> Dienas Excel
							</a>
						</Button>
						<Button asChild>
							<a
								href={clientProgressHref(siteId, {
									mode: "week",
									date: day.data.date,
								})}
								download
							>
								<Download aria-hidden="true" /> Nedēļas Excel
							</a>
						</Button>
					</>
				) : (
					<>
						<Button variant="outline" disabled>
							Dienas Excel
						</Button>
						<Button disabled>Nedēļas Excel</Button>
					</>
				)}
			</div>
			{week && (
				<p className="text-sm text-muted-foreground">
					{week.week}. nedēļa ({week.from} līdz {week.through})
				</p>
			)}
			<p className="text-sm text-muted-foreground">
				Cilvēku skaits un darba stundas ir no apstiprinātajiem ierakstiem.
				Pasūtītāju un plānoto maiņu var norādīt Excel failā.
			</p>
		</section>
	);
}
