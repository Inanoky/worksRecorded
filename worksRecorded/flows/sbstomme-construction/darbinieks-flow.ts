import { localItem, pageItem } from "./darbinieks-navigation";
import deviation from "./deviation-report.json";
import inspection from "./inspection-flow.json";
import {
	transferFlowRoutes,
	transferFlowScreens,
} from "./tool-inventory/transfer-flow";
import work from "./work-report.lv.json";

export const darbinieksFlowName = "SB Stomme Darbinieks";

function stringField(example: string) {
	return { type: "string", __example__: example };
}

type ScreenExample = { id: string; data: object };

function sample(screen: ScreenExample) {
	return {
		screen: screen.id,
		data: Object.fromEntries(
			Object.entries(screen.data).map(([name, field]) => [
				name,
				field.__example__,
			]),
		),
	};
}

function navigation(
	id: string,
	title: string,
	key: "choices" | "records",
	destinations: ScreenExample[],
	examples: (ReturnType<typeof localItem> | ReturnType<typeof pageItem>)[],
) {
	const payload = Object.fromEntries(
		destinations.flatMap((screen) =>
			Object.entries(screen.data).map(([name, { __example__, ...schema }]) => [
				name,
				schema,
			]),
		),
	);
	const string = { type: "string" };
	return {
		id,
		title: `\${data.title}`,
		data: {
			title: stringField(title),
			[key]: {
				type: "array",
				items: {
					type: "object",
					properties: {
						id: string,
						"main-content": {
							type: "object",
							properties: {
								title: string,
								description: string,
								metadata: string,
							},
						},
						"on-click-action": {
							type: "object",
							properties: {
								name: string,
								next: {
									type: "object",
									properties: { type: string, name: string },
								},
								payload: { type: "object", properties: payload },
							},
						},
					},
				},
				__example__: examples,
			},
		},
		layout: {
			type: "SingleColumnLayout",
			children: [
				{
					type: "NavigationList",
					name: "choice",
					"list-items": `\${data.${key}}`,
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
	text?: string;
	type: string;
	children?: Component[];
	"on-click-action"?: { name: string; payload?: Record<string, unknown> };
};

function bindBranch(component: Component): Component {
	if (component.text === `\${data.error_message}`)
		return { ...component, text: `\${data.feedback_text}` };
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

function branchFields(fields: object) {
	const { error_message, ...other } = fields as Record<string, unknown>;
	return {
		...other,
		...(error_message ? { feedback_text: error_message } : {}),
		branch_token: stringField("session"),
	};
}

function formScreens() {
	return [...work.screens, ...deviation.screens, ...inspection.screens].map(
		(screen) => ({
			...screen,
			...("refresh_on_back" in screen ? { refresh_on_back: false } : {}),
			data:
				"terminal" in screen && screen.terminal
					? screen.data
					: branchFields(screen.data),
			layout: {
				...screen.layout,
				children: screen.layout.children.map(bindBranch),
			},
		}),
	);
}

export function buildDarbinieksFlow() {
	const forms = formScreens();
	function project(id: string) {
		const screen = forms.find((form) => form.id === id);
		if (!screen) throw new Error(`Missing Darbinieks screen ${id}`);
		return screen;
	}
	const reportList = navigation(
		"MY_REPORTS",
		"Mani ieraksti",
		"records",
		[details],
		[
			localItem("view:17", { title: "Ieraksts #17" }, sample(details)),
			pageItem("before:17", "Vecāki ieraksti"),
		],
	);
	const workProject = project("PROJECT_SELECT");
	const deviationProject = project("DEVIATION_PROJECT");
	const inspectionProject = project("INSPECTION_PROJECT");
	const toolMenu = navigation(
		"TOOL_MENU",
		"Instrumenti",
		"choices",
		[],
		[
			pageItem("capture-photos", "Fotografēt instrumentus"),
			pageItem("photo-batches", "Foto rezultāti"),
			pageItem("new-transfer", "Meklēt instrumentus"),
			pageItem("transfer-history", "Mani pieprasījumi"),
		],
	);
	const menu = navigation(
		"DARBINIEKS",
		"Darbinieks",
		"choices",
		[
			workProject,
			reportList,
			details,
			deviationProject,
			inspectionProject,
			toolMenu,
		],
		[
			localItem("new", { title: "Iesniegt darbu" }, sample(workProject)),
			localItem("list", { title: "Mani ieraksti" }, sample(reportList)),
			localItem(
				"deviation",
				{ title: "Neatbilstības" },
				sample(deviationProject),
			),
			localItem(
				"inspection",
				{ title: "Pieņemšanas kontrole" },
				sample(inspectionProject),
			),
			localItem("tools", { title: "Instrumenti" }, sample(toolMenu)),
		],
	);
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
				"TOOL_MENU",
			],
			MY_REPORTS: ["REPORT_DETAILS"],
			REPORT_DETAILS: ["PROJECT_SELECT"],
			...work.routing_model,
			...deviation.routing_model,
			...inspection.routing_model,
			...transferFlowRoutes,
		},
		screens: [
			menu,
			reportList,
			details,
			...forms,
			toolMenu,
			...transferFlowScreens,
		],
	};
}
