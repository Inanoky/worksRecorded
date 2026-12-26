import { cn } from "@/lib/utils/utils";
import { statusLabels } from "./approvals";
export function ApprovalStatus({
	status,
}: {
	status: keyof typeof statusLabels;
}) {
	return (
		<span
			className={cn(
				"inline-flex rounded-full px-2.5 py-1 text-xs font-medium",
				{
					approved: "bg-emerald-100 text-emerald-800",
					in_approval: "bg-blue-100 text-blue-800",
					needs_review: "bg-muted text-muted-foreground",
					changes_requested: "bg-amber-100 text-amber-800",
					rejected: "bg-red-100 text-red-800",
				}[status],
			)}
		>
			{statusLabels[status]}
		</span>
	);
}
