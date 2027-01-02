import { axes } from "./model";

export const pointPages = ["FIRST", "SECOND", "THIRD", "FOURTH"];
const data = (key: string) => "${data." + key + "}";
const form = (key: string) => "${form." + key + "}";
const field = (example: string) => ({ type: "string", __example__: example });
const bool = { type: "boolean", __example__: false };
const string = { type: "string" };
const footer = (
	label: string,
	payload: Record<string, string>,
	complete = false,
) => ({
	type: "Footer",
	label,
	"on-click-action": { name: complete ? "complete" : "data_exchange", payload },
});
const layout = (...children: unknown[]) => ({
	type: "SingleColumnLayout",
	children,
});
const wrap = (...children: unknown[]) =>
	layout({ type: "Form", name: "qa", children });
const scope = {
	panel: field("L08-P034"),
	stage: field("0"),
	revision: field("C03"),
	version: field("0"),
};
const context = Object.fromEntries(Object.keys(scope).map((k) => [k, data(k)]));
const responses = (current: number) =>
	Object.fromEntries(
		pointPages
			.slice(0, current + 1)
			.flatMap((page, i) =>
				["answer", ...axes, "note", "photos"].map((k) => [
					k + i,
					i === current ? form(k) : "${screen." + page + ".form." + k + "}",
				]),
			),
	);
const finish = (id: string, title: string, success: boolean) => ({
	id,
	title,
	terminal: true,
	success,
	data: { summary: field("Inspection saved.") },
	layout: layout(
		{ type: "TextBody", text: data("summary") },
		footer("Back to chat", {}, true),
	),
});
const points = pointPages.map((id, i) => ({
	id,
	title: data("title"),
	data: {
		...scope,
		heading: field("Dimensions and diagonals"),
		instruction: field("Check against the drawing."),
		caption: field("L08-P034 · Rev C03"),
		image: field(""),
		measure: field("Length Δ (mm)"),
		measured: bool,
		geometry: bool,
		reference: field(
			"https://www.worksrecorded.com/deprom-qa/example/tolerances",
		),
		photoHint: field("Photograph deviations and defects."),
	},
	layout: wrap(
		{ type: "TextCaption", text: data("caption") },
		{ type: "TextHeading", text: data("heading") },
		{ type: "TextBody", text: data("instruction") },
		{
			type: "Image",
			src: data("image"),
			height: 114,
			"scale-type": "contain",
			"alt-text": "Illustrative detail",
		},
		{
			type: "EmbeddedLink",
			text: "View tolerances",
			"on-click-action": { name: "open_url", url: data("reference") },
		},
		{
			type: "RadioButtonsGroup",
			name: "answer",
			label: "Result",
			required: true,
			"data-source": [
				{ id: "pass", title: "Pass" },
				{ id: "fail", title: "Fail" },
			],
		},
		{
			type: "TextCaption",
			text: "Record deviations in mm, for example +3 or -2.5. Leave blank if none.",
			visible: data("measured"),
		},
		...axes.map((name, n) => ({
			type: "TextInput",
			name,
			label:
				n === 0
					? data("measure")
					: ["", "Height Δ (mm)", "Width Δ (mm)", "S1 − S2 (mm)"][n],
			"input-type": "text",
			"max-chars": 9,
			required: false,
			visible: data(n === 0 ? "measured" : "geometry"),
		})),
		{
			type: "TextArea",
			name: "note",
			label: "Location or defect",
			required: "`" + form("answer") + " == 'fail'`",
			"max-length": 240,
		},
		{
			type: "PhotoPicker",
			name: "photos",
			label: "Point photos",
			description: data("photoHint"),
			"photo-source": "camera_gallery",
			"min-uploaded-photos": 0,
			"max-uploaded-photos": 2,
			"max-file-size-kb": 5120,
		},
		footer(i === 3 ? "Review inspection" : "Next point", {
			...context,
			...responses(i),
		}),
	),
}));
export const flowDefinition = {
	version: "7.3",
	data_api_version: "3.0",
	routing_model: {
		PANELS: ["CHECKS", "STOP"],
		CHECKS: [pointPages[0], "STOP"],
		...Object.fromEntries(
			pointPages.map((p, i) => [p, [pointPages[i + 1] ?? "REVIEW", "STOP"]]),
		),
		REVIEW: ["DONE", "STOP"],
		DONE: [],
		STOP: [],
	},
	screens: [
		{
			id: "PANELS",
			title: "DEPROM · Factory QA",
			data: {
				project: field("Abbey Street"),
				panels: {
					type: "array",
					items: { type: "object", properties: { id: string, title: string } },
					__example__: [{ id: "L08-P034", title: "L08-P034" }],
				},
			},
			layout: wrap(
				{ type: "TextHeading", text: data("project") },
				{
					type: "Dropdown",
					name: "panel",
					label: "Choose a panel",
					required: true,
					"data-source": data("panels"),
				},
				footer("Choose inspection", { panel: form("panel") }),
			),
		},
		{
			id: "CHECKS",
			title: data("title"),
			data: {
				title: field("L08-P034 · Choose a check"),
				choices: {
					type: "array",
					items: {
						type: "object",
						properties: {
							id: string,
							"main-content": {
								type: "object",
								properties: { title: string, description: string },
							},
							"on-click-action": {
								type: "object",
								properties: {
									name: string,
									payload: {
										type: "object",
										properties: {
											panel: string,
											stage: string,
											revision: string,
											version: string,
										},
									},
								},
							},
						},
					},
					__example__: [
						{
							id: "stage0",
							"main-content": {
								title: "Mould & face",
								description: "Mould, geometry, openings and brick layout",
							},
							"on-click-action": {
								name: "data_exchange",
								payload: {
									panel: "L08-P034",
									stage: "0",
									revision: "C03",
									version: "0",
								},
							},
						},
					],
				},
			},
			layout: layout({
				type: "NavigationList",
				name: "inspection",
				"list-items": data("choices"),
			}),
		},
		...points,
		{
			id: "REVIEW",
			title: "Review inspection",
			data: {
				...scope,
				summary: field("Inspection summary"),
				result: field("Inspection"),
				confirmation: field("review"),
				error: field("Retry"),
				retry: bool,
			},
			layout: wrap(
				{ type: "TextHeading", text: data("result") },
				{ type: "TextBody", text: data("summary") },
				{
					type: "OptIn",
					name: "confirm",
					label: "I performed these checks",
					required: true,
				},
				{ type: "TextBody", text: data("error"), visible: data("retry") },
				footer("Submit inspection", {
					...context,
					...responses(pointPages.length),
					confirm: form("confirm"),
					confirmation: data("confirmation"),
				}),
			),
		},
		finish("DONE", "Inspection saved", true),
		finish("STOP", "Inspection unavailable", false),
	],
};
