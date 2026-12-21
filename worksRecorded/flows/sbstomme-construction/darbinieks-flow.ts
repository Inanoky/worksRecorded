import deviation from "./deviation-report.json";
import inspection from "./inspection-flow.json";
import work from "./work-report.lv.json";

export const darbinieksFlowName = "SB Stomme Darbinieks";

function stringField(example: string) {
	return { type: "string", __example__: example };
}

function navigation(
	id: string,
	title: string,
	examples: { id: string; title: string }[],
) {
	return {
		id,
		title: `\${data.title}`,
		data: {
			title: stringField(title),
			items: {
				type: "array",
				items: {
					type: "object",
					properties: {
						id: { type: "string" },
						"main-content": {
							type: "object",
							properties: {
								title: { type: "string" },
								description: { type: "string" },
								metadata: { type: "string" },
							},
						},
					},
				},
				__example__: examples.map(({ id, title }) => ({
					id,
					"main-content": { title },
				})),
			},
		},
		layout: {
			type: "SingleColumnLayout",
			children: [
				{
					type: "NavigationList",
					name: "choice",
					"list-items": `\${data.items}`,
					"on-click-action": {
						name: "data_exchange",
						payload: { choice: `\${form.choice}` },
					},
				},
			],
		},
	};
}

const details = {
	id: "REPORT_DETAILS",
	title: `\${data.title}`,
	data: {
		title: stringField("Ieraksts #17"),
		summary: stringField("17.12.2026 · Gaida apstiprinājumu"),
		work: stringField("Sienu montāža"),
		notes: stringField(""),
		button: stringField("Labot"),
		choice: stringField("edit:17"),
		revision: stringField("example"),
	},
	layout: {
		type: "SingleColumnLayout",
		children: [
			{ type: "TextSubheading", text: `\${data.summary}` },
			{ type: "TextBody", text: `\${data.work}` },
			{ type: "TextBody", text: `\${data.notes}` },
			{
				type: "Footer",
				label: `\${data.button}`,
				"on-click-action": {
					name: "data_exchange",
					payload: { choice: `\${data.choice}`, revision: `\${data.revision}` },
				},
			},
		],
	},
};

type Component = {
	type: string;
	children?: Component[];
	"on-click-action"?: { name: string; payload?: Record<string, unknown> };
};

function bindBranch(component: Component): Component {
	if (component.children)
		return { ...component, children: component.children.map(bindBranch) };
	const action = component["on-click-action"];
	if (
		!action ||
		(action.name !== "data_exchange" && action.name !== "complete")
	)
		return component;
	const payload =
		action.name === "complete"
			? {}
			: { ...action.payload, branch_token: `\${data.branch_token}` };
	return { ...component, "on-click-action": { ...action, payload } };
}

function formScreens() {
	return [...work.screens, ...deviation.screens, ...inspection.screens].map(
		(screen) => ({
			...screen,
			...("refresh_on_back" in screen ? { refresh_on_back: false } : {}),
			data:
				"terminal" in screen && screen.terminal
					? screen.data
					: { ...screen.data, branch_token: stringField("session") },
			layout: {
				...screen.layout,
				children: screen.layout.children.map(bindBranch),
			},
		}),
	);
}

export function buildDarbinieksFlow() {
	return {
		version: work.version,
		data_api_version: work.data_api_version,
		routing_model: {
			DARBINIEKS: [
				"PROJECT_SELECT",
				"MY_REPORTS",
				"REPORT_DETAILS",
				"DEVIATION_PROJECT",
				"INSPECTION_PROJECT",
			],
			MY_REPORTS: ["REPORT_DETAILS"],
			REPORT_DETAILS: ["PROJECT_SELECT"],
			...work.routing_model,
			...deviation.routing_model,
			...inspection.routing_model,
		},
		screens: [
			navigation("DARBINIEKS", "Darbinieks", [
				{ id: "new", title: "Iesniegt darbu" },
				{ id: "list", title: "Mani ieraksti" },
				{ id: "deviation", title: "Neatbilstības" },
				{ id: "inspection", title: "Pieņemšanas kontrole" },
			]),
			navigation("MY_REPORTS", "Mani ieraksti", [
				{ id: "view:17", title: "Ieraksts #17" },
				{ id: "before:17", title: "Vecāki ieraksti" },
			]),
			details,
			...formScreens(),
		],
	};
}
