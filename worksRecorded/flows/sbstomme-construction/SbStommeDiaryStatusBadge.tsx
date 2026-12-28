import type { ReactNode } from "react";
import { TableCell } from "@/components/ui/table";
import { cn } from "@/lib/utils/utils";

export const sbStommeReviewWidths = { sbStommeStatus: 148, action: 60 };

export function SbStommeDiaryActions({
	asCells,
	compact,
	badge,
	children,
}: {
	asCells?: boolean;
	compact?: boolean;
	badge?: ReactNode;
	children?: ReactNode;
}) {
	if (asCells) {
		return (
			<>
				<TableCell
					className="text-center"
					style={{ width: sbStommeReviewWidths.sbStommeStatus }}
				>
					{badge ?? "—"}
				</TableCell>
				<TableCell
					className="text-center"
					style={{ width: sbStommeReviewWidths.action }}
				>
					{children}
				</TableCell>
			</>
		);
	}
	return (
		<div
			className={
				compact
					? "flex min-w-0 flex-1 items-center justify-end gap-2"
					: "flex flex-col items-center gap-1"
			}
		>
			{badge}
			{children}
		</div>
	);
}

export function SbStommeDiaryStatusBadge({
	status,
	children,
	className,
}: {
	status: "open" | "pending" | "approved" | "resolved";
	children: string;
	className?: string;
}) {
	return (
		<span
			aria-live="polite"
			title={children}
			className={cn(
				"inline-block min-w-0 max-w-full truncate rounded px-1.5 py-0.5 align-middle text-xs font-medium",
				status === "open" || status === "pending"
					? "bg-amber-50 text-amber-900 dark:bg-amber-950 dark:text-amber-200"
					: "bg-emerald-50 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200",
				className,
			)}
		>
			{children}
		</span>
	);
}
