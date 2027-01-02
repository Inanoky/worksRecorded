const data = (key: string) => "${data." + key + "}";
const form = (key: string) => "${form." + key + "}";
const field = (example: string) => ({ type: "string", __example__: example });
const fields = (keys: string[]) =>
	Object.fromEntries(keys.map((k) => [k, field(k)]));
const footer = (
	label: string,
	payload: Record<string, string>,
	complete = false,
) => ({
	type: "Footer",
	label,
	"on-click-action": { name: complete ? "complete" : "data_exchange", payload },
});
const body = (key: string) => ({ type: "TextBody", text: data(key) });
const layout = (...children: unknown[]) => ({
	type: "SingleColumnLayout",
	children,
});
const wrap = (...children: unknown[]) =>
	layout({ type: "Form", name: "qa", children });
const entry = ["panel", "stage", "revision", "version"];
const context = Object.fromEntries(entry.map((k) => [k, data(k)]));
const questions = ["q0", "q1", "q2", "q3"];
const inputs = [...questions, "mm", "note", "photos"];
const responses = (previous: boolean) =>
	Object.fromEntries(
		inputs.map((k) => [
			k,
			previous ? "${screen.CHECK.form." + k + "}" : form(k),
		]),
	);
const condition =
	"`" + questions.map((k) => "(" + form(k) + " == 'fail')").join(" || ") + "`";
const options = [
	{ id: "pass", title: "Pass" },
	{ id: "fail", title: "Fail" },
];
const error = { type: "TextBody", text: data("error"), visible: data("retry") };
const errors = {
	error: field("Please check your answers."),
	retry: { type: "boolean", __example__: false },
};
const picture = {
	type: "Image",
	src: data("image"),
	height: 150,
	"scale-type": "contain",
	"alt-text": "Illustrative panel reference",
};
const finish = (id: string, title: string, success: boolean) => ({
	id,
	title,
	terminal: true,
	success,
	data: fields(["summary"]),
	layout: layout(body("summary"), footer("Back to chat", {}, true)),
});
export const flowDefinition = {
	version: "7.3",
	data_api_version: "3.0",
	routing_model: {
		PANELS: ["PANEL", "STOP"],
		PANEL: ["CHECK", "DONE", "STOP"],
		CHECK: ["REVIEW", "STOP"],
		REVIEW: ["DONE", "STOP"],
		DONE: [],
		STOP: [],
	},
	screens: [
		{
			id: "PANELS",
			title: "DEPROM · Factory QA",
			data: {
				project: field("Abbey Street · Demo"),
				panels: {
					type: "array",
					items: {
						type: "object",
						properties: {
							id: { type: "string" },
							title: { type: "string" },
							description: { type: "string" },
						},
					},
					__example__: [
						{
							id: "L08-P034",
							title: "L08-P034",
							description: "Awaiting · Mould & face",
						},
					],
				},
			},
			layout: wrap(
				{ type: "TextHeading", text: data("project") },
				{
					type: "RadioButtonsGroup",
					label: "Choose a panel",
					name: "panel",
					required: true,
					"data-source": data("panels"),
				},
				footer("View panel", { panel: form("panel") }),
			),
		},
		{
			id: "PANEL",
			title: "Panel record",
			data: fields([...entry, "image", "heading", "overview", "steps", "next"]),
			layout: layout(
				{ type: "TextHeading", text: data("heading") },
				picture,
				body("overview"),
				body("steps"),
				footer(data("next"), context),
			),
		},
		{
			id: "CHECK",
			title: data("title"),
			data: {
				...fields([
					...entry,
					...questions,
					"title",
					"image",
					"instruction",
					"measure",
					"photo",
				]),
				...errors,
			},
			layout: wrap(
				body("instruction"),
				picture,
				{
					type: "TextCaption",
					text: "Example detail only. Check the current drawing.",
				},
				...questions.map((k) => ({
					type: "RadioButtonsGroup",
					name: k,
					label: data(k),
					required: true,
					"data-source": options,
				})),
				{
					type: "TextInput",
					label: data("measure"),
					name: "mm",
					required: true,
					"input-type": "number",
					"helper-text": "Enter the actual measurement in millimetres.",
				},
				{
					type: "TextArea",
					name: "note",
					label: "Defect / deviation",
					required: true,
					visible: condition,
					"max-length": 600,
					"helper-text":
						"Describe the defect and where it is. Include a close-up below.",
				},
				{
					type: "PhotoPicker",
					name: "photos",
					label: "Inspection photos",
					description: data("photo"),
					"photo-source": "camera_gallery",
					"min-uploaded-photos": 1,
					"max-uploaded-photos": 4,
					"max-file-size-kb": 5120,
				},
				error,
				footer("Review inspection", { ...context, ...responses(false) }),
			),
		},
		{
			id: "REVIEW",
			title: "Review inspection",
			data: {
				...fields([...entry, "summary", "confirmation", "result"]),
				...errors,
			},
			layout: wrap(
				{ type: "TextHeading", text: data("result") },
				body("summary"),
				{
					type: "OptIn",
					name: "confirm",
					label: "I performed these checks",
					required: true,
				},
				error,
				footer("Submit inspection", {
					...context,
					...responses(true),
					confirm: form("confirm"),
					confirmation: data("confirmation"),
				}),
			),
		},
		finish("DONE", "Panel status", true),
		finish("STOP", "Inspection unavailable", false),
	],
};
