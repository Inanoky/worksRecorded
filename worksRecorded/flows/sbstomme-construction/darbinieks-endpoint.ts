import "server-only";
import { prisma } from "@/lib/utils/db";
import {
	listSbStommeWorkerProjects,
	type SbStommeWorkerProject,
} from "./access";
import { legacyItems, localItem } from "./darbinieks-navigation";
import { darbinieksReport, darbinieksReports } from "./darbinieks-reports";
import {
	darbinieksConfig,
	isSbStommeSession,
	legacyDarbinieksId,
	managerTokenPrefix,
	previousDarbinieksId,
	publishedDarbinieksId,
	toolsDarbinieksId,
	unifiedDarbinieksId,
	webMoveDarbinieksId,
} from "./darbinieks-session";
import { deviationText } from "./deviation-copy";
import { exchangeDeviation } from "./deviation-report";
import {
	type FlowPayload,
	type FlowResult,
	handleSbStommeFlowEnvelope,
} from "./flow-envelope";
import { inspectionText } from "./inspection-copy";
import {
	darbinieksInspectionProblemOptions,
	inspectionNoDefectsOption,
} from "./inspection-fields";
import { exchangeInspection } from "./inspection-flow";
import { issueInspectionSession } from "./inspection-session";
import { exchangeManagerTools, toolMenu } from "./tool-inventory/manager-endpoint";
import {
	type WorkerLanguage,
	workerLanguage,
	workerText,
} from "./whatsapp-language";
import { exchangeWorkForm, renderProjectChoice } from "./work-form-endpoint";
import { managerReportProjects } from "./work-form-report";
import {
	issueWorkFormToken,
	readWorkFormToken,
	verifyWorkFormToken,
} from "./work-form-token";
import type { MenuScope } from "./worker-report-menu";

type Config = NonNullable<ReturnType<typeof darbinieksConfig>>;
type Session = NonNullable<ReturnType<typeof readWorkFormToken>>;
type Edit = {
	project: SbStommeWorkerProject;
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
		screens: [
			"INSPECTION_PROJECT",
			"INSPECTION_FORM",
			"INSPECTION_REVIEW",
			"INSPECTION_DEFECT_PHOTOS",
			"INSPECTION_DEFECT_REVIEW",
		],
		exchange: (payload: FlowPayload, config: Config) =>
			exchangeInspection(payload, config, darbinieksInspectionProblemOptions),
	},
};
type Branch = keyof typeof branches;

function rejected(
	language: WorkerLanguage,
	message = workerText(language, "reopenMenu"),
) {
	return { status: 427, body: JSON.stringify({ error_msg: message }) };
}

function branchContext(root: Session, config: Config, branch: Branch) {
	return {
		...config,
		flowId: `${config.flowId}.${root.nonce}.${branch}`,
		tokenPrefix: "sbstomme-branch.",
	};
}

function branchToken(
	root: Session,
	config: Config,
	branch: Branch,
	edit?: Edit,
) {
	const { organizationId, workerId } = root;
	const language = workerLanguage(root.language);
	const context = branchContext(root, config, branch);
	if (branch === "inspection") {
		return issueInspectionSession(
			{
				organizationId,
				principal: { kind: root.principalKind ?? "worker", id: workerId },
				language,
				siteId: null,
			},
			context,
		);
	}
	const actor = {
		organizationId,
		workerId,
		language,
		principalKind: root.principalKind,
	};
	return issueWorkFormToken(
		edit
			? {
					...actor,
					language: edit.project.language,
					siteId: edit.project.id,
					edit: edit.edit,
				}
			: { ...actor, siteId: null },
		context,
	);
}

function workFeedback(data: Record<string, unknown>, language: WorkerLanguage) {
	const { error_message, ...fields } = data;
	return {
		...fields,
		feedback_text:
			typeof error_message === "string" && error_message.trim()
				? error_message
				: workerText(language, "actionFailed"),
	};
}

function inspectionOutcomeData(
	data: Record<string, unknown>,
	language: WorkerLanguage,
	outcome: "pending" | "none" | "defects",
) {
	const projectOptions = Array.isArray(data.problem_options)
		? data.problem_options
		: [];
	const init = data.init_values;
	const { problems, ...initValues } =
		init && typeof init === "object" ? (init as Record<string, unknown>) : {};
	return {
		...data,
		problem_options: projectOptions.filter(({ id }) => id !== "none"),
		defect_label: inspectionText(language, "defectTypes"),
		outcome_options: [
			inspectionNoDefectsOption(language),
			{
				id: "defects",
				title: inspectionText(language, "hasDefects"),
			},
		],
		init_values: {
			...initValues,
			...(outcome === "pending" ? {} : { inspection_outcome: outcome }),
			...(outcome === "defects" && Array.isArray(problems) ? { problems } : {}),
		},
	};
}

async function exchangeBranch(
	root: Session,
	config: Config,
	branch: Branch,
	payload?: FlowPayload,
	edit?: Edit,
): Promise<FlowResult> {
	const language = workerLanguage(root.language);
	if (branch !== "work" && root.principalKind !== "user")
		return rejected(language);
	const token = payload
		? payload.data?.branch_token
		: branchToken(root, config, branch, edit);
	if (typeof token !== "string") return rejected(language);
	const outcome =
		branch === "inspection" ? payload?.data?.inspection_outcome : undefined;
	const screen = payload?.screen;
	const startsDefectPhotos =
		outcome === "defects" && screen === "INSPECTION_FORM";
	const fromDefectPhotos = screen === "INSPECTION_DEFECT_PHOTOS";
	const fromDefectReview = screen === "INSPECTION_DEFECT_REVIEW";
	if ((fromDefectPhotos || fromDefectReview) && outcome !== "defects") {
		return rejected(language);
	}
	const input = payload?.data;
	const problems = input?.problems;
	const dataWithOutcome =
		outcome === "none"
			? { ...input, problems: ["none"] }
			: outcome === "defects"
				? {
						...input,
						problems: Array.isArray(problems)
							? problems.filter((problem) => problem !== "none")
							: [],
						...(startsDefectPhotos ? { photos: [] } : {}),
					}
				: input;
	const context = branchContext(root, config, branch);
	const result: FlowResult = await branches[branch].exchange(
		{
			...(payload ?? { action: "INIT" }),
			screen: fromDefectPhotos
				? "INSPECTION_FORM"
				: fromDefectReview
					? "INSPECTION_REVIEW"
					: screen,
			data: dataWithOutcome,
			flow_token: token,
		},
		context,
	);
	// Only a successful transition from a project picker to a new report changes the default.
	if (
		root.principalKind === "user" &&
		payload?.action === "data_exchange" &&
		typeof input?.project_id === "string" &&
		!("status" in result) &&
		((screen === "PROJECT_SELECT" &&
			result.screen === "WORK_REPORT" &&
			verifyWorkFormToken(token, context)?.siteId === null) ||
			(screen === "DEVIATION_PROJECT" && result.screen === "DEVIATION_FORM") ||
			(screen === "INSPECTION_PROJECT" && result.screen === "INSPECTION_FORM"))
	) {
		const siteId = input.project_id;
		await prisma.user.updateMany({
			where: {
				id: root.workerId,
				organizationId: root.organizationId,
				status: "active",
				OR: [
					{ lastSelectedSiteIdforWhatsapp: null },
					{ lastSelectedSiteIdforWhatsapp: { not: siteId } },
				],
			},
			data: { lastSelectedSiteIdforWhatsapp: siteId },
		});
	}
	if (
		(startsDefectPhotos || fromDefectPhotos) &&
		!("status" in result) &&
		result.screen === "INSPECTION_FORM"
	) {
		const errors = result.data.field_errors;
		const photoError = result.data.photo_error;
		if (
			errors &&
			typeof errors === "object" &&
			Object.keys(errors).length === 1 &&
			"photos" in errors &&
			typeof photoError === "string"
		) {
			return {
				screen: "INSPECTION_DEFECT_PHOTOS",
				data: {
					title: inspectionText(language, "defectPhoto"),
					message: photoError,
					review_label: inspectionText(language, "review"),
					project_token: result.data.project_token,
					branch_token: token,
				},
			};
		}
		if (fromDefectPhotos) return rejected(language);
	}
	if (
		"status" in result ||
		!result.screen ||
		!branches[branch].screens.includes(result.screen)
	)
		return result;
	const data =
		branch === "work"
			? workFeedback(result.data, language)
			: result.screen === "INSPECTION_FORM" &&
					(outcome === "pending" || outcome === "none" || outcome === "defects")
				? inspectionOutcomeData(result.data, language, outcome)
				: result.data;
	return {
		screen:
			(fromDefectPhotos || fromDefectReview) &&
			result.screen === "INSPECTION_REVIEW"
				? "INSPECTION_DEFECT_REVIEW"
				: result.screen,
		data: { ...data, branch_token: token },
	};
}

async function menu(root: Session, config: Config, scope: MenuScope) {
	const { language, projects } = scope;
	const manager = root.principalKind === "user";
	const reports = await darbinieksReports(scope);
	const work = renderProjectChoice(projects, language);
	const choices = [
		localItem(
			"new",
			{ title: workerText(language, "submitWork") },
			{
				screen: work.screen,
				data: {
					...workFeedback(work.data, language),
					branch_token: branchToken(root, config, "work"),
				},
			},
		),
		localItem("list", { title: workerText(language, "myReports") }, reports),
	];
	if (manager) {
		choices.push(
			localItem(
				"deviation",
				{ title: deviationText(language, "title") },
				{
					screen: "DEVIATION_PROJECT",
					data: {
						title: deviationText(language, "choose"),
						project_label: deviationText(language, "project"),
						next_label: deviationText(language, "next"),
						projects: work.data.projects,
						init_values: work.data.init_values,
						branch_token: branchToken(root, config, "deviation"),
					},
				},
			),
		);
		choices.push(
			localItem(
				"inspection",
				{ title: inspectionText(language, "title") },
				{
					screen: "INSPECTION_PROJECT",
					data: {
						title: inspectionText(language, "project"),
						next_label: inspectionText(language, "next"),
						projects: work.data.projects,
						init_values: work.data.init_values,
						branch_token: branchToken(root, config, "inspection"),
					},
				},
			),
		);
		choices.push(
			localItem("tools", { title: "Instrumenti" }, toolMenu(config.flowId)),
		);
	}
	return {
		screen: "DARBINIEKS",
		data: {
			title: workerText(language, "workTracking"),
			items: legacyItems(choices),
			choices,
		},
	};
}

async function reportPage(scope: MenuScope, before?: number) {
	const page = await darbinieksReports(scope, before);
	if (!("records" in page.data)) return page;
	return {
		screen: page.screen,
		data: { ...page.data, items: legacyItems(page.data.records) },
	};
}

export async function exchangeDarbinieks(
	payload: FlowPayload,
): Promise<FlowResult> {
	if (payload.action === "ping") return { data: { status: "active" } };
	if (typeof payload.data?.error === "string")
		return { data: { acknowledged: true } };
	let config = darbinieksConfig();
	if (!config) return { status: 503, body: "" };
	const token = payload.flow_token ?? "";
	const manager = token.startsWith(managerTokenPrefix);
	if (manager) config = { ...config, tokenPrefix: managerTokenPrefix };
	let root = readWorkFormToken(token, config);
	if (!root && config.flowId === publishedDarbinieksId) {
		for (const flowId of [
			webMoveDarbinieksId,
			unifiedDarbinieksId,
			toolsDarbinieksId,
			previousDarbinieksId,
			legacyDarbinieksId,
		]) {
			config = {
				...config,
				flowId,
				mode: flowId === legacyDarbinieksId ? "draft" : "published",
			};
			root = readWorkFormToken(token, config);
			if (root) break;
		}
	}
	if (
		!root ||
		!isSbStommeSession(root) ||
		root.edit ||
		(manager ? !root.siteId : root.siteId !== null || root.principalKind)
	)
		return rejected(
			workerLanguage(verifyWorkFormToken(token, config)?.language),
		);
	const { organizationId, workerId } = root;
	const language = workerLanguage(root.language);
	const { action, screen, data } = payload;
	if (
		manager &&
		(!root.principalKind ||
			(action === "data_exchange" && screen?.startsWith("TOOL_")))
	)
		return (
			(await exchangeManagerTools(payload, root, config)) ?? rejected(language)
		);
	if (action === "data_exchange" && screen) {
		const branch = (Object.keys(branches) as Branch[]).find((key) =>
			branches[key].screens.includes(screen),
		);
		if (branch) return exchangeBranch(root, config, branch, payload);
	}

	const projects = manager
		? await managerReportProjects(prisma, { ...root, siteId: null })
		: await listSbStommeWorkerProjects(prisma, organizationId, workerId);
	if (!projects.length)
		return rejected(language, workerText(language, "noAvailableProjects"));
	const scope = {
		organizationId,
		workerId,
		projects,
		language,
		principalKind: root.principalKind,
	};
	if (action === "INIT" || action === "BACK") return menu(root, config, scope);
	if (action !== "data_exchange" || typeof data?.choice !== "string")
		return rejected(language);

	const choice = data.choice;
	if (manager && screen === "DARBINIEKS" && choice === "tools")
		return toolMenu(config.flowId);
	if (screen?.startsWith("TOOL_") || choice === "tools")
		return rejected(language);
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
		return reportPage(scope);
	const match = /^(before|view|edit):([1-9]\d{0,9})$/.exec(choice);
	if (!match || Number(match[2]) > 2_147_483_647) return rejected(language);
	const number = Number(match[2]);
	if (screen === "MY_REPORTS" && match[1] === "before")
		return reportPage(scope, number);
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
