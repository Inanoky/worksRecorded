import "server-only";
import { createHmac } from "node:crypto";
import { z } from "zod";
import { organizationWorkerWhere } from "@/lib/flows/worker-organization-scope";
import { prisma } from "@/lib/utils/db";
import { hasValidMetaSignature } from "@/lib/utils/whatsapp-helpers/meta/flow-crypto";
import { listSbStommeManagerProjects, projectInitialValues } from "./access";
import {
	type FlowPayload,
	type FlowResult,
	handleSbStommeFlowEnvelope,
} from "./flow-envelope";
import {
	canSubmitInspection,
	listInspectionProjects,
} from "./inspection-access";
import { inspectionText } from "./inspection-copy";
import {
	inspectionFields,
	inspectionNumber,
	inspectionProblemNames,
	inspectionToday,
	MAX_INSPECTION_PROBLEM_OPTIONS,
	standaloneInspectionProblemOptions,
} from "./inspection-fields";
import {
	getInspectionFormConfig,
	getSelectedInspectionSession,
	type InspectionSession,
	readInspectionSession,
	signInspectionSession,
} from "./inspection-session";
import type { WorkerLanguage } from "./whatsapp-language";
import { shortenOptionText } from "./work-form";
import {
	deleteWorkFormPhotos,
	type StoredWorkFormPhoto,
	uploadWorkFormPhotos,
	workFormPhotoSchema,
} from "./work-form-photos";

const photoFields = z
	.array(workFormPhotoSchema)
	.max(6)
	.nullish()
	.transform((items) => items ?? []);
const savedFields = z.object({
	supplier: z.string().max(100).catch(""),
	inspection_date: z.string().max(10).catch(""),
	problems: z.array(z.string()).max(MAX_INSPECTION_PROBLEM_OPTIONS).catch([]),
	description: z.string().max(1000).catch(""),
});

function unavailable(language: WorkerLanguage, message?: string) {
	return {
		screen: "INSPECTION_UNAVAILABLE",
		data: {
			title: inspectionText(language, "title"),
			message: message ?? inspectionText(language, "unavailable"),
			close_label: inspectionText(language, "close"),
		},
	};
}

function editScreen(
	language: WorkerLanguage,
	token: string,
	project: string,
	options: ReturnType<typeof standaloneInspectionProblemOptions>,
	input?: unknown,
	error?: string,
	fieldErrors: Record<string, string> = {},
) {
	const t = (key: Parameters<typeof inspectionText>[1]) =>
		inspectionText(language, key);
	const values = savedFields.parse(input ?? {});
	const today = inspectionToday();
	const date = input === undefined ? today : values.inspection_date;
	const selected = options
		.filter(({ id }) => values.problems.includes(id))
		.map(({ id }) => id);
	const initValues = {
		...(date && !fieldErrors.inspection_date ? { inspection_date: date } : {}),
		...(values.supplier.trim() ? { supplier: values.supplier } : {}),
		...(values.description.trim() ? { description: values.description } : {}),
		...(selected.length ? { problems: selected } : {}),
	};
	return {
		screen: "INSPECTION_FORM",
		data: {
			title: t("title"),
			project,
			project_token: token,
			supplier_label: `${t("supplier")} *`,
			supplier_hint: t("supplierHint"),
			date_label: `${t("date")} *`,
			problem_label: `${t("problems")} *`,
			problem_options: options,
			notes_label: t("notes"),
			photo_label: t("photos"),
			photo_help: t("photoHelp"),
			photo_error: fieldErrors.photos ?? t("photoHelp"),
			show_photo_error: Boolean(fieldErrors.photos),
			review_label: t("review"),
			init_values: initValues,
			field_errors: fieldErrors,
			max_date: today,
			show_error: Boolean(error),
			message: error ?? "",
			...(error ? { error_message: error } : {}),
		},
	};
}

async function projectsForSession(root: InspectionSession) {
	if (root.principal.kind === "worker")
		return listInspectionProjects(
			prisma,
			root.organizationId,
			root.principal.id,
		);
	if (root.siteId === null)
		return listSbStommeManagerProjects(
			prisma,
			root.organizationId,
			root.principal.id,
		);
	if (
		!(await canSubmitInspection(
			prisma,
			root.siteId,
			root.organizationId,
			root.principal,
		))
	)
		return [];
	const site = await prisma.site.findUnique({
		where: { id: root.siteId, organizationId: root.organizationId },
		select: { id: true, name: true },
	});
	return site ? [{ ...site, language: root.language }] : [];
}

function receipt(language: WorkerLanguage, number: number, projectToken: string) {
	return {
		screen: "INSPECTION_SAVED",
		data: {
			title: inspectionText(language, "saved"),
			project_token: projectToken,
			report_number: String(number),
			message: `${inspectionNumber(number)} · ${inspectionText(language, "pending")}`,
			close_label: inspectionText(language, "close"),
		},
	};
}

async function persist(
	session: InspectionSession & { siteId: string },
	data: z.output<ReturnType<typeof inspectionFields>>,
	media: z.output<typeof photoFields>,
) {
	const where = {
		id: session.nonce,
		organizationId: session.organizationId,
		siteId: session.siteId,
		submittedById: session.principal.id,
		submittedByKind: session.principal.kind,
	};
	const existing = await prisma.sbStommeInspection.findFirst({
		where,
		select: { number: true },
	});
	if (existing) return existing.number;
	const files: StoredWorkFormPhoto[] = await uploadWorkFormPhotos(
		media,
		AbortSignal.timeout(8000),
	);
	try {
		const result = await prisma.$transaction(
			async (db) => {
				if (
					!(await canSubmitInspection(
						db,
						session.siteId,
						session.organizationId,
						session.principal,
					))
				)
					return null;
				const worker =
					session.principal.kind === "worker"
						? await db.workers.findFirst({
								where: {
									id: session.principal.id,
									...organizationWorkerWhere(session.organizationId),
								},
								select: { name: true, surname: true },
							})
						: null;
				const user =
					session.principal.kind === "user"
						? await db.user.findFirst({
								where: {
									id: session.principal.id,
									organizationId: session.organizationId,
								},
								select: { firstName: true, lastName: true },
							})
						: null;
				if (!worker && !user) return null;
				const submittedBy = [
					worker?.name ?? user?.firstName,
					worker?.surname ?? user?.lastName,
				]
					.filter(Boolean)
					.join(" ")
					.trim();
				const report = await db.sbStommeInspection.create({
					data: {
						...where,
						...data,
						submittedBy: submittedBy || "—",
						photos: files.map(({ url }) => url),
					},
					select: { number: true },
				});
				return report.number;
			},
			{ isolationLevel: "Serializable" },
		);
		if (result === null) await deleteWorkFormPhotos(files);
		return result;
	} catch (error) {
		const saved = await prisma.sbStommeInspection.findFirst({
			where,
			select: { number: true, photos: true },
		});
		await deleteWorkFormPhotos(
			files.filter(({ url }) => !saved?.photos.includes(url)),
		);
		if (saved) return saved.number;
		throw error;
	}
}

export async function exchangeInspection(
	payload: FlowPayload,
	config = getInspectionFormConfig(),
	problemOptions = standaloneInspectionProblemOptions,
): Promise<FlowResult> {
	if (payload.action === "ping") return { data: { status: "active" } };
	if (typeof payload.data?.error === "string")
		return { data: { acknowledged: true } };
	if (!config) return { status: 503, body: "" };
	const root = readInspectionSession(payload.flow_token, config);
	const language = root?.language ?? "lv";
	if (!root)
		return payload.action === "INIT"
			? {
					status: 427,
					body: JSON.stringify({
						error_msg: inspectionText(language, "unavailable"),
					}),
				}
			: unavailable(language);
	if (payload.action === "INIT" || payload.screen === "INSPECTION_PROJECT") {
		const projects = await projectsForSession(root);
		if (!projects.length)
			return payload.action === "INIT"
				? {
						status: 427,
						body: JSON.stringify({
							error_msg: inspectionText(language, "unavailable"),
						}),
					}
				: unavailable(language);
		if (payload.action === "INIT")
			return {
				screen: "INSPECTION_PROJECT",
				data: {
					title: inspectionText(language, "project"),
					next_label: inspectionText(language, "next"),
					projects: projects.map(({ id, name }) => ({
						id,
						title: shortenOptionText(name, 30),
					})),
					init_values: projectInitialValues(projects),
				},
			};
		const selected = projects.find(({ id }) => id === payload.data?.project_id);
		if (!selected || payload.action !== "data_exchange")
			return unavailable(language);
		const site = await prisma.site.findUnique({
			where: { id: selected.id, organizationId: root.organizationId },
			select: { siteDiaryRecordsMap: true },
		});
		if (!site) return unavailable(selected.language);
		const token = signInspectionSession(
			{ ...root, siteId: selected.id, language: selected.language },
			config,
		);
		return editScreen(
			selected.language,
			token,
			selected.name,
			problemOptions(site.siteDiaryRecordsMap, selected.language),
		);
	}

	const token = payload.data?.project_token;
	const selected = getSelectedInspectionSession(root, token, config);
	if (
		typeof token !== "string" ||
		!selected ||
		payload.action !== "data_exchange"
	)
		return unavailable(language);
	const scope = selected;
	const access = await canSubmitInspection(
		prisma,
		scope.siteId,
		scope.organizationId,
		scope.principal,
	);
	if (!access) return unavailable(scope.language);
	const editing = payload.screen === "INSPECTION_FORM";
	const site = await prisma.site.findUnique({
		where: { id: scope.siteId, organizationId: scope.organizationId },
		select: { name: true, siteDiaryRecordsMap: editing },
	});
	if (!site) return unavailable(scope.language);
	const options = editing
		? problemOptions(site.siteDiaryRecordsMap, scope.language)
		: [];
	const fields = inspectionFields(editing ? options : undefined).safeParse(
		payload.data,
	);
	const media = photoFields.safeParse(payload.data?.photos);
	const selectedProblems = payload.data?.problems;
	const hasDefect = fields.success
		? fields.data.problems.length > 0
		: Array.isArray(selectedProblems) &&
			options.some(({ id }) => id !== "none" && selectedProblems.includes(id));
	const needsPhoto = hasDefect && media.success && !media.data.length;
	if (
		!fields.success ||
		!media.success ||
		needsPhoto
	) {
		const photoError = !media.success
			? inspectionText(scope.language, "invalidPhotos")
			: needsPhoto
				? inspectionText(scope.language, "photoRequired")
				: undefined;
		const invalidFields = new Set(
			fields.success ? [] : fields.error.issues.map(({ path }) => path[0]),
		);
		const fieldErrors = {
			...(invalidFields.has("supplier")
				? { supplier: inspectionText(scope.language, "invalidSupplier") }
				: {}),
			...(invalidFields.has("inspection_date")
				? { inspection_date: inspectionText(scope.language, "invalidDate") }
				: {}),
			...(invalidFields.has("problems")
				? { problems: inspectionText(scope.language, "invalidProblems") }
				: {}),
			...(invalidFields.has("description")
				? { description: inspectionText(scope.language, "invalidDescription") }
				: {}),
			...(photoError ? { photos: photoError } : {}),
		};
		return editing
			? editScreen(
					scope.language,
					token,
					site.name,
					options,
					payload.data,
					photoError ?? inspectionText(scope.language, "invalid"),
					fieldErrors,
				)
			: unavailable(scope.language, photoError);
	}
	const signedBody = JSON.stringify([token, fields.data, media.data]);
	const review = (confirmation: string, error?: string) => {
		const t = (key: Parameters<typeof inspectionText>[1]) =>
			inspectionText(scope.language, key);
		return {
			screen: "INSPECTION_REVIEW",
			data: {
				title: t("review"),
				summary: `${site.name}\n${t("supplier")}: ${fields.data.supplier}\n${t("date")}: ${fields.data.inspectionDate.toISOString().slice(0, 10)}\n${t("problems")}: ${inspectionProblemNames(fields.data.problems, scope.language)}\n${t("photos")}: ${media.data.length}`,
				description: fields.data.description || "—",
				project_token: token,
				confirmation,
				save_label: t("save"),
				show_error: Boolean(error),
				message: error ?? t("saveFailed"),
			},
		};
	};
	if (editing)
		return review(
			createHmac("sha256", config.appSecret).update(signedBody).digest("hex"),
		);
	const confirmation = payload.data?.confirmation;
	if (
		payload.screen !== "INSPECTION_REVIEW" ||
		typeof confirmation !== "string" ||
		!hasValidMetaSignature(
			Buffer.from(signedBody),
			`sha256=${confirmation}`,
			config.appSecret,
		)
	)
		return unavailable(scope.language);
	try {
		const number = await persist(scope, fields.data, media.data);
		return number === null
			? unavailable(scope.language)
			: receipt(scope.language, number, token);
	} catch (error) {
		console.error("SB Stomme inspection save failed", {
			type: error instanceof Error ? error.name : "Unknown",
		});
		return review(confirmation, inspectionText(scope.language, "saveFailed"));
	}
}

export function handleInspectionEnvelope(
	body: Buffer,
	signature: string | null,
) {
	return handleSbStommeFlowEnvelope(body, signature, exchangeInspection, () => ({
		status: 503,
		body: "",
	}));
}
