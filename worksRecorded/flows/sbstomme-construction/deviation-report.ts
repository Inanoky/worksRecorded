import "server-only";
import { createHmac } from "node:crypto";
import type { Prisma } from "@prisma/client";
import { z } from "zod";
import { prisma } from "@/lib/utils/db";
import { hasValidMetaSignature } from "@/lib/utils/whatsapp-helpers/meta/flow-crypto";
import { approvedActor, listApprovedSbStommeWorkerProjects } from "./access";
import {
	deviationNumber,
	deviationText,
	deviationTimeZone,
} from "./deviation-copy";
import { getDeviationFormConfig } from "./deviation-form-config";
import {
	type FlowPayload,
	type FlowResult,
	handleSbStommeFlowEnvelope,
} from "./flow-envelope";
import {
	type WorkerLanguage,
	workerLanguage,
	workerLocale,
} from "./whatsapp-language";
import { shortenOptionText } from "./work-form";
import {
	deleteWorkFormPhotos,
	type StoredWorkFormPhoto,
	uploadWorkFormPhotos,
} from "./work-form-photos";
import {
	getSelectedWorkFormSession,
	readWorkFormToken,
	type SiteWorkFormSession,
	selectWorkFormProject,
} from "./work-form-token";

const photo = z.object({
	cdn_url: z.string().url().max(2048),
	encryption_metadata: z.object({
		encryption_key: z.string(),
		hmac_key: z.string(),
		iv: z.string(),
		encrypted_hash: z.string(),
		plaintext_hash: z.string(),
	}),
});
const fields = z
	.object({
		description: z.string().trim().min(1).max(1000),
		proposed_fix: z.string().trim().min(1).max(1000),
		cost_kind: z.enum(["amount", "pending"]),
		amount: z.string().trim().nullish(),
		photos: z.array(photo).max(6).nullish(),
	})
	.superRefine((data, ctx) => {
		if (
			data.cost_kind === "amount" &&
			!/^\d{1,10}([.,]\d{1,2})?$/.test(data.amount ?? "")
		) {
			ctx.addIssue({
				code: "custom",
				path: ["amount"],
				message: "Invalid amount",
			});
		}
	})
	.transform(({ amount, photos, ...data }) => ({
		...data,
		amount:
			data.cost_kind === "amount" ? (amount?.replace(",", ".") ?? null) : null,
		photos: photos ?? [],
	}));

type ReportFields = z.output<typeof fields>;

async function projectDetails(
	db: Prisma.TransactionClient,
	session: SiteWorkFormSession,
) {
	const access = await approvedActor(
		db,
		session.siteId,
		{ kind: "worker", id: session.workerId },
		session.organizationId,
	);
	if (!access) return null;
	const [site, worker] = await Promise.all([
		db.site.findFirst({
			where: { id: session.siteId, organizationId: session.organizationId },
			select: {
				name: true,
				sbStommeDeviationAddress: true,
				sbStommeDeviationCurrency: true,
			},
		}),
		db.workers.findFirst({
			where: { id: session.workerId, organizationId: session.organizationId },
			select: { name: true, surname: true },
		}),
	]);
	if (!site || !worker) return null;
	const language = access.language ?? workerLanguage(session.language);
	return {
		language,
		projectName: site.name,
		projectAddress: site.sbStommeDeviationAddress,
		currency: site.sbStommeDeviationCurrency ?? "SEK",
		reportedBy:
			[worker.name, worker.surname].filter(Boolean).join(" ").trim() ||
			deviationText(language, "worker"),
	};
}

type ProjectDetails = NonNullable<Awaited<ReturnType<typeof projectDetails>>>;

function summary(project: ProjectDetails) {
	const t = (key: Parameters<typeof deviationText>[1]) =>
		deviationText(project.language, key);
	const date = new Intl.DateTimeFormat(workerLocale(project.language), {
		dateStyle: "medium",
		timeZone: deviationTimeZone,
	}).format(new Date());
	return `${t("project")}: ${project.projectName}\n${t("address")}: ${project.projectAddress ?? t("noAddress")}\n${t("date")}: ${date}\n${t("author")}: ${project.reportedBy}`;
}

function unavailable(language: WorkerLanguage) {
	return {
		screen: "DEVIATION_UNAVAILABLE",
		data: {
			title: deviationText(language, "title"),
			message: deviationText(language, "unavailable"),
			close_label: deviationText(language, "close"),
		},
	};
}

function form(
	project: ProjectDetails,
	projectToken: string,
	input?: unknown,
	error?: string,
) {
	const t = (key: Parameters<typeof deviationText>[1]) =>
		deviationText(project.language, key);
	const values = z
		.object({
			description: z.string().max(1000).catch(""),
			proposed_fix: z.string().max(1000).catch(""),
			cost_kind: z.enum(["amount", "pending"]).or(z.literal("")).catch(""),
			amount: z.string().max(13).catch(""),
		})
		.parse(input ?? {});
	return {
		screen: "DEVIATION_FORM",
		data: {
			title: t("title"),
			summary: summary(project),
			project_token: projectToken,
			description_label: t("description"),
			fix_label: t("fix"),
			cost_label: t("costs"),
			amount_label: `${t("amountField")} (${project.currency})`,
			photo_label: t("photos"),
			review_label: t("review"),
			cost_options: [
				{ id: "amount", title: t("amount") },
				{ id: "pending", title: t("pending") },
			],
			...values,
			init_values: Object.fromEntries(
				Object.entries(values).filter(([, value]) => value.trim().length > 0),
			),
			message: error ?? t("invalid"),
			show_error: Boolean(error),
		},
	};
}

function receipt(number: number, language: WorkerLanguage) {
	return {
		screen: "DEVIATION_SAVED",
		data: {
			title: deviationText(language, "saved"),
			message: `${deviationNumber(number)} · ${deviationText(language, "openStatus")}`,
			close_label: deviationText(language, "close"),
		},
	};
}

function review(
	project: ProjectDetails,
	projectToken: string,
	data: ReportFields,
	confirmation: string,
	error?: string,
) {
	const t = (key: Parameters<typeof deviationText>[1]) =>
		deviationText(project.language, key);
	const cost =
		data.amount === null ? t("pending") : `${data.amount} ${project.currency}`;
	return {
		screen: "DEVIATION_REVIEW",
		data: {
			title: t("review"),
			summary: summary(project),
			project_token: projectToken,
			confirmation,
			description_label: t("description"),
			description: data.description,
			fix_label: t("fix"),
			proposed_fix: data.proposed_fix,
			costs: `${t("costs")}: ${cost}`,
			photos: `${t("photoCount")}: ${data.photos.length}`,
			submit_label: t("submit"),
			message: error ?? t("saveFailed"),
			show_error: Boolean(error),
		},
	};
}

function reportWhere(session: SiteWorkFormSession) {
	return {
		id: session.nonce,
		organizationId: session.organizationId,
		siteId: session.siteId,
		workerId: session.workerId,
	};
}

async function save(
	session: SiteWorkFormSession,
	project: ProjectDetails,
	projectToken: string,
	data: ReportFields,
	confirmation: string,
) {
	const where = reportWhere(session);
	const previous = await prisma.sbStommeDeviation.findFirst({
		where,
		select: { number: true },
	});
	if (previous) return receipt(previous.number, project.language);
	let photos: StoredWorkFormPhoto[] = [];
	try {
		photos = await uploadWorkFormPhotos(data.photos, AbortSignal.timeout(8000));
		const result = await prisma.$transaction(
			async (tx) => {
				const current = await projectDetails(tx, session);
				if (!current || current.currency !== project.currency) return null;
				return tx.sbStommeDeviation.create({
					data: {
						...where,
						projectName: current.projectName,
						projectAddress: current.projectAddress,
						reportedBy: current.reportedBy,
						description: data.description,
						proposedFix: data.proposed_fix,
						estimatedCost: data.amount,
						currency: current.currency,
						photos: photos.map(({ url }) => url),
					},
					select: { number: true },
				});
			},
			{ isolationLevel: "Serializable" },
		);
		if (result) return receipt(result.number, project.language);
		await deleteWorkFormPhotos(photos);
		return unavailable(project.language);
	} catch (error) {
		console.error("SB Stomme deviation save failed", {
			type: error instanceof Error ? error.name : "Unknown",
		});
		try {
			const saved = await prisma.sbStommeDeviation.findFirst({
				where,
				select: { number: true, photos: true },
			});
			await deleteWorkFormPhotos(
				photos.filter(({ url }) => !saved?.photos.includes(url)),
			);
			if (saved) return receipt(saved.number, project.language);
		} catch (lookupError) {
			console.error("SB Stomme deviation receipt lookup failed", {
				type: lookupError instanceof Error ? lookupError.name : "Unknown",
			});
		}
		return review(
			project,
			projectToken,
			data,
			confirmation,
			deviationText(project.language, "saveFailed"),
		);
	}
}

async function exchange(payload: FlowPayload): Promise<FlowResult> {
	if (payload.action === "ping") return { data: { status: "active" } };
	if (typeof payload.data?.error === "string")
		return { data: { acknowledged: true } };
	const config = getDeviationFormConfig();
	if (!config) return { status: 503, body: "" };
	const root =
		payload.flow_token && readWorkFormToken(payload.flow_token, config);
	if (!root || root.siteId !== null) {
		if (payload.action === "INIT")
			return {
				status: 427,
				body: JSON.stringify({ error_msg: deviationText("lv", "unavailable") }),
			};
		return unavailable("lv");
	}
	const language = workerLanguage(root.language);
	if (payload.action === "INIT" || payload.screen === "DEVIATION_PROJECT") {
		const projects = await listApprovedSbStommeWorkerProjects(
			prisma,
			root.organizationId,
			root.workerId,
		);
		if (!projects.length)
			return payload.action === "INIT"
				? {
						status: 427,
						body: JSON.stringify({
							error_msg: deviationText(language, "unavailable"),
						}),
					}
				: unavailable(language);
		if (payload.action === "data_exchange") {
			const selected = projects.find(
				({ id }) => id === payload.data?.project_id,
			);
			if (!selected) return unavailable(language);
			const session = selectWorkFormProject(root, selected, config);
			const details = await projectDetails(prisma, session);
			return details
				? form(details, session.projectToken)
				: unavailable(language);
		}
		if (payload.action !== "INIT") return unavailable(language);
		const projectId = projects.length === 1 ? projects[0].id : "";
		return {
			screen: "DEVIATION_PROJECT",
			data: {
				title: deviationText(language, "choose"),
				project_label: deviationText(language, "project"),
				next_label: deviationText(language, "next"),
				projects: projects.map(({ id, name }) => ({
					id,
					title: shortenOptionText(name, 30),
				})),
				project_id: projectId,
				init_values: projectId ? { project_id: projectId } : {},
			},
		};
	}
	const projectToken = payload.data?.project_token;
	if (payload.action !== "data_exchange" || typeof projectToken !== "string")
		return unavailable(language);
	const session = getSelectedWorkFormSession(root, projectToken, config);
	if (!session) return unavailable(language);
	const project = await projectDetails(prisma, session);
	if (!project) return unavailable(language);
	const parsed = fields.safeParse(payload.data);
	if (!parsed.success)
		return payload.screen === "DEVIATION_FORM"
			? form(
					project,
					projectToken,
					payload.data,
					deviationText(project.language, "invalid"),
				)
			: unavailable(project.language);
	const body = JSON.stringify([projectToken, project.currency, parsed.data]);
	if (payload.screen === "DEVIATION_FORM")
		return review(
			project,
			projectToken,
			parsed.data,
			createHmac("sha256", config.appSecret).update(body).digest("hex"),
		);
	const confirmation = payload.data?.confirmation;
	if (
		payload.screen !== "DEVIATION_REVIEW" ||
		typeof confirmation !== "string" ||
		!hasValidMetaSignature(
			Buffer.from(body),
			`sha256=${confirmation}`,
			config.appSecret,
		)
	)
		return unavailable(project.language);
	return save(session, project, projectToken, parsed.data, confirmation);
}

export function handleDeviationEnvelope(
	body: Buffer,
	signature: string | null,
) {
	return handleSbStommeFlowEnvelope(body, signature, exchange, (payload) => {
		if (payload.action === "INIT") return { status: 503, body: "" };
		const config = getDeviationFormConfig();
		const session =
			config &&
			payload.flow_token &&
			readWorkFormToken(payload.flow_token, config);
		return unavailable(workerLanguage(session ? session.language : undefined));
	});
}
