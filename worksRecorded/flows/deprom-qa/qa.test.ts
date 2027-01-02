import { z } from "zod";
import { uploadInspectionPhoto } from "@/flows/sbstomme-construction/work-form-photos";
import { exchange } from "./backend";
import { flowDefinition } from "./definition";
import { progress, sampleBoard, validateCheck } from "./model";
import { authenticatedProject, updateState } from "./store";

jest.mock("./store", () => ({
	authenticatedProject: jest.fn(),
	updateState: jest.fn(),
}));
jest.mock("@/flows/sbstomme-construction/flow-envelope", () => ({
	handleSbStommeFlowEnvelope: jest.fn(),
}));
jest.mock("@/flows/sbstomme-construction/work-form-photos", () => ({
	workFormPhotoSchema: jest
		.requireActual("zod")
		.z.object({ id: jest.requireActual("zod").z.string() }),
	downloadWorkFormPhoto: jest.fn(async () => ({
		bytes: new Uint8Array([5]),
		ext: "jpg",
		mimeType: "image/jpeg",
	})),
	uploadInspectionPhoto: jest.fn(async () => ({
		key: "demo",
		url: "https://example.test/qa.jpg",
	})),
	deleteWorkFormPhotos: jest.fn(),
}));

const fields = {
	panel: "L08-P034",
	stage: "0",
	revision: "C03",
	version: "0",
	mm: "3050",
	q0: "pass",
	q1: "pass",
	q2: "pass",
	q3: "pass",
	photos: [{ id: "sample" }],
};
const run = (screen: string, data: Record<string, unknown>) =>
	exchange({ action: "data_exchange", screen, data, flow_token: "fixture" });
const original = process.env.META_APP_SECRET;
beforeEach(() => {
	process.env.META_APP_SECRET = "test";
	jest.clearAllMocks();
	const board = sampleBoard("Test");
	const p = {
		name: board.name,
		inspector: { id: "user", firstName: "QA", lastName: "User" },
		state: { ...board, version: 0, images: Array(6).fill("image") },
	};
	(authenticatedProject as jest.Mock).mockResolvedValue(p);
	(updateState as jest.Mock).mockImplementation(async (_project, next) => {
		p.state = next;
		return true;
	});
});
afterAll(() => {
	if (original === undefined) delete process.env.META_APP_SECRET;
	else process.env.META_APP_SECRET = original;
});
it("offers only eligible stages and preserves the earlier defect", () => {
	const { panels, reports } = sampleBoard("Test");
	expect(panels.map((p) => progress(p, reports).status)).toEqual([
		"Passed",
		"In progress",
		"Hold",
		"Awaiting",
		"Awaiting",
	]);
	expect(progress(panels[4], reports).total).toBe(4);
	expect(progress(panels[2], reports).next?.index).toBe(1);
	const repeat = {
		...reports[reports.length - 1],
		answers: [...reports[0].answers],
		id: "retested",
	};
	const res = progress(panels[2], [...reports, repeat]);
	expect(res.next?.index).toBe(2);
	expect(res.history).toHaveLength(3);
	expect(res.history[1].answers[2]).toBe("fail");
});
it("rejects stale, incomplete and out-of-order inspections", () => {
	const { panels, reports } = sampleBoard("Test");
	for (const bad of [
		{ stage: "1" },
		{ revision: "C01" },
		{ version: "3" },
		{ q2: "fail" },
		{ q1: "" },
		{ mm: "-5" },
		{ mm: "0" },
	]) {
		expect(validateCheck(panels[3], reports, { ...fields, ...bad })).toBeNull();
	}
});
it("starts from authenticated panel context and requires photos", async () => {
	expect(flowDefinition.screens.map((s) => s.id)).toEqual(
		Object.keys(flowDefinition.routing_model),
	);
	expect(await exchange({ action: "ping" })).toEqual({
		data: { status: "active" },
	});
	expect(
		await exchange({ action: "INIT", flow_token: "fixture" }),
	).toMatchObject({ screen: "PANELS" });
	expect(await run("PANELS", fields)).toMatchObject({ screen: "PANEL" });
	expect(await run("PANEL", fields)).toMatchObject({ screen: "CHECK" });
	expect(await run("CHECK", { ...fields, photos: [] })).toMatchObject({
		status: 427,
	});
	expect(await run("CHECK", { ...fields, panel: "wrong" })).toMatchObject({
		screen: "STOP",
	});
	(authenticatedProject as jest.Mock).mockResolvedValueOnce(null);
	expect(await run("CHECK", fields)).toMatchObject({ screen: "STOP" });
});
it("binds the review, saves the photo and holds the panel exactly once", async () => {
	const defect = { ...fields, q2: "fail", note: "Recess is misaligned" };
	const { data } = z
		.object({ data: z.object({ confirmation: z.string() }) })
		.parse(await run("CHECK", defect));
	const submit = { ...defect, ...data, confirm: true };
	expect(await run("REVIEW", { ...submit, mm: "20" })).toMatchObject({
		screen: "STOP",
	});
	expect(updateState).not.toHaveBeenCalled();
	expect(await run("REVIEW", submit)).toMatchObject({ screen: "DONE" });
	expect(await run("REVIEW", submit)).toMatchObject({ screen: "DONE" });
	expect(updateState).toHaveBeenCalledTimes(1);
	expect(uploadInspectionPhoto).toHaveBeenCalledTimes(1);
	expect(
		(updateState as jest.Mock).mock.calls[0][1].reports.at(-1),
	).toMatchObject({
		note: defect.note,
		photos: ["https://example.test/qa.jpg"],
		panel: fields.panel,
	});
});
