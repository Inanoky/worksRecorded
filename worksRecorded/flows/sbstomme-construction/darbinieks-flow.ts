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
	name?: string;
	label?: string;
	required?: boolean | string;
	visible?: boolean | string;
	text?: string;
	type: string;
	children?: Component[];
	"data-source"?: string;
	"min-uploaded-photos"?: number | string;
	"on-click-action"?: { name: string; payload?: Record<string, unknown> };
};

const hasDefects = "`${form.inspection_outcome} == 'defects'`";
const outcomePayload: Record<string, string> = {
	INSPECTION_PROJECT: "pending",
	INSPECTION_FORM: "${form.inspection_outcome}",
	INSPECTION_REVIEW: "${screen.INSPECTION_FORM.form.inspection_outcome}",
};

function bindInspectionOutcome(
	component: Component,
	screen: string,
): Component[] {
	if (component.children) {
		return [
			{
				...component,
				children: component.children.flatMap((child) =>
					bindInspectionOutcome(child, screen),
				),
			},
		];
	}
	if (screen === "INSPECTION_FORM" && component.name === "problems") {
		return [
			{
				type: "RadioButtonsGroup",
				name: "inspection_outcome",
				label: "${data.problem_label}",
				"data-source": "${data.outcome_options}",
				required: true,
			},
			{
				...component,
				label: "${data.defect_label}",
				visible: hasDefects,
				required: hasDefects,
			},
		];
	}
	if (screen === "INSPECTION_FORM" && component.name === "photos") {
		return [
			{
				...component,
				visible: "`${form.inspection_outcome} == 'none'`",
			},
		];
	}
	const action = component["on-click-action"];
	if (component.type !== "Footer" || action?.name !== "data_exchange") {
		return [component];
	}
	const outcome = outcomePayload[screen];
	if (!outcome) return [component];
	return [
		{
			...component,
			"on-click-action": {
				...action,
				payload: { ...action.payload, inspection_outcome: outcome },
			},
		},
	];
}

function inspectionOutcomeFields() {
	return {
		defect_label: stringField("Defektu veids"),
		outcome_options: {
			type: "array",
			items: {
				type: "object",
				properties: {
					id: { type: "string" },
					title: { type: "string" },
				},
			},
			__example__: [
				{ id: "none", title: "Bez defektiem" },
				{ id: "defects", title: "Ir defekti" },
			],
		},
	};
}

function defectPhotoScreens<Data extends object>(
	form: { layout: { children: Component[] } },
	review: {
		title: string;
		data: Data;
		layout: { type: string; children: Component[] };
	},
) {
	const picker = form.layout.children
		.find(({ type }) => type === "Form")
		?.children?.find(({ type }) => type === "PhotoPicker");
	if (!picker) throw new Error("Missing inspection photo picker");
	const photoStep = {
		id: "INSPECTION_DEFECT_PHOTOS",
		title: "${data.title}",
		data: {
			title: stringField("Defekta foto"),
			message: stringField("Pievieno vismaz vienu defekta foto."),
			review_label: stringField("Pārbaudīt ievadi"),
			project_token: stringField("project-token"),
			branch_token: stringField("session"),
		},
		layout: {
			type: "SingleColumnLayout",
			children: [
				{
					type: "Form",
					name: "defect_photos",
					children: [
						{
							...picker,
							label: "${data.title}",
							description: "${data.message}",
							visible: true,
							"min-uploaded-photos": 1,
						},
						{
							type: "Footer",
							label: "${data.review_label}",
							"on-click-action": {
								name: "data_exchange",
								payload: {
									supplier: "${screen.INSPECTION_FORM.form.supplier}",
									inspection_date:
										"${screen.INSPECTION_FORM.form.inspection_date}",
									problems: "${screen.INSPECTION_FORM.form.problems}",
									description: "${screen.INSPECTION_FORM.form.description}",
									inspection_outcome:
										"${screen.INSPECTION_FORM.form.inspection_outcome}",
									photos: "${form.photos}",
									project_token: "${data.project_token}",
									branch_token: "${data.branch_token}",
								},
							},
						},
					],
				},
			],
		},
	};
	return [
		photoStep,
		{
			...review,
			id: "INSPECTION_DEFECT_REVIEW",
			layout: {
				...review.layout,
				children: review.layout.children.map((component) => {
					const action = component["on-click-action"];
					return component.type === "Footer" && action
						? {
								...component,
								"on-click-action": {
									...action,
									payload: {
										...action.payload,
										photos: "${screen.INSPECTION_DEFECT_PHOTOS.form.photos}",
									},
								},
							}
						: component;
				}),
			},
		},
	];
}

const requiredFields: Record<string, Record<string, boolean | string>> = {
	WORK_REPORT: { start_time: true, end_time: true },
	DEVIATION_FORM: {
		description: true,
		proposed_fix: true,
		cost_kind: true,
		amount: "`${form.cost_kind} == 'amount'`",
	},
	INSPECTION_FORM: { supplier: true, inspection_date: true, problems: true },
	TOOL_SELECT: {
		tools: "${data.has_tools}",
		destination: "${data.has_tools}",
	},
	TOOL_PHOTO_REVIEW: {
		correction_photo: "${data.correcting}",
		correction_serial: "${data.correcting}",
		destination:
			"`(${data.can_select} == true) && (${data.footer_choice} == 'review-photo-transfer')`",
	},
};

export function withDarbinieksRequiredFields<
	T extends { id: string; layout: { children: Component[] } },
>(screen: T): T {
	const fields = requiredFields[screen.id];
	if (!fields) return screen;
	function update(component: Component): Component {
		if (component.children) {
			return { ...component, children: component.children.map(update) };
		}
		const required = component.name ? fields[component.name] : undefined;
		return required === undefined || typeof component.required === "string"
			? component
			: { ...component, required };
	}
	return {
		...screen,
		layout: { ...screen.layout, children: screen.layout.children.map(update) },
	};
}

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
	const inspectionForm = inspection.screens.find(
		(screen) => screen.id === "INSPECTION_FORM",
	)?.data;
	return [...work.screens, ...deviation.screens, ...inspection.screens].map(
		(screen) => {
			const data =
				"terminal" in screen && screen.terminal
					? screen.data
					: branchFields(screen.data);
			return {
				...screen,
				...("refresh_on_back" in screen ? { refresh_on_back: false } : {}),
				data:
					screen.id === "INSPECTION_FORM" &&
					inspectionForm?.init_values &&
					inspectionForm.problem_options
						? {
								...data,
								...inspectionOutcomeFields(),
								problem_options: {
									...inspectionForm.problem_options,
									__example__:
										inspectionForm.problem_options.__example__.filter(
											({ id }) => id !== "none",
										),
								},
								init_values: {
									...inspectionForm.init_values,
									properties: {
										...inspectionForm.init_values.properties,
										inspection_outcome: { type: "string" },
									},
								},
							}
						: data,
				layout: {
					...screen.layout,
					children: screen.layout.children
						.map(bindBranch)
						.flatMap((component) =>
							bindInspectionOutcome(component, screen.id),
						),
				},
			};
		},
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
	const inspectionPhotos = defectPhotoScreens(
		project("INSPECTION_FORM"),
		project("INSPECTION_REVIEW"),
	);
	const toolMenu = navigation(
		"TOOL_MENU",
		"Instrumenti",
		"choices",
		[],
		[
			pageItem("capture-photos", "Fotografēt instrumentus"),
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
			INSPECTION_FORM: [
				...inspection.routing_model.INSPECTION_FORM,
				"INSPECTION_DEFECT_PHOTOS",
			],
			INSPECTION_DEFECT_PHOTOS: [
				"INSPECTION_DEFECT_REVIEW",
				"INSPECTION_UNAVAILABLE",
			],
			INSPECTION_DEFECT_REVIEW: inspection.routing_model.INSPECTION_REVIEW,
			...transferFlowRoutes,
		},
		screens: [
			menu,
			reportList,
			details,
			...forms,
			...inspectionPhotos,
			toolMenu,
			...transferFlowScreens,
		].map(withDarbinieksRequiredFields),
	};
}
