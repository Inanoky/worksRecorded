import "server-only";
import { prisma } from "@/lib/utils/db";
import {
	type ApprovedWorkerProject,
	listApprovedSbStommeWorkerProjects,
} from "./access";
import { darbinieksReport, darbinieksReports } from "./darbinieks-reports";
import { darbinieksConfig, isDarbinieksWorker } from "./darbinieks-session";
import { deviationText } from "./deviation-copy";
import { getDeviationFormConfig } from "./deviation-form-config";
import { exchangeDeviation } from "./deviation-report";
import {
	type FlowPayload,
	type FlowResult,
	handleSbStommeFlowEnvelope,
} from "./flow-envelope";
import { listInspectionProjects } from "./inspection-access";
import { inspectionText } from "./inspection-copy";
import { exchangeInspection } from "./inspection-flow";
import {
	getInspectionFormConfig,
	issueInspectionSession,
} from "./inspection-session";
import {
	type WorkerLanguage,
	workerLanguage,
	workerText,
} from "./whatsapp-language";
import { exchangeWorkForm } from "./work-form-endpoint";
import {
	issueWorkFormToken,
	readWorkFormToken,
	verifyWorkFormToken,
} from "./work-form-token";

type Config = NonNullable<ReturnType<typeof darbinieksConfig>>;
type Session = NonNullable<ReturnType<typeof readWorkFormToken>>;
type Edit = {
	project: ApprovedWorkerProject;
	edit: { id: string; revision: string };
};

const branches = {
	work: {
		screens: ["PROJECT_SELECT", "WORK_REPORT", "REPORT_PREVIEW"],
		exchange: exchangeWorkForm,
	},
	deviation: {
		screens: ["DEVIATION_PROJECT", "DEVIATION_FORM", "DEVIATION_REVIEW"],
		exchange: exchangeDeviation,
	},
	inspection: {
		screens: ["INSPECTION_PROJECT", "INSPECTION_FORM", "INSPECTION_REVIEW"],
		exchange: exchangeInspection,
	},
};
type Branch = keyof typeof branches;

function rejected(
	language: WorkerLanguage,
	message = workerText(language, "reopenMenu"),
) {
	return { status: 427, body: JSON.stringify({ error_msg: message }) };
}

async function exchangeBranch(
	root: Session,
	config: Config,
	branch: Branch,
	payload?: FlowPayload,
	edit?: Edit,
): Promise<FlowResult> {
	const { organizationId, workerId } = root;
	const language = workerLanguage(root.language);
	if (
		(branch === "deviation" && !getDeviationFormConfig()) ||
		(branch === "inspection" && !getInspectionFormConfig())
	)
		return rejected(language);

	const context = {
		...config,
		flowId: `${config.flowId}.${root.nonce}.${branch}`,
		tokenPrefix: "sbstomme-branch.",
	};
	let token = payload?.data?.branch_token;
	if (!payload) {
		const worker = { organizationId, workerId, language };
		token =
			branch === "inspection"
				? issueInspectionSession(
						{
							organizationId,
							principal: { kind: "worker", id: workerId },
							language,
							siteId: null,
						},
						context,
					)
				: issueWorkFormToken(
						edit
							? {
									...worker,
									language: edit.project.language,
									siteId: edit.project.id,
									edit: edit.edit,
								}
							: { ...worker, siteId: null },
						context,
					);
	}
	if (typeof token !== "string") return rejected(language);
	const result: FlowResult = await branches[branch].exchange(
		{
			...(payload ?? { action: "INIT" }),
			flow_token: token,
		},
		context,
	);
	if (
		"status" in result ||
		!result.screen ||
		!branches[branch].screens.includes(result.screen)
	)
		return result;
	return {
		screen: result.screen,
		data: { ...result.data, branch_token: token },
	};
}

async function menu(root: Session, language: WorkerLanguage) {
	const inspect =
		getInspectionFormConfig() &&
		(await listInspectionProjects(prisma, root.organizationId, root.workerId))
			.length > 0;
	const item = (id: string, title: string) => ({
		id,
		"main-content": { title },
	});
	return {
		screen: "DARBINIEKS",
		data: {
			title: workerText(language, "workerMenu"),
			items: [
				item("new", workerText(language, "submitWork")),
				item("list", workerText(language, "myReports")),
				...(getDeviationFormConfig()
					? [item("deviation", deviationText(language, "title"))]
					: []),
				...(inspect
					? [item("inspection", inspectionText(language, "title"))]
					: []),
			],
		},
	};
}

async function exchangeDarbinieks(payload: FlowPayload): Promise<FlowResult> {
	if (payload.action === "ping") return { data: { status: "active" } };
	if (typeof payload.data?.error === "string")
		return { data: { acknowledged: true } };
	const config = darbinieksConfig();
	if (!config) return { status: 503, body: "" };
	const token = payload.flow_token ?? "";
	const root = readWorkFormToken(token, config);
	if (!root || root.siteId !== null || !isDarbinieksWorker(root))
		return rejected(
			workerLanguage(verifyWorkFormToken(token, config)?.language),
		);
	const { organizationId, workerId } = root;
	const language = workerLanguage(root.language);
	const { action, screen, data } = payload;
	if (action === "data_exchange" && screen) {
		const branch = (Object.keys(branches) as Branch[]).find((key) =>
			branches[key].screens.includes(screen),
		);
		if (branch) return exchangeBranch(root, config, branch, payload);
	}

	const projects = await listApprovedSbStommeWorkerProjects(
		prisma,
		organizationId,
		workerId,
	);
	if (!projects.length)
		return rejected(language, workerText(language, "noApprovedProjects"));
	if (action === "INIT" || action === "BACK") return menu(root, language);
	if (action !== "data_exchange" || typeof data?.choice !== "string")
		return rejected(language);

	const scope = { organizationId, workerId, projects, language };
	const choice = data.choice;
	if (
		screen === "DARBINIEKS" &&
		(choice === "deviation" || choice === "inspection")
	)
		return exchangeBranch(root, config, choice);
	if (
		(screen === "DARBINIEKS" || screen === "REPORT_DETAILS") &&
		choice === "new"
	)
		return exchangeBranch(root, config, "work");
	if ((screen === "DARBINIEKS" || screen === "MY_REPORTS") && choice === "list")
		return darbinieksReports(scope);
	const match = /^(before|view|edit):([1-9]\d{0,9})$/.exec(choice);
	if (!match || Number(match[2]) > 2_147_483_647) return rejected(language);
	const number = Number(match[2]);
	if (screen === "MY_REPORTS" && match[1] === "before")
		return darbinieksReports(scope, number);
	if (
		(screen === "MY_REPORTS" && match[1] === "view") ||
		(screen === "REPORT_DETAILS" && match[1] === "edit")
	) {
		const result = await darbinieksReport(
			scope,
			number,
			match[1],
			data.revision,
		);
		return "edit" in result
			? exchangeBranch(root, config, "work", undefined, result)
			: result;
	}
	return rejected(language);
}

export function handleDarbinieksEnvelope(
	body: Buffer,
	signature: string | null,
) {
	return handleSbStommeFlowEnvelope(
		body,
		signature,
		exchangeDarbinieks,
		() => ({ status: 503, body: "" }),
	);
}
