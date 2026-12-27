import { pageItem } from "../darbinieks-navigation";
import { photoBatchLimit, photoSerialLength } from "./photo-model";

export const instrumentMenuItems = [
	pageItem("register-tool", "Pievienot instrumentu"),
	pageItem("move-tools", "Pārvietot instrumentu"),
	pageItem("transfer-history", "Mani pieprasījumi"),
];

const textField = (__example__: string) => ({ type: "string", __example__ });
const boolField = (__example__: boolean) => ({ type: "boolean", __example__ });

const project = { id: "project", title: "Testa objekts", description: "" };
const tool = {
	id: "tool:1",
	title: "Urbjmašīna",
	description: "1234 · Noliktava",
};
function options(...examples: (typeof tool)[]) {
	return {
		type: "array",
		items: {
			type: "object",
			properties: {
				id: { type: "string" },
				title: { type: "string" },
				description: { type: "string" },
			},
		},
		__example__: examples,
	};
}

function footer(
	label: string,
	payload: Record<string, string>,
	enabled?: string,
) {
	return {
		type: "Footer",
		label,
		...(enabled ? { enabled } : {}),
		"on-click-action": { name: "data_exchange", payload },
	};
}

export const transferFlowRoutes = {
	TOOL_MENU: ["TOOL_ADD", "TOOL_MOVE", "TOOL_REQUESTS"],
	TOOL_ADD: ["TOOL_REGISTER", "TOOL_CHECK"],
	TOOL_MOVE: ["TOOL_CHECK", "TOOL_APPROVER", "TOOL_REVIEW"],
	TOOL_CHECK: ["TOOL_REGISTER", "TOOL_APPROVER", "TOOL_REVIEW"],
	TOOL_APPROVER: ["TOOL_REVIEW"],
	TOOL_REGISTER: ["TOOL_SUBMITTED"],
	TOOL_REVIEW: ["TOOL_SUBMITTED"],
	TOOL_REQUESTS: [],
	TOOL_SUBMITTED: [],
};

const state = textField("{}");
const message = textField("Izvēlieties instrumentu vai pievienojiet foto.");
const caption = { type: "TextBody", text: "${data.message}" };
const destination = {
	type: "Dropdown",
	name: "destination",
	label: "Pārvietot",
	"data-source": "${data.destinations}",
	required: true,
};
const approver = {
	type: "Dropdown",
	name: "approver",
	label: "Apstiprinošais objekts",
	"data-source": "${data.projects}",
	required: true,
};
const picker = {
	type: "PhotoPicker",
	name: "photos",
	label: "Instrumenta etiķete",
	"photo-source": "camera_gallery",
	"min-uploaded-photos": 0,
	"max-uploaded-photos": 1,
	"max-file-size-kb": 10240,
};
const field = (name: string, label: string, max = 80) => ({
	type: "TextInput",
	name,
	label,
	"input-type": "text",
	"max-chars": max,
	required: false,
});
const link = (
	text: string,
	payload: Record<string, string>,
	visible?: string,
) => ({
	type: "EmbeddedLink",
	text,
	...(visible ? { visible } : {}),
	"on-click-action": { name: "data_exchange", payload },
});
const base = { state: "${data.state}" };
const selection = {
	...base,
	tool: "${form.tool}",
	query: "${form.query}",
	kept: "${form.kept}",
	destination: "${form.destination}",
	photos: "${form.photos}",
};
const registerFields = [
	"name",
	"manufacturer",
	"model",
	"serial",
	"destination",
	"approver",
];
const init = (fields: string[]) => ({
	type: "object",
	properties: Object.fromEntries(
		fields.map((key) => [key, { type: "string" }]),
	),
	__example__: {},
});
const needsApprover =
	"`(${data.multiple} == true) && ((${form.destination} == 'warehouse') || (${form.destination} == 'repair'))`";

export const transferFlowScreens = [
	{
		id: "TOOL_ADD",
		title: "Pievienot instrumentu",
		data: { state, message },
		layout: {
			type: "SingleColumnLayout",
			children: [
				{
					type: "Form",
					name: "add",
					children: [
						caption,
						picker,
						footer("Turpināt", {
							choice: "read-label",
							...base,
							photos: "${form.photos}",
						}),
					],
				},
			],
		},
	},
	{
		id: "TOOL_REGISTER",
		title: "Pievienot instrumentu",
		data: {
			state,
			message,
			destinations: options(project),
			projects: options(project),
			multiple: boolField(false),
			init_values: init(registerFields),
		},
		layout: {
			type: "SingleColumnLayout",
			children: [
				{
					type: "Form",
					name: "registration",
					"init-values": "${data.init_values}",
					children: [
						caption,
						{ ...field("name", "Nosaukums", 100), required: true },
						field("manufacturer", "Ražotājs"),
						field("model", "Modelis"),
						{
							...field("serial", "Sērijas numurs", photoSerialLength),
							required: true,
						},
						{ ...destination, label: "Atrašanās vieta" },
						{ ...approver, visible: needsApprover, required: needsApprover },
						footer("Iesniegt pievienošanai", {
							choice: "register",
							...base,
							...Object.fromEntries(
								registerFields.map((key) => [key, "${form." + key + "}"]),
							),
						}),
					],
				},
			],
		},
	},
	{
		id: "TOOL_MOVE",
		title: "Pārvietot instrumentu",
		data: {
			state,
			message,
			tools: options(tool),
			destinations: options(project),
			has_tools: boolField(true),
			search_label: textField("Meklēt"),
			selected: options(tool),
			has_selected: boolField(false),
			init_values: {
				type: "object",
				properties: {
					query: { type: "string" },
					destination: { type: "string" },
					kept: { type: "array", items: { type: "string" } },
				},
				__example__: { kept: ["tool:1"] },
			},
		},
		layout: {
			type: "SingleColumnLayout",
			children: [
				{
					type: "Form",
					name: "move",
					"init-values": "${data.init_values}",
					children: [
						caption,
						{
							...picker,
							label: "Instrumentu foto",
							"max-uploaded-photos": photoBatchLimit,
							description: "Līdz 10 foto ar salasāmiem sērijas numuriem.",
						},
						{ type: "TextSubheading", text: "Izvēlēties manuāli" },
						{
							type: "CheckboxGroup",
							name: "kept",
							label: "Atlasītie instrumenti",
							"data-source": "${data.selected}",
							visible: "${data.has_selected}",
						},
						{
							...field("query", "Meklēt instrumentu"),
							"helper-text": "Nosaukums, modelis vai sērijas numurs",
						},
						link("${data.search_label}", {
							choice: "filter-tools",
							...selection,
						}),
						{
							type: "Dropdown",
							name: "tool",
							label: "Instruments",
							required: false,
							visible: "${data.has_tools}",
							"data-source": "${data.tools}",
						},
						link(
							"+ Pievienot vēl vienu",
							{ choice: "append-tool", ...selection },
							"${data.has_tools}",
						),
						{ ...destination, required: false },
						footer("Turpināt", { choice: "continue-move", ...selection }),
					],
				},
			],
		},
	},
	{
		id: "TOOL_CHECK",
		title: "${data.title}",
		data: {
			state,
			message,
			title: textField("Precizēt instrumentu"),
			button: textField("Turpināt"),
			checking: boolField(false),
			can_skip: boolField(false),
			can_add: boolField(false),
			can_pick: boolField(false),
			matches: options(tool),
			init_values: init(["serial"]),
		},
		layout: {
			type: "SingleColumnLayout",
			children: [
				{
					type: "Form",
					name: "check",
					"init-values": "${data.init_values}",
					children: [
						caption,
						{
							type: "Dropdown",
							label: "Izvēlieties instrumentu",
							name: "match",
							visible: "${data.can_pick}",
							"data-source": "${data.matches}",
						},
						{
							...field("serial", "Sērijas numurs", photoSerialLength),
							visible: "${data.checking}",
						},
						link(
							"Pievienot instrumentu",
							{ choice: "add-unmatched", ...base, serial: "${form.serial}" },
							"${data.can_add}",
						),
						link(
							"Izlaist šo instrumentu",
							{ choice: "skip-match", ...base },
							"${data.can_skip}",
						),
						footer("${data.button}", {
							choice: "resolve",
							...base,
							serial: "${form.serial}",
							match: "${form.match}",
						}),
					],
				},
			],
		},
	},
	{
		id: "TOOL_APPROVER",
		title: "Pārvietot instrumentu",
		data: { state, message, projects: options(project) },
		layout: {
			type: "SingleColumnLayout",
			children: [
				{
					type: "Form",
					name: "approval",
					children: [
						caption,
						approver,
						footer("Turpināt", {
							choice: "choose-approver",
							...base,
							approver: "${form.approver}",
						}),
					],
				},
			],
		},
	},
	{
		id: "TOOL_REVIEW",
		title: "Pārskatīt pieprasījumu",
		data: {
			draft_id: textField("draft"),
			destination: textField("Uz Testa objektu"),
			items: textField("Urbjmašīna · 1234 · Noliktava"),
			message: textField("Pieprasījumu izskatīs vadītājs."),
			can_submit: boolField(true),
		},
		layout: {
			type: "SingleColumnLayout",
			children: [
				{ type: "TextSubheading", text: `\${data.destination}` },
				{ type: "TextBody", text: `\${data.items}` },
				{ type: "TextBody", text: `\${data.message}` },
				footer(
					"Iesniegt",
					{ choice: "submit", draft_id: `\${data.draft_id}` },
					`\${data.can_submit}`,
				),
			],
		},
	},
	...[
		{ id: "TOOL_REQUESTS", title: "Mani pieprasījumi" },
		{ id: "TOOL_SUBMITTED", title: "Instrumentu pieprasījums" },
	].map(({ id, title }) => ({
		id,
		title,
		terminal: true,
		success: true,
		data: { message: textField("Gaida apstiprinājumu") },
		layout: {
			type: "SingleColumnLayout",
			children: [
				{ type: "TextBody", text: `\${data.message}` },
				{
					type: "Footer",
					label: "Aizvērt",
					"on-click-action": { name: "complete", payload: {} },
				},
			],
		},
	})),
];
