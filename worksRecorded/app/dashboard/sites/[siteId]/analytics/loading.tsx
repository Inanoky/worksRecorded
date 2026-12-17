"use client";

import { Loader2 } from "lucide-react";
import { useProjectPreparationManaged } from "@/components/providers/ProjectLoadingProgressProvider";
import { Card, CardContent } from "@/components/ui/card";
import { SbStommeRouteLoading } from "@/flows/sbstomme-construction/SbStommeLoading";

export default function AnalyticsLoading() {
	const managed = useProjectPreparationManaged();
	if (managed) return null;
	return (
		<SbStommeRouteLoading>
			<div className="space-y-4">
				<div className="h-8 w-48 animate-pulse rounded-md bg-muted" />
				<div className="h-4 w-full max-w-2xl animate-pulse rounded-md bg-muted" />
				<Card>
					<CardContent className="flex min-h-56 items-center justify-center p-6 text-muted-foreground">
						<Loader2 className="mr-2 size-5 animate-spin" />
						Analytics
					</CardContent>
				</Card>
			</div>
		</SbStommeRouteLoading>
	);
}
