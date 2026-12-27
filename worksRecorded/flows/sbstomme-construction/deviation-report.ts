import "server-only";
import { createHmac } from "node:crypto";
import type { Prisma } from "@prisma/client";
import { z } from "zod";
import { organizationWorkerWhere } from "@/lib/flows/worker-organization-scope";
import { prisma } from "@/lib/utils/db";
import { hasValidMetaSignature } from "@/lib/utils/whatsapp-helpers/meta/flow-crypto";
import {
	approvedActor,
	listSbStommeManagerProjects,
	listSbStommeWorkerProjects,
	projectInitialValues,
} from "./access";
import { deviationReporterId } from "./diary-person";
import { roleNames } from "./permissions";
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
import { readSbStommeForma2Nonconformities } from "./forma2-nonconformities";
import {
	type WorkerLanguage,
	workerLanguage,
	workerLocale,
} from "./whatsapp-language";
import { SB_STOMME_WORK_FORM_MAX_OPTIONS, shortenOptionText } from "./work-form";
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
		nonconformity_id: z
			.union([z.string().uuid(), z.literal("other"), z.literal("")])
			.nullish(),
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
	.transform(({ amount, photos, nonconformity_id, ...data }) => ({
		...data,
		...(nonconformity_id && nonconformity_id !== "other"
			? { nonconformity_id }
			: {}),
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
		{ kind: session.principalKind ?? "worker", id: session.workerId },
		session.organizationId,
	);
	if (
		!access ||
		(session.principalKind === "user"
			? access.actor.role === "worker" ||
				access.actor.userId !== session.workerId
			: access.actor.role !== "worker")
	)
		return null;
	const [site, reporter, analytics] = await Promise.all([
		db.site.findFirst({
			where: { id: session.siteId, organizationId: session.organizationId },
			select: {
				name: true,
				sbStommeDeviationAddress: true,
				sbStommeDeviationCurrency: true,
			},
		}),
		session.principalKind === "user"
			? db.user.findFirst({
					where: {
						id: session.workerId,
						organizationId: session.organizationId,
						status: "active",
					},
					select: { firstName: true, lastName: true },
				})
			: db.workers.findFirst({
					where: {
						id: session.workerId,
						...organizationWorkerWhere(session.organizationId),
					},
					select: { name: true, surname: true },
				}),
		db.analytics.findUnique({
			where: { siteId: session.siteId },
			select: { currentWeekProgress: true },
		}),
	]);
	if (!site || !reporter) return null;
	const language = access.language ?? workerLanguage(session.language);
	const stored = analytics?.currentWeekProgress;
	const nonconformities = readSbStommeForma2Nonconformities(
		stored && typeof stored === "object" && !Array.isArray(stored)
			? stored
			: {},
	).map(({ id, description, revision }) => ({ id, description, revision }));
	return {
		language,
		projectName: site.name,
		projectAddress: site.sbStommeDeviationAddress,
		currency: site.sbStommeDeviationCurrency ?? "SEK",
		nonconformities,
		reportedBy:
			"firstName" in reporter
				? [reporter.firstName, reporter.lastName]
						.filter(Boolean)
						.join(" ")
						.trim() || roleNames[access.actor.role]
				: [reporter.name, reporter.surname].filter(Boolean).join(" ").trim() ||
					deviationText(language, "worker"),
	};
}

type ProjectDetails = NonNullable<Awaited<ReturnType<typeof projectDetails>>>;
type SelectedNonconformity = ProjectDetails["nonconformities"][number];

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
	fieldErrors: Record<string, string> = {},
) {
	const t = (key: Parameters<typeof deviationText>[1]) =>
		deviationText(project.language, key);
	const values = z
		.object({
			nonconformity_id: z
				.union([z.string().uuid(), z.literal("other")])
				.catch(""),
			description: z.string().max(1000).catch(""),
			proposed_fix: z.string().max(1000).catch(""),
			cost_kind: z.enum(["amount", "pending"]).or(z.literal("")).catch(""),
			amount: z.string().max(13).catch(""),
		})
		.parse(input ?? {});
	const selected = project.nonconformities.find(
		({ id }) => id === values.nonconformity_id,
	);
	const options = project.nonconformities.slice(0, SB_STOMME_WORK_FORM_MAX_OPTIONS - 1);
	if (selected && !options.some(({ id }) => id === selected.id)) {
		options[options.length - 1] = selected;
	}
	return {
		screen: "DEVIATION_FORM",
		data: {
			title: t("title"),
			summary: summary(project),
			project_token: projectToken,
			nonconformity_label: t("nonconformity"),
			nonconformity_options: [
				...options.map(({ id, description }) => {
					const label = description.replace(/\s+/gu, " ").trim();
					return {
						id,
						title: shortenOptionText(label, 30),
						description: shortenOptionText(label, 300),
					};
				}),
				{
					id: "other",
					title: t("otherNonconformity"),
					description: t("otherNonconformity"),
				},
			],
			show_nonconformities: options.length > 0,
			description_label: `${t("description")} *`,
			fix_label: `${t("fix")} *`,
			cost_label: `${t("costs")} *`,
			amount_label: `${t("amountField")} (${project.currency}) *`,
			photo_label: t("photos"),
			review_label: t("review"),
			cost_options: [
				{ id: "amount", title: t("amount") },
				{ id: "pending", title: t("pending") },
			],
			...values,
			init_values: Object.fromEntries(
				Object.entries(values).filter(
					([key, value]) =>
						value.trim().length > 0 &&
						(key !== "nonconformity_id" || value === "other" || Boolean(selected)),
				),
			),
			field_errors: fieldErrors,
			...(error ? { error_message: error } : {}),
			message: error ?? t("invalid"),
			show_error: Boolean(error),
		},
	};
}

function receipt(number: number, language: WorkerLanguage, projectToken: string) {
	return {
		screen: "DEVIATION_SAVED",
		data: {
			title: deviationText(language, "saved"),
			project_token: projectToken,
			report_number: String(number),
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
	selected?: SelectedNonconformity,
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
			summary: [
				summary(project),
				...(selected ? [`${t("nonconformity")}: ${selected.description}`] : []),
			].join("\n"),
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
		workerId: deviationReporterId(
			session.principalKind ?? "worker",
			session.workerId,
		),
	};
}

async function save(
	session: SiteWorkFormSession,
	project: ProjectDetails,
	projectToken: string,
	data: ReportFields,
	confirmation: string,
	selected?: SelectedNonconformity,
) {
	const where = reportWhere(session);
	const previous = await prisma.sbStommeDeviation.findFirst({
		where,
		select: { number: true },
	});
	if (previous) return receipt(previous.number, project.language, projectToken);
	let photos: StoredWorkFormPhoto[] = [];
	try {
		photos = await uploadWorkFormPhotos(data.photos, AbortSignal.timeout(8000));
		const result = await prisma.$transaction(
			async (tx) => {
				const current = await projectDetails(tx, session);
				if (!current || current.currency !== project.currency) return null;
				if (
					selected &&
					!current.nonconformities.some(
						({ id, revision, description }) =>
							id === selected.id &&
							revision === selected.revision &&
							description === selected.description,
					)
				) return null;
				return tx.sbStommeDeviation.create({
					data: {
						...where,
						projectName: current.projectName,
						projectAddress: current.projectAddress,
						reportedBy: current.reportedBy,
						description: data.description,
						...(selected
							? {
									forma2NonconformityId: selected.id,
									forma2NonconformityDescription: selected.description,
								}
							: {}),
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
		if (result) return receipt(result.number, project.language, projectToken);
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
			if (saved) return receipt(saved.number, project.language, projectToken);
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
			selected,
			deviationText(project.language, "saveFailed"),
		);
	}
}

export async function exchangeDeviation(
	payload: FlowPayload,
	config = getDeviationFormConfig(),
): Promise<FlowResult> {
	if (payload.action === "ping") return { data: { status: "active" } };
	if (typeof payload.data?.error === "string")
		return { data: { acknowledged: true } };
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
		const projects =
			root.principalKind === "user"
				? await listSbStommeManagerProjects(
						prisma,
						root.organizationId,
						root.workerId,
					)
				: await listSbStommeWorkerProjects(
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
		const projectId = projectInitialValues(projects).project_id ?? "";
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
	if (!parsed.success) {
		const invalidFields = new Set(
			parsed.error.issues.map(({ path }) => path[0]),
		);
		const t = (key: Parameters<typeof deviationText>[1]) =>
			deviationText(project.language, key);
		const fieldErrors = {
			...(invalidFields.has("description")
				? { description: t("invalidDescription") }
				: {}),
			...(invalidFields.has("proposed_fix")
				? { proposed_fix: t("invalidFix") }
				: {}),
			...(invalidFields.has("cost_kind") ? { cost_kind: t("invalidCost") } : {}),
			...(invalidFields.has("amount") ? { amount: t("invalidAmount") } : {}),
			...(invalidFields.has("nonconformity_id")
				? { nonconformity_id: t("invalidNonconformity") }
				: {}),
		};
		return payload.screen === "DEVIATION_FORM"
			? form(
					project,
					projectToken,
					payload.data,
					t("invalid"),
					fieldErrors,
				)
			: unavailable(project.language);
	}
	const selected = project.nonconformities.find(
		({ id }) => id === parsed.data.nonconformity_id,
	);
	if (parsed.data.nonconformity_id && !selected) {
		const error = deviationText(project.language, "invalidNonconformity");
		return payload.screen === "DEVIATION_FORM"
			? form(project, projectToken, payload.data, error, { nonconformity_id: error })
			: unavailable(project.language);
	}
	const body = JSON.stringify([
		projectToken,
		project.currency,
		parsed.data,
		...(selected ? [selected.id, selected.revision, selected.description] : []),
	]);
	if (payload.screen === "DEVIATION_FORM")
		return review(
			project,
			projectToken,
			parsed.data,
			createHmac("sha256", config.appSecret).update(body).digest("hex"),
			selected,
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
	return save(session, project, projectToken, parsed.data, confirmation, selected);
}

export function handleDeviationEnvelope(
	body: Buffer,
	signature: string | null,
) {
	return handleSbStommeFlowEnvelope(body, signature, exchangeDeviation, (payload) => {
		if (payload.action === "INIT") return { status: 503, body: "" };
		const config = getDeviationFormConfig();
		const session =
			config &&
			payload.flow_token &&
			readWorkFormToken(payload.flow_token, config);
		return unavailable(workerLanguage(session ? session.language : undefined));
	});
}
