import "server-only";
import { createHmac } from "node:crypto";
import { z } from "zod";
import {
	type FlowPayload,
	type FlowResult,
	handleSbStommeFlowEnvelope,
} from "@/flows/sbstomme-construction/flow-envelope";
import {
	deleteWorkFormPhotos,
	downloadWorkFormPhoto,
	type StoredWorkFormPhoto,
	uploadInspectionPhoto,
	workFormPhotoSchema,
} from "@/flows/sbstomme-construction/work-form-photos";
import { hasValidMetaSignature } from "@/lib/utils/whatsapp-helpers/meta/flow-crypto";
import { pointPages } from "./definition";
import {
	type Axis,
	answerSchema,
	axesFor,
	type Check,
	failed,
	formatDeviations,
	progress,
	type Report,
	stages,
} from "./model";
import { authenticatedProject, updateState } from "./store";

const stop = (
	summary = "This invitation is unavailable. Send DEPROM QA in chat to start again.",
) => ({ screen: "STOP", data: { summary } });
const invalid = (error_msg: string) => ({
	status: 427,
	body: JSON.stringify({ error_msg }),
});
const photoCount = (n: number) => (n === 1 ? "1 photo" : n + " photos");
function receipt(report: Report) {
	return {
		screen: "DONE",
		data: {
			summary: [
				report.panel + " · " + stages[report.stage].title,
				failed(report)
					? "Hold · Correct the defect and inspect this stage again."
					: "Inspection passed.",
				photoCount(report.photos.length) + " saved · " + report.inspector,
				"Send DEPROM QA for another inspection.",
			].join("\n\n"),
		},
	};
}
const pointSchema = z.object({
	answer: answerSchema,
	note: z.string().trim().max(240),
	photos: z.array(workFormPhotoSchema).max(2),
});
type PointResult = z.infer<typeof pointSchema> & {
	deviations: Partial<Record<Axis, number>>;
};
const decimal = z
	.string()
	.trim()
	.regex(/^[+-]?\d{1,5}([.,]\d{1,2})?$/)
	.transform((s) => Number(s.replace(",", ".")));
function readPoint(
	check: Check,
	i: number,
	data: Record<string, unknown>,
): PointResult | string {
	const parsed = pointSchema.safeParse({
		answer: data["answer" + i],
		note: data["note" + i] ?? "",
		photos: data["photos" + i] ?? [],
	});
	if (!parsed.success)
		return "Choose Pass or Fail and attach up to two photos.";
	const { answer, note, photos } = parsed.data;
	const deviations: Partial<Record<Axis, number>> = {};
	for (const axis of axesFor(check)) {
		const value = data[axis + i];
		if (value == null || value === "") continue;
		const n = decimal.safeParse(value);
		if (!n.success) return "Enter the deviation in mm, for example +3 or -2.5.";
		deviations[axis] = n.data;
	}
	if (answer === "fail" && !note)
		return "Describe the defect and its location.";
	if (
		(answer === "fail" || Object.values(deviations).some((v) => v !== 0)) &&
		!photos.length
	)
		return "Add a photo of the defect or deviation on this page.";
	return { answer, note, photos, deviations };
}
const descriptions = [
	"Mould, dimensions, openings and brick layout",
	"Reinforcement, cover, cast-ins and lifting anchors",
	"Insulation, joints, spacing and embedment",
	"Position, fixings, seals and drainage",
	"Geometry, finish, repairs and identification",
];
export async function exchange(payload: FlowPayload): Promise<FlowResult> {
	if (payload.action === "ping") return { data: { status: "active" } };
	if (payload.data?.error) return { data: { acknowledged: true } };
	const token = payload.flow_token ?? "";
	const secret = process.env.META_APP_SECRET?.trim();
	if (!secret || !token) return stop();
	const p = await authenticatedProject(token);
	if (!p) return stop();
	const { panels, reports, images } = p.state;
	if (payload.action === "INIT")
		return {
			screen: "PANELS",
			data: {
				project: p.name,
				panels: panels.map(({ id }) => ({ id, title: id })),
			},
		};
	const data = payload.data ?? {};
	const panel = panels.find((x) => x.id === data.panel);
	if (!panel || payload.action !== "data_exchange") return stop();
	const { steps, history } = progress(panel, reports);
	const applicable = steps.filter((s) => s.state !== "skip");
	const base = {
		panel: panel.id,
		revision: panel.revision,
		version: String(history.length),
	};
	if (payload.screen === "PANELS")
		return {
			screen: "CHECKS",
			data: {
				title: panel.id + " · Choose a check",
				choices: applicable.map(({ index, title }) => ({
					id: "stage" + index,
					"main-content": { title, description: descriptions[index] },
					"on-click-action": {
						name: "data_exchange",
						payload: { ...base, stage: String(index) },
					},
				})),
			},
		};
	const stage = applicable.find((s) => String(s.index) === data.stage);
	if (!stage || data.revision !== panel.revision) return stop();
	const context = { ...base, stage: String(stage.index) };
	if (
		payload.screen === "REVIEW" &&
		data.confirm === true &&
		typeof data.confirmation === "string"
	) {
		const saved = history.find(
			(r) =>
				r.id === data.confirmation &&
				r.stage === stage.index &&
				r.userId === p.inspector.id,
		);
		if (saved) return receipt(saved);
	}
	if (data.version !== context.version)
		return stop("The panel was updated. Send DEPROM QA to refresh.");
	const page = (i: number, hasPhoto: boolean) => {
		const point = stage.checks[i];
		return {
			screen: pointPages[i],
			data: {
				...context,
				title: stage.title + " · " + (i + 1) + "/4",
				caption:
					panel.id +
					" · " +
					panel.drawing +
					" · Rev " +
					panel.revision +
					"\nIllustration only. Verify against the current drawing.",
				heading: point.title,
				instruction: point.instruction,
				image: images[stage.index + 1],
				measured: !!point.measure,
				geometry: !!point.geometry,
				measure:
					point.measure && point.measure.length <= 13
						? point.measure + " Δ (mm)"
						: "Deviation (mm)",
				reference:
					"https://www.worksrecorded.com/deprom-qa/" +
					encodeURIComponent(p.siteId) +
					"/tolerances?stage=" +
					stage.index +
					"&point=" +
					i,
				photoHint:
					i === 3 && !hasPhoto
						? "Add at least one photo to finish this inspection."
						: "Photograph any deviation or defect. Include at least one photo per inspection.",
			},
		};
	};
	if (payload.screen === "CHECKS") return page(0, false);
	const isReview = payload.screen === "REVIEW";
	const index = isReview
		? pointPages.length - 1
		: pointPages.indexOf(payload.screen ?? "");
	if (index < 0) return stop();
	const points: PointResult[] = [];
	for (let i = 0; i <= index; i++) {
		const point = readPoint(stage.checks[i], i, data);
		if (typeof point === "string")
			return invalid("Point " + (i + 1) + ". " + point);
		points.push(point);
	}
	const photos = points.flatMap((x) => x.photos);
	if (index < pointPages.length - 1) return page(index + 1, photos.length > 0);
	if (!photos.length) return invalid("Add at least one inspection photo.");
	const answers = points.map((point) => point.answer);
	const signed = JSON.stringify([token, context, points]);
	const confirmation = createHmac("sha256", secret)
		.update(signed)
		.digest("hex");
	const review = (error = "") => ({
		screen: "REVIEW",
		data: {
			...context,
			confirmation,
			error,
			retry: !!error,
			result: stage.title + " · " + (failed({ answers }) ? "Hold" : "Pass"),
			summary: [
				panel.id + " · Rev " + panel.revision,
				...points.map((point, i) => {
					const check = stage.checks[i];
					return [
						check.title + " · " + point.answer.toUpperCase(),
						formatDeviations(check, point.deviations),
						point.note,
						point.photos.length ? photoCount(point.photos.length) : "",
					]
						.filter(Boolean)
						.join("\n");
				}),
				photoCount(photos.length) + " · " + p.inspector.firstName,
			].join("\n\n"),
		},
	});
	if (!isReview) return review();
	if (
		data.confirm !== true ||
		typeof data.confirmation !== "string" ||
		!hasValidMetaSignature(
			Buffer.from(signed),
			"sha256=" + data.confirmation,
			secret,
		)
	)
		return stop("Review changed. Please reopen the form.");
	const files: StoredWorkFormPhoto[] = [];
	const signal = AbortSignal.timeout(8500);
	const uploads = await Promise.allSettled(
		photos.map(async (item) => {
			const { bytes, ext, mimeType } = await downloadWorkFormPhoto(
				item,
				signal,
			);
			return uploadInspectionPhoto(
				new File([new Uint8Array(bytes)], "panel." + ext, { type: mimeType }),
				signal,
			);
		}),
	);
	for (const upload of uploads)
		if (upload.status === "fulfilled") files.push(upload.value);
	if (files.length !== photos.length) {
		await deleteWorkFormPhotos(files);
		return review(
			"Photos could not be saved. Check your connection and retry.",
		);
	}
	let offset = 0;
	const report: Report = {
		panel: panel.id,
		stage: stage.index,
		revision: panel.revision,
		answers,
		note: "",
		points: points.map(({ deviations, note, photos }) => {
			const urls = files
				.slice(offset, offset + photos.length)
				.map((x) => x.url);
			offset += photos.length;
			return { deviations, note, photos: urls };
		}),
		id: confirmation,
		photos: files.map((f) => f.url),
		at: new Date().toISOString(),
		userId: p.inspector.id,
		inspector: [p.inspector.firstName, p.inspector.lastName]
			.filter(Boolean)
			.join(" "),
	};
	const current = await authenticatedProject(token);
	if (
		current &&
		current.inspector.id === p.inspector.id &&
		current.state.version === p.state.version &&
		(await updateState(current, {
			...current.state,
			reports: [...reports, report],
		}))
	)
		return receipt(report);
	await deleteWorkFormPhotos(files);
	const existing = (await authenticatedProject(token))?.state.reports.find(
		(r) => r.id === confirmation,
	);
	return existing
		? receipt(existing)
		: review("Project updated. Please retry or reopen the form.");
}
export const handleEnvelope = (body: Buffer, signature: string | null) =>
	handleSbStommeFlowEnvelope(body, signature, exchange, () => ({
		status: 503,
		body: "",
	}));
