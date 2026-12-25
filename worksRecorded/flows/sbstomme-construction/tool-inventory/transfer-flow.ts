const textField = (__example__: string) => ({ type: "string", __example__ });
const boolField = (__example__: boolean) => ({ type: "boolean", __example__ });

const project = { id: "project", title: "Testa objekts", description: "" };
const tool = {
	id: "tool:1",
	title: "Urbjmašīna",
	description: "1234 · Noliktava",
};
function options(example: typeof tool) {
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
		__example__: [example],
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
	TOOL_MENU: ["TOOL_SEARCH", "TOOL_REQUESTS"],
	TOOL_SEARCH: ["TOOL_SELECT"],
	TOOL_SELECT: ["TOOL_REVIEW"],
	TOOL_REVIEW: ["TOOL_SUBMITTED"],
	TOOL_REQUESTS: [],
	TOOL_SUBMITTED: [],
};

export const transferFlowScreens = [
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
