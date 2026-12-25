import { photoBatchLimit } from "./photo-model";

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
	TOOL_MENU: [
		"TOOL_PHOTO_CAPTURE",
		"TOOL_PHOTO_BATCHES",
		"TOOL_SEARCH",
		"TOOL_REQUESTS",
	],
	TOOL_PHOTO_CAPTURE: ["TOOL_PHOTO_PENDING", "TOOL_PHOTO_RESULTS"],
	TOOL_PHOTO_BATCHES: ["TOOL_PHOTO_PENDING", "TOOL_PHOTO_RESULTS"],
	TOOL_PHOTO_PENDING: ["TOOL_PHOTO_RESULTS"],
	TOOL_PHOTO_RESULTS: ["TOOL_PHOTO_SELECT"],
	TOOL_PHOTO_SELECT: ["TOOL_REVIEW"],
	TOOL_SEARCH: ["TOOL_SELECT"],
	TOOL_SELECT: ["TOOL_REVIEW"],
	TOOL_REVIEW: ["TOOL_SUBMITTED"],
	TOOL_REQUESTS: [],
	TOOL_SUBMITTED: [],
};

const photoSlots = Array.from({ length: photoBatchLimit }, (_, i) => i + 1);
const showPhotos = Object.fromEntries(
	photoSlots.map((i) => [`show_${i}`, boolField(i === 1)]),
);
const batchIdExample = "d7d2c026-15cc-46de-aebf-0d7b99bca56a";

function initValues(prefix: string, example: string, remaining = "") {
	return {
		type: "object",
		properties: Object.fromEntries(
			photoSlots.map((i) => [`${prefix}_${i}`, { type: "string" }]),
		),
		__example__: Object.fromEntries(
			photoSlots.map((i) => [`${prefix}_${i}`, i === 1 ? example : remaining]),
		),
	};
}

function photoFormPayload(prefix: string) {
	return Object.fromEntries(
		photoSlots.map((i) => [`${prefix}_${i}`, `\${form.${prefix}_${i}}`]),
	);
}

const photoScreens = [
	{
		id: "TOOL_PHOTO_CAPTURE",
		title: "Fotografēt instrumentus",
		data: {
			capture_id: textField(batchIdExample),
			message: textField(
				"Pietuviniet etiķeti, lai sērijas numurs būtu salasāms.",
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
							description: "Viens salasāms sērijas numurs katrā foto.",
							"photo-source": "camera_gallery",
							"min-uploaded-photos": 1,
							"max-uploaded-photos": photoBatchLimit,
							"max-file-size-kb": 10240,
						},
						{
							type: "TextCaption",
							text: "Sērijas numuru nolasīšana var aizņemt dažas sekundes.",
						},
						footer("Nolasīt sērijas numurus", {
							choice: "scan-photos",
							capture_id: `\${data.capture_id}`,
							photos: `\${form.photos}`,
						}),
					],
				},
			],
		},
	},
	{
		id: "TOOL_PHOTO_BATCHES",
		title: "Foto rezultāti",
		data: {
			batches: options({
				id: batchIdExample,
				title: "25.12.2026 10:00",
				description: "2 foto · Rezultāti",
			}),
			has_batches: boolField(true),
			message: textField("Izvēlieties foto kopu."),
		},
		layout: {
			type: "SingleColumnLayout",
			children: [
				{
					type: "Form",
					name: "batches",
					children: [
						{ type: "TextBody", text: `\${data.message}` },
						{
							type: "Dropdown",
							name: "batch_id",
							label: "Foto kopa",
							"data-source": `\${data.batches}`,
							visible: `\${data.has_batches}`,
						},
						footer(
							"Atvērt",
							{ choice: "open-photo-batch", batch_id: `\${form.batch_id}` },
							`\${data.has_batches}`,
						),
					],
				},
			],
		},
	},
	{
		id: "TOOL_PHOTO_PENDING",
		title: "Apstrādē",
		data: { batch_id: textField(batchIdExample) },
		layout: {
			type: "SingleColumnLayout",
			children: [
				{ type: "TextSubheading", text: "Vēl nolasām sērijas numurus." },
				{
					type: "TextBody",
					text: "Foto ir saņemti. Rezultātus vēlāk varat atvērt sadaļā Instrumenti → Foto rezultāti.",
				},
				footer("Pārbaudīt rezultātus", {
					choice: "refresh-photo-batch",
					batch_id: `\${data.batch_id}`,
				}),
			],
		},
	},
	{
		id: "TOOL_PHOTO_RESULTS",
		title: "Nolasītie sērijas numuri",
		data: {
			batch_id: textField(batchIdExample),
			message: textField(
				"Pārbaudiet numurus un meklējiet instrumentus sarakstā.",
			),
			...showPhotos,
			init_values: initValues("serial", "55411"),
		},
		layout: {
			type: "SingleColumnLayout",
			children: [
				{
					type: "Form",
					name: "readings",
					"init-values": `\${data.init_values}`,
					children: [
						{ type: "TextBody", text: `\${data.message}` },
						...photoSlots.map((i) => ({
							type: "TextInput",
							name: `serial_${i}`,
							label: `Foto ${i} sērijas nr.`,
							"input-type": "text",
							"max-chars": 80,
							required: false,
							visible: `\${data.show_${i}}`,
						})),
						footer("Pārskatīt atlasi", {
							choice: "check-photo-serials",
							batch_id: `\${data.batch_id}`,
							...photoFormPayload("serial"),
						}),
					],
				},
			],
		},
	},
	{
		id: "TOOL_PHOTO_SELECT",
		title: "Pārbaudīt atbilstības",
		data: {
			batch_id: textField(batchIdExample),
			message: textField("Foto 1 · 55411 · Atrasta viena atbilstība."),
			can_select: boolField(true),
			destinations: options(project),
			...showPhotos,
			...Object.fromEntries(
				photoSlots.map((i) => [
					`options_${i}`,
					options({ id: "skip", title: "Izlaist foto", description: "" }, tool),
				]),
			),
			init_values: initValues("tool", "tool:1", "skip"),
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
						...photoSlots.map((i) => ({
							type: "Dropdown",
							name: `tool_${i}`,
							label: `Foto ${i} instruments`,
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
						footer(
							"Pārskatīt",
							{
								choice: "preview-photo-transfer",
								batch_id: `\${data.batch_id}`,
								destination: `\${form.destination}`,
								...photoFormPayload("tool"),
							},
							`\${data.can_select}`,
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
