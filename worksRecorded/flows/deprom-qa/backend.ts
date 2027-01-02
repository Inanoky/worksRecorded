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
import { failed, progress, type Report, stages, validateCheck } from "./model";
import { authenticatedProject, updateState } from "./store";

const stop = (
	summary = "This invitation is unavailable. Send DEPROM QA in chat to start again.",
) => ({ screen: "STOP", data: { summary } });
const done = (summary: string) => ({ screen: "DONE", data: { summary } });
function receipt(report: Report) {
	return done(
		[
			report.panel + " · " + stages[report.stage].title,
			failed(report)
				? "HOLD · Correct the defect and reinspect this stage."
				: "Stage passed · See the panel record for current status.",
			report.photos.length + " photos saved · " + report.inspector,
			"Demo only. No shipment release.",
			"Send DEPROM QA for another inspection.",
		].join("\n\n"),
	);
}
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
				panels: panels.map((panel) => {
					const { status, next, completed, total } = progress(panel, reports);
					return {
						id: panel.id,
						title: panel.id + " · " + status,
						description:
							completed +
							"/" +
							total +
							" · " +
							(next?.title ?? "Factory checks complete"),
					};
				}),
			},
		};
	const data = payload.data ?? {};
	const panel = panels.find((x) => x.id === data.panel);
	if (!panel || payload.action !== "data_exchange") return stop();
	const { next, steps, history, status } = progress(panel, reports);
	const heading = panel.id + " · " + status;
	const context = {
		panel: panel.id,
		stage: String(next?.index ?? -1),
		version: String(history.length),
		revision: panel.revision,
	};
	const stepText = steps
		.map(
			(s) =>
				s.index +
				1 +
				". " +
				s.title +
				" · " +
				{ pending: "Pending", pass: "Pass", hold: "HOLD", skip: "N/A" }[
					s.state
				],
		)
		.join("\n");
	if (payload.screen === "PANELS")
		return {
			screen: "PANEL",
			data: {
				...context,
				heading,
				image: images[0],
				overview:
					p.name +
					"\n" +
					panel.drawing +
					" · Rev " +
					panel.revision +
					"\nSandwich wall · Level 08 · Demo reference",
				steps: stepText,
				next: next
					? status === "Hold"
						? "Reinspect stage"
						: "Inspect next stage"
					: "View result",
			},
		};
	if (payload.screen === "REVIEW" && typeof data.confirmation === "string") {
		const saved = reports.find((r) => r.id === data.confirmation);
		if (saved) return receipt(saved);
	}
	if (!next)
		return done(
			heading +
				"\n" +
				stepText +
				"\nDemo factory checks complete. No shipment release.",
		);
	if (
		data.stage !== context.stage ||
		data.revision !== context.revision ||
		data.version !== context.version
	)
		return stop("The panel was updated. Send DEPROM QA to refresh.");
	const retry = { error: "", retry: false };
	if (payload.screen === "PANEL")
		return {
			screen: "CHECK",
			data: {
				...context,
				...retry,
				title: next.index + 1 + ". " + next.title,
				image: images[next.index + 1],
				instruction:
					panel.id +
					" · Rev " +
					panel.revision +
					"\n" +
					next.description +
					(next.state === "hold" ? "\nReinspect: " + next.latest?.note : ""),
				measure: next.measure,
				photo: next.photo,
				...Object.fromEntries(next.checks.map((q, i) => ["q" + i, q])),
			},
		};
	if (payload.screen !== "CHECK" && payload.screen !== "REVIEW") return stop();
	const result = validateCheck(panel, reports, data);
	const photos = z
		.array(workFormPhotoSchema)
		.min(1)
		.max(4)
		.safeParse(data.photos);
	if (!result || !photos.success)
		return {
			status: 427,
			body: JSON.stringify({
				error_msg:
					"Enter a positive measurement, answer each check, describe any defect and attach 1–4 photos.",
			}),
		};
	const signed = JSON.stringify([token, context.version, result, photos.data]);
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
			result: failed(result)
				? "HOLD · Defect recorded on submit"
				: "Pass · " + next.title,
			summary: [
				panel.id + " · Rev " + panel.revision,
				next.title,
				...next.checks.map(
					(q, i) => q + " · " + result.answers[i].toUpperCase(),
				),
				next.measure + " · " + result.mm,
				result.note,
				photos.data.length + " photos · " + p.inspector.firstName,
			]
				.filter(Boolean)
				.join("\n"),
		},
	});
	if (payload.screen === "CHECK") return review();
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
		photos.data.map(async (item) => {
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
	if (files.length !== photos.data.length) {
		await deleteWorkFormPhotos(files);
		return review(
			"Photos could not be saved. Check your connection and retry.",
		);
	}
	const report: Report = {
		...result,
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
