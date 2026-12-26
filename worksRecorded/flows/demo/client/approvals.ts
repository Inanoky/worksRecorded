import {
	isTgemApprovalStepApplicable,
	normalizeTgemApprovalTemplateSteps,
	type TgemApprovalDecision,
	type TgemApprovalTemplateStepInput,
	validateTgemApprovalDecisionComment,
} from "@/lib/tgem-invoice-approval/approval";
import type {
	TgemDashboardApprovalSetup,
	TgemDashboardInvoice,
} from "@/lib/tgem-invoice-approval/dashboard-types";

export const statusLabels = {
	needs_review: "Jāizskata",
	in_approval: "Apstiprināšanā",
	changes_requested: "Jālabo",
	rejected: "Noraidīts",
	approved: "Apstiprināts",
};
type Approval = Pick<
	TgemDashboardInvoice,
	"approvalRound" | "approvalSteps" | "updatedAt"
> & { status: keyof typeof statusLabels };
export type ApprovalState = {
	setup: TgemDashboardApprovalSetup;
	records: Record<string, Approval>;
};

const users = [
	{ id: "ozolu-user", name: "Jānis Ozols", role: "Projekta vadītājs" },
	{ id: "ozolu-accountant", name: "Anna Liepa", role: "Grāmatvedis" },
	{ id: "ozolu-director", name: "Mārtiņš Kalns", role: "Valdes loceklis" },
	{ id: "ozolu-supervisor", name: "Andris Eglītis", role: "Darba vadītājs" },
];

export { users as approvalPeople };

function template(steps: TgemApprovalTemplateStepInput[], revision: number) {
	const normalized = normalizeTgemApprovalTemplateSteps(steps, {
		requireRole: true,
	});
	return {
		id: "ozolu-route",
		revision,
		currency: "EUR",
		steps: normalized.map((step, i) => ({
			id: `route-${revision}-${i}`,
			stepOrder: i + 1,
			approverUserId: step.approverUserId,
			roleKey: step.roleKey,
			role: step.roleLabel,
			minimumInvoiceTotal: step.minimumInvoiceTotal,
		})),
	};
}

export function initialApprovals(): ApprovalState {
	return {
		records: {},
		setup: {
			canManageWorkflow: true,
			canManageWorkflowManagers: true,
			workflowManagerUserIds: [],
			ownerUserId: users[0].id,
			users,
			template: template(
				[
					{
						approverUserId: users[0].id,
						roleKey: "project_review",
						roleLabel: users[0].role,
					},
					{
						approverUserId: users[1].id,
						roleKey: "financial_review",
						roleLabel: users[1].role,
					},
					{
						approverUserId: users[2].id,
						roleKey: "senior_approval",
						roleLabel: users[2].role,
					},
				],
				1,
			),
		},
	};
}
export function configure(
	state: ApprovalState,
	steps: TgemApprovalTemplateStepInput[],
) {
	if (steps.some((s) => !users.some((u) => u.id === s.approverUserId)))
		throw new Error("Izvēlieties apstiprinātāju katrā solī.");
	try {
		state.setup.template = template(
			steps,
			(state.setup.template?.revision ?? 0) + 1,
		);
	} catch {
		throw new Error(
			"Pārbaudiet secību. Izvēlieties dažādus apstiprinātājus un pārbaudiet norādītās summas.",
		);
	}
}

export function review(state: ApprovalState, id: string): Approval {
	return (
		state.records[id] ?? {
			approvalRound: 0,
			approvalSteps: [],
			status: "needs_review",
			updatedAt: "",
		}
	);
}

export type ApprovalAction = { invoiceCaseId: string } & (
	| { decision: "submit" }
	| { decision: TgemApprovalDecision; comment?: string }
	| { decision: "reset"; expectedUpdatedAt: string }
);
export function processApproval(
	state: ApprovalState,
	action: ApprovalAction,
	cents?: number,
) {
	const invoice = review(state, action.invoiceCaseId);
	const now = new Date().toISOString();
	const route = state.setup.template;
	const current = invoice.approvalSteps.filter(
		(s) => s.approvalRound === invoice.approvalRound,
	);
	const cancelPending = () => {
		for (const step of current)
			if (step.status === "current" || step.status === "waiting")
				step.status = "cancelled";
	};
	if (action.decision === "submit") {
		if (
			!route?.steps.length ||
			!["needs_review", "changes_requested"].includes(invoice.status)
		)
			throw new Error("Rēķinu nevar iesniegt apstiprināšanai.");
		const applicable = route.steps.filter((step) =>
			isTgemApprovalStepApplicable({
				minimumInvoiceTotal: step.minimumInvoiceTotal,
				invoiceCurrency: "EUR",
				workflowCurrency: route.currency,
				invoiceTotal: cents == null ? null : (cents / 100).toFixed(2),
			}),
		);
		if (!applicable.length)
			throw Error("Šai summai nav piemērota apstiprināšanas soļa.");
		invoice.approvalRound++;
		invoice.status = "in_approval";
		for (const [index, step] of applicable.entries()) {
			invoice.approvalSteps.push({
				...step,
				id: `${invoice.approvalRound}-${step.id}`,
				approvalRound: invoice.approvalRound,
				approverName:
					state.setup.users.find((u) => u.id === step.approverUserId)?.name ??
					null,
				templateRevision: route.revision,
				thresholdCurrency: step.minimumInvoiceTotal ? route.currency : null,
				status: index === 0 ? "current" : "waiting",
				comment: null,
				decidedAt: null,
			});
		}
	} else if (action.decision === "reset") {
		if (
			!invoice.approvalRound ||
			invoice.status === "approved" ||
			action.expectedUpdatedAt !== invoice.updatedAt
		)
			throw new Error("Plūsmu nevar atiestatīt.");
		cancelPending();
		invoice.status = "needs_review";
	} else {
		const step = current.find((s) => s.status === "current");
		if (!step || invoice.status !== "in_approval")
			throw new Error("Nav aktīva apstiprināšanas soļa.");
		try {
			step.comment = validateTgemApprovalDecisionComment(
				action.decision,
				action.comment,
			);
		} catch {
			throw new Error("Norādiet labojumu vai noraidīšanas iemeslu.");
		}
		step.decidedAt = now;
		if (action.decision === "approve") {
			step.status = "approved";
			const next = current.find((s) => s.status === "waiting");
			if (next) next.status = "current";
			else invoice.status = "approved";
		} else {
			invoice.status =
				action.decision === "reject" ? "rejected" : "changes_requested";
			step.status = invoice.status;
			cancelPending();
		}
	}
	invoice.updatedAt = now;
	state.records[action.invoiceCaseId] = invoice;
}
