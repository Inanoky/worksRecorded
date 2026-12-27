import { cn } from "@/lib/utils/utils";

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
			className={cn(
				"inline-block rounded px-1.5 py-0.5 text-xs font-medium",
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
