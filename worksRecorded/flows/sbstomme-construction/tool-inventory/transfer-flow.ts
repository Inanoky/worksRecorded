import {
	photoBatchLimit,
	photoReviewSlots,
	photoSerialLength,
} from "./photo-model";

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
	TOOL_MENU: ["TOOL_PHOTO_CAPTURE", "TOOL_SEARCH", "TOOL_REQUESTS"],
	TOOL_PHOTO_CAPTURE: ["TOOL_PHOTO_REVIEW"],
	TOOL_PHOTO_REVIEW: ["TOOL_REVIEW"],
	TOOL_SEARCH: ["TOOL_SELECT"],
	TOOL_SELECT: ["TOOL_REVIEW"],
	TOOL_REVIEW: ["TOOL_SUBMITTED"],
	TOOL_REQUESTS: [],
	TOOL_SUBMITTED: [],
};

const showPhotos = Object.fromEntries(
	photoReviewSlots.map((i) => [`show_${i}`, boolField(i === 1)]),
);
const batchIdExample = "d7d2c026-15cc-46de-aebf-0d7b99bca56a";

const photoForm = {
	destination: `\${form.destination}`,
	...Object.fromEntries(
		photoReviewSlots.map((i) => [`tool_${i}`, `\${form.tool_${i}}`]),
	),
};

const photoReviewPayload = {
	batch_id: `\${data.batch_id}`,
	review_page: `\${data.review_page}`,
	selections: `\${data.selections}`,
	...photoForm,
};

function photoLink(text: string, choice: string, visible: string) {
	return {
		type: "EmbeddedLink",
		text,
		visible,
		"on-click-action": {
			name: "data_exchange",
			payload: { choice, ...photoReviewPayload },
		},
	};
}

const photoScreens = [
	{
		id: "TOOL_PHOTO_CAPTURE",
		title: "Fotografēt instrumentus",
		data: {
			capture_id: textField(batchIdExample),
			message: textField(
				"Fotografējiet etiķetes tuvumā, lai sērijas numuri būtu salasāmi.",
			),
		},
		layout: {
			type: "SingleColumnLayout",
			children: [
				{
					type: "Form",
					name: "capture",
					children: [
						{ type: "TextBody", text: `\${data.message}` },
						{
							type: "PhotoPicker",
							name: "photos",
							label: "Instrumentu etiķetes",
							description:
								"Vienā foto drīkst būt vairākas etiķetes ar salasāmiem sērijas numuriem.",
							"photo-source": "camera_gallery",
							"min-uploaded-photos": 1,
							"max-uploaded-photos": photoBatchLimit,
							"max-file-size-kb": 10240,
						},
						{
							type: "TextCaption",
							text: `Varat pievienot līdz ${photoBatchLimit} foto. Vairāku foto apstrāde var aizņemt ilgāku laiku.`,
						},
						footer("Nolasīt sērijas numurus", {
							choice: "scan-photo-transfer",
							capture_id: `\${data.capture_id}`,
							photos: `\${form.photos}`,
						}),
					],
				},
			],
		},
	},
	{
		id: "TOOL_PHOTO_REVIEW",
		title: "Pārbaudīt instrumentus",
		data: {
			batch_id: textField(batchIdExample),
			message: textField("Pārbaudiet instrumentus un izvēlieties galamērķi."),
			can_select: boolField(true),
			can_correct: boolField(true),
			correcting: boolField(false),
			edit_choice: textField("edit-photo-serial"),
			edit_label: textField("Labot sērijas numuru"),
			review_page: { type: "number", __example__: 0 },
			selections: {
				type: "array",
				items: {
					type: "object",
					properties: { id: { type: "string" }, tool: { type: "string" } },
				},
				__example__: [{ id: "1", tool: tool.id }],
			},
			has_more_results: boolField(false),
			more_results_label: textField("Nākamie rezultāti"),
			footer_enabled: boolField(true),
			footer_label: textField("Pārskatīt pārvietošanu"),
			footer_choice: textField("review-photo-transfer"),
			destinations: options(project),
			photos: options({ id: "1", title: "Foto 1", description: "1234" }),
			...showPhotos,
			...Object.fromEntries(
				photoReviewSlots.map((i) => [
					`options_${i}`,
					options(
						{ id: "skip", title: "Izlaist instrumentu", description: "" },
						tool,
					),
				]),
			),
			...Object.fromEntries(
				photoReviewSlots.map((i) => [
					`label_${i}`,
					textField(`Foto ${i} · 1234`),
				]),
			),
			init_values: {
				type: "object",
				properties: Object.fromEntries(
					[
						...Object.keys(photoForm),
						"correction_photo",
						"correction_serial",
					].map((key) => [key, { type: "string" }]),
				),
				__example__: Object.fromEntries(
					photoReviewSlots.map((i) => [
						`tool_${i}`,
						i === 1 ? tool.id : "skip",
					]),
				),
			},
		},
		layout: {
			type: "SingleColumnLayout",
			children: [
				{
					type: "Form",
					name: "matches",
					"init-values": `\${data.init_values}`,
					children: [
						{ type: "TextBody", text: `\${data.message}` },
						photoLink(
							`\${data.edit_label}`,
							`\${data.edit_choice}`,
							`\${data.can_correct}`,
						),
						{
							type: "Dropdown",
							name: "correction_photo",
							label: "Labojamais nolasījums",
							"data-source": `\${data.photos}`,
							visible: `\${data.correcting}`,
						},
						{
							type: "TextInput",
							name: "correction_serial",
							label: "Sērijas numurs",
							"input-type": "text",
							"max-chars": photoSerialLength,
							visible: `\${data.correcting}`,
						},
						...photoReviewSlots.map((i) => ({
							type: "Dropdown",
							name: `tool_${i}`,
							label: `\${data.label_${i}}`,
							"data-source": `\${data.options_${i}}`,
							visible: `\${data.show_${i}}`,
						})),
						{
							type: "Dropdown",
							name: "destination",
							label: "Galamērķis",
							"data-source": `\${data.destinations}`,
							visible: `\${data.can_select}`,
						},
						photoLink(
							`\${data.more_results_label}`,
							"next-photo-results",
							`\${data.has_more_results}`,
						),
						footer(
							`\${data.footer_label}`,
							{
								choice: `\${data.footer_choice}`,
								correction_photo: `\${form.correction_photo}`,
								correction_serial: `\${form.correction_serial}`,
								...photoReviewPayload,
							},
							`\${data.footer_enabled}`,
						),
					],
				},
			],
		},
	},
];

export const transferFlowScreens = [
	...photoScreens,
	{
		id: "TOOL_SEARCH",
		title: "Meklēt instrumentus",
		data: {},
		layout: {
			type: "SingleColumnLayout",
			children: [
				{
					type: "Form",
					name: "search",
					children: [
						{
							type: "TextInput",
							name: "query",
							label: "Meklēt",
							"helper-text": "Nosaukums, modelis vai sērijas numurs",
							"input-type": "text",
							"max-chars": 80,
							required: false,
						},
						footer("Meklēt", { choice: "search", query: `\${form.query}` }),
					],
				},
			],
		},
	},
	{
		id: "TOOL_SELECT",
		title: "Pārvietot instrumentus",
		data: {
			tools: options(tool),
			destinations: options(project),
			message: textField("Atlasiet instrumentus un galamērķi."),
			has_tools: boolField(true),
			query: textField("urbi"),
		},
		layout: {
			type: "SingleColumnLayout",
			children: [
				{
					type: "Form",
					name: "selection",
					children: [
						{ type: "TextBody", text: `\${data.message}` },
						{
							type: "CheckboxGroup",
							name: "tools",
							label: "Instrumenti",
							"data-source": `\${data.tools}`,
							"max-selected-items": 10,
							visible: `\${data.has_tools}`,
						},
						{
							type: "Dropdown",
							name: "destination",
							label: "Galamērķis",
							"data-source": `\${data.destinations}`,
							visible: `\${data.has_tools}`,
						},
						footer(
							"Pārskatīt",
							{
								choice: "preview",
								tools: `\${form.tools}`,
								destination: `\${form.destination}`,
								query: `\${data.query}`,
							},
							`\${data.has_tools}`,
						),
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
		{ id: "TOOL_SUBMITTED", title: "Pārvietošanas pieprasījums" },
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
