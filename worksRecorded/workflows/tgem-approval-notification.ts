import { createHook, sleep } from "workflow";
import { processTgemApprovalNotification } from "@/lib/tgem-invoice-approval/approval-notifications";

export async function deliverTgemApprovalNotificationStep(
	notificationId: string,
) {
	"use step";
	return processTgemApprovalNotification(notificationId);
}

deliverTgemApprovalNotificationStep.maxRetries = 4;

export async function sendTgemApprovalNotificationWorkflow(
	notificationId: string,
) {
	"use workflow";
	using ownership = createHook({
		token: `tgem-approval-email:${notificationId}`,
	});
	const conflict = await ownership.getConflict();
	if (conflict) return { status: "duplicate", ownerRunId: conflict.runId };
	while (true) {
		const result = await deliverTgemApprovalNotificationStep(notificationId);
		if (result.status !== "waiting") return result;
		await sleep(new Date(result.wakeAt));
	}
}
