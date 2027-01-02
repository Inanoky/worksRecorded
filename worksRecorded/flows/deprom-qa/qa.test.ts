import { z } from "zod";
import {
	deleteWorkFormPhotos,
	uploadInspectionPhoto,
} from "@/flows/sbstomme-construction/work-form-photos";
import { exchange } from "./backend";
import { flowDefinition, pointPages } from "./definition";
import { progress, reportSchema, sampleBoard, stages } from "./model";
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
	answer0: "pass",
	answer1: "pass",
	answer2: "pass",
	answer3: "pass",
	photos1: [{ id: "sample" }],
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
		siteId: "site",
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
const response = z.object({ screen: z.string(), data: z.record(z.unknown()) });
it("offers an ID-only dropdown, then a radio button list of applicable inspections", async () => {
	expect(flowDefinition.screens.map((s) => s.id)).toEqual(
		Object.keys(flowDefinition.routing_model),
	);
	expect(await exchange({ action: "ping" })).toEqual({
		data: { status: "active" },
	});
	const init = response.parse(
		await exchange({ action: "INIT", flow_token: "fixture" }),
	);
	expect(init.screen).toBe("PANELS");
	expect(init.data.panels).toEqual(
		sampleBoard("Test").panels.map(({ id }) => ({ id, title: id })),
	);
	expect(JSON.stringify(flowDefinition.screens[0])).toContain('"Dropdown"');
	const checks = JSON.stringify(flowDefinition.screens[1]);
	expect(checks).toContain('"RadioButtonsGroup"');
	expect(checks).toContain(`"stage":"\${form.inspection}"`);
	expect(checks).not.toContain("NavigationList");
	const menu = z.object({
		screen: z.literal("CHECKS"),
		data: z
			.object({
				panel: z.string(),
				revision: z.string(),
				version: z.string(),
				options: z.array(
					z
						.object({ id: z.string(), title: z.string().min(1).max(30) })
						.strict(),
				),
			})
			.strict(),
	});
	for (const panel of ["L08-P034", "L08-P035", "L08-P031"]) {
		const { data } = menu.parse(await run("PANELS", { panel }));
		const { options, ...scope } = data;
		expect(options.map((item) => item.id)).toEqual(
			panel === "L08-P035" ? ["0", "1", "2", "4"] : ["0", "1", "2", "3", "4"],
		);
		for (const item of options) {
			expect(await run("CHECKS", { ...scope, stage: item.id })).toMatchObject({
				screen: "FIRST",
				data: { panel, stage: item.id },
			});
		}
	}
});
it.each([0, 1, 2, 3, 4])(
	"shows the four points separately in group %d with contextual tolerance links",
	async (stage) => {
		const inputs = { ...fields, stage: String(stage) };
		let page = await run("CHECKS", inputs);
		for (const [i, check] of stages[stage].checks.entries()) {
			expect(page).toMatchObject({
				screen: pointPages[i],
				data: {
					heading: check.title,
					measured: !!check.measure,
					geometry: !!check.geometry,
					reference:
						"https://www.worksrecorded.com/deprom-qa/site/tolerances?stage=" +
						stage +
						"&point=" +
						i,
				},
			});
			const schema = JSON.stringify(flowDefinition.screens[i + 2]);
			expect(schema.match(/RadioButtonsGroup/g)).toHaveLength(1);
			expect(schema).toContain('"PhotoPicker"');
			expect(schema).toContain('"EmbeddedLink"');
			page = await run(pointPages[i], inputs);
		}
		expect(page).toMatchObject({ screen: "REVIEW" });
		expect(updateState).not.toHaveBeenCalled();
	},
);
it("blocks stale versions, invalid stages, inapplicable windows, invalid tokens and skipped answers", async () => {
	for (const bad of [
		{ stage: "7" },
		{ stage: "3", panel: "L08-P035" },
		{ revision: "C01" },
		{ version: "3" },
		{ panel: "unknown" },
	]) {
		expect(await run("CHECKS", { ...fields, ...bad })).toMatchObject({
			screen: "STOP",
		});
	}
	expect(await run("THIRD", { ...fields, answer1: undefined })).toMatchObject({
		status: 427,
	});
	(authenticatedProject as jest.Mock).mockResolvedValueOnce(null);
	expect(await run("PANELS", fields)).toMatchObject({ screen: "STOP" });
});
it("validates notes, deviations and evidence on the relevant page", async () => {
	for (const input of [
		{ mm1: "-3.456" },
		{ width1: "NaN" },
		{ diagonal1: "4mm" },
		{ answer1: "fail" },
		{ height1: "-3", photos1: [] },
		{ answer1: "fail", note1: "Corner", photos1: [] },
	]) {
		expect(await run("SECOND", { ...fields, ...input })).toMatchObject({
			status: 427,
		});
	}
	expect(
		await run("SECOND", { ...fields, mm1: "0", photos1: [] }),
	).toMatchObject({ screen: "THIRD" });
	expect(await run("FOURTH", { ...fields, photos1: [] })).toMatchObject({
		status: 427,
	});
	expect(
		await run("FIRST", { ...fields, stage: "1", mm0: "+5" }),
	).toMatchObject({ status: 427 });
	expect(
		await run("FIRST", {
			...fields,
			stage: "1",
			mm0: "+5",
			photos0: [{ id: "rebar" }],
		}),
	).toMatchObject({ screen: "SECOND" });
});
it("keeps signed measurements and per-point photos, binds the review and saves only once", async () => {
	const defect = {
		...fields,
		answer1: "fail",
		note1: "North end",
		mm1: "+4",
		height1: "-2,5",
		width1: "0",
		diagonal1: "-18",
		photos2: [{ id: "opening" }],
		mm2: "3",
	};
	const { data } = response.parse(await run("FOURTH", defect));
	expect(data.summary).toContain(
		"Length +4 mm · Height -2.5 mm · Width 0 mm · S1 − S2 -18 mm",
	);
	const submit = { ...defect, confirmation: data.confirmation, confirm: true };
	for (const edited of [
		{ width1: "-2" },
		{ photos1: [{ id: "different" }] },
		{ stage: "4" },
		{ confirm: false },
	]) {
		expect(await run("REVIEW", { ...submit, ...edited })).toMatchObject({
			screen: "STOP",
		});
	}
	expect(updateState).not.toHaveBeenCalled();
	(uploadInspectionPhoto as jest.Mock)
		.mockResolvedValueOnce({ url: "https://example.test/first.jpg" })
		.mockResolvedValueOnce({ url: "https://example.test/second.jpg" });
	expect(await run("REVIEW", submit)).toMatchObject({ screen: "DONE" });
	expect(await run("REVIEW", submit)).toMatchObject({ screen: "DONE" });
	expect(updateState).toHaveBeenCalledTimes(1);
	expect(uploadInspectionPhoto).toHaveBeenCalledTimes(2);
	const report = reportSchema.parse(
		(updateState as jest.Mock).mock.calls[0][1].reports.at(-1),
	);
	expect(report.points?.[1]).toEqual({
		note: "North end",
		deviations: { mm: 4, height: -2.5, width: 0, diagonal: -18 },
		photos: ["https://example.test/first.jpg"],
	});
	expect(report.points?.[2]).toMatchObject({
		deviations: { mm: 3 },
		photos: ["https://example.test/second.jpg"],
	});
	expect(report.photos).toHaveLength(2);
});
it("prioritises holds even when an earlier inspection is still pending", () => {
	const board = sampleBoard("Test");
	const report = { ...board.reports[8], panel: fields.panel, stage: 4 };
	const changed = progress(board.panels[3], [report]);
	expect(changed.status).toBe("Hold");
	expect(changed.next?.index).toBe(4);
	expect(changed.completed).toBe(0);
});
it("keeps existing measurement reports readable", () => {
	const board = sampleBoard("Test");
	expect(reportSchema.parse(board.reports[0]).mm).toBe(3150);
});
it("passes each point's own photo and measurements through every later page", () => {
	const screens = JSON.parse(JSON.stringify(flowDefinition.screens));
	for (const [i, id] of [...pointPages, "REVIEW"].entries()) {
		const page = screens.find((s: { id: string }) => s.id === id);
		const payload =
			page.layout.children[0].children.at(-1)["on-click-action"].payload;
		for (const [j, source] of pointPages.entries()) {
			for (const field of [
				"answer",
				"photos",
				"note",
				"mm",
				"height",
				"width",
				"diagonal",
			]) {
				const key = field + j;
				if (j > i) expect(payload[key]).toBeUndefined();
				else
					expect(payload[key]).toBe(
						j === i
							? "${form." + field + "}"
							: "${screen." + source + ".form." + field + "}",
					);
			}
		}
	}
});
it("removes a partial upload and leaves report history alone until the user can retry", async () => {
	const data = { ...fields, photos3: [{ id: "extra" }] };
	const review = response.parse(await run("FOURTH", data));
	(uploadInspectionPhoto as jest.Mock)
		.mockResolvedValueOnce({
			key: "stored",
			url: "https://example.test/ok.jpg",
		})
		.mockRejectedValueOnce(Error("offline"));
	expect(
		await run("REVIEW", {
			...data,
			confirm: true,
			confirmation: review.data.confirmation,
		}),
	).toMatchObject({ screen: "REVIEW", data: { retry: true } });
	expect(deleteWorkFormPhotos).toHaveBeenCalledWith([
		{ key: "stored", url: "https://example.test/ok.jpg" },
	]);
	expect(updateState).not.toHaveBeenCalled();
});
