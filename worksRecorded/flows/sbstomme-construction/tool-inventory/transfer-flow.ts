import { pageItem } from "../darbinieks-navigation";
import { photoSerialLength } from "./photo-model";

export const instrumentMenuItems = [
	pageItem("register-tool", "Pievienot instrumentu"),
	pageItem("move-tools", "Pārvietot instrumentu"),
];

const textField = (__example__: string) => ({ type: "string", __example__ });
const boolField = (__example__: boolean) => ({ type: "boolean", __example__ });

const project = { id: "project", title: "Testa objekts", description: "" };
function options(...examples: (typeof project)[]) {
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

function footer(label: string, payload: Record<string, string>) {
	return {
		type: "Footer",
		label,
		"on-click-action": { name: "data_exchange", payload },
	};
}

export const instrumentMenuScreen = {
	id: "TOOL_MENU",
	title: "${data.title}",
	data: { title: textField("Instrumenti") },
	layout: {
		type: "SingleColumnLayout",
		children: [
			{
				type: "EmbeddedLink",
				text: "Pievienot instrumentu",
				"on-click-action": {
					name: "data_exchange",
					payload: { choice: "register-tool" },
				},
			},
			{
				type: "EmbeddedLink",
				text: "Pārvietot instrumentu",
				"on-click-action": {
					name: "open_url",
					url: "https://www.worksrecorded.com/sb-stomme/instrumenti/parvietot",
				},
			},
		],
	},
};

export const transferFlowRoutes = {
	TOOL_MENU: ["TOOL_PHOTO"],
	TOOL_PHOTO: ["TOOL_ADD"],
	TOOL_ADD: ["TOOL_REGISTER", "TOOL_CHECK"],
	TOOL_CHECK: ["TOOL_REGISTER"],
	TOOL_REGISTER: ["TOOL_SUBMITTED"],
	TOOL_SUBMITTED: [],
};

const state = textField("{}");
const message = textField(
	"Pievienojiet instrumenta etiķetes foto vai turpiniet bez foto.",
);
const caption = { type: "TextBody", text: "${data.message}" };
const destination = {
	type: "Dropdown",
	name: "destination",
	label: "Atrašanās vieta",
	"data-source": "${data.destinations}",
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
const base = { state: "${data.state}" };
const registerFields = [
	"name",
	"manufacturer",
	"model",
	"serial",
	"destination",
];
const init = (fields: string[]) => ({
	type: "object",
	properties: Object.fromEntries(
		fields.map((key) => [key, { type: "string" }]),
	),
	__example__: {},
});

export const transferFlowScreens = [
	{
		id: "TOOL_PHOTO",
		title: "Fotografēt instrumentu",
		data: { state },
		layout: {
			type: "SingleColumnLayout",
			children: [
				{
					type: "Form",
					name: "instrument",
					children: [
						{
							...picker,
							name: "instrument_photo",
							label: "Instrumenta foto",
							description:
								"Nofotografējiet visu instrumentu. Šis foto būs redzams instrumentu sarakstā.",
						},
						{
							type: "Footer",
							label: "Turpināt",
							"on-click-action": {
								name: "navigate",
								next: { type: "screen", name: "TOOL_ADD" },
								payload: {
									...base,
									message:
										"Nofotografējiet etiķeti tuvplānā, lai nolasītu sērijas numuru, vai turpiniet bez foto un ievadiet numuru manuāli.",
								},
							},
						},
					],
				},
			],
		},
	},
	{
		id: "TOOL_ADD",
		title: "Fotografēt sērijas numuru",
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
		title: "Instrumenta dati",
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
						destination,
						footer("Pievienot", {
							choice: "register",
							...base,
							instrument_photo: "${screen.TOOL_PHOTO.form.instrument_photo}",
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
		id: "TOOL_CHECK",
		title: "${data.title}",
		data: {
			state,
			message,
			title: textField("Apstrādā foto"),
			button: textField("Atjaunot"),
		},
		layout: {
			type: "SingleColumnLayout",
			children: [
				caption,
				footer("${data.button}", { choice: "resolve", ...base }),
			],
		},
	},
	{
		id: "TOOL_SUBMITTED",
		title: "Instrumenti",
		terminal: true,
		success: true,
		data: { message: textField("Instruments pievienots · Urbjmašīna") },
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
	},
];
