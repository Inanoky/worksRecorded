"use client";

import { Download, Loader2 } from "lucide-react";
import { lazy, Suspense, useState } from "react";
import { Button } from "@/components/ui/button";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogHeader,
	DialogTitle,
	DialogTrigger,
} from "@/components/ui/dialog";
import { getSiteDiaryListMessages } from "@/lib/dashboard-i18n";
import type { ManagerRole } from "./permissions";

const InternalReportBuilder = lazy(() =>
	import("./SbStommeInternalReportBuilder").then(
		({ SbStommeInternalReportBuilder }) => ({
			default: SbStommeInternalReportBuilder,
		}),
	),
);

export function SbStommeDiaryExcelAction({
	siteId,
	managerRole,
	language,
	onExportFiltered,
	exportingFiltered,
	onRestoreFocus,
}: {
	siteId: string;
	managerRole?: ManagerRole;
	language: "lv" | "en";
	onExportFiltered: () => void;
	exportingFiltered: boolean;
	onRestoreFocus?: () => void;
}) {
	const [open, setOpen] = useState(false);
	return (
		<Dialog open={open} onOpenChange={setOpen}>
			<DialogTrigger asChild>
				<Button type="button" variant="outline">
					<Download aria-hidden="true" />
					{getSiteDiaryListMessages(language).exportToExcel}
				</Button>
			</DialogTrigger>
			{open && (
				<DialogContent
					className="flex max-h-[90dvh] flex-col gap-0 p-0 sm:max-w-4xl"
					onCloseAutoFocus={(event) => {
						if (!onRestoreFocus) return;
						event.preventDefault();
						onRestoreFocus();
					}}
				>
					<DialogHeader className="shrink-0 border-b px-4 py-4 pr-12 text-left sm:pl-6">
						<DialogTitle>Iekšējās Excel atskaites</DialogTitle>
					</DialogHeader>
					<Suspense
						fallback={
							<output className="block p-4 text-sm text-muted-foreground">
								Ielādē Excel atskaiti…
							</output>
						}
					>
						<InternalReportBuilder
							siteId={siteId}
							managerRole={managerRole}
							filteredExport={
								<Button
									type="button"
									variant="outline"
									onClick={onExportFiltered}
									disabled={exportingFiltered}
								>
									{exportingFiltered && (
										<Loader2 aria-hidden="true" className="animate-spin" />
									)}
									Eksportēt atlasītos ierakstus
								</Button>
							}
						/>
					</Suspense>
				</DialogContent>
			)}
		</Dialog>
	);
}
