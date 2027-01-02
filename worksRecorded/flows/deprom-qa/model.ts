import { z } from "zod";

export type Check = {
	title: string;
	instruction: string;
	measure?: string;
	geometry?: boolean;
	example?: string;
};
const geometry = {
	measure: "Length",
	geometry: true,
	example:
		"Length ±15 mm, height and width ±10 mm, difference between diagonals ±16 mm.",
};
export const stages: { title: string; measure: string; checks: Check[] }[] = [
	{
		title: "Mould & face",
		measure: "Mould width (mm)",
		checks: [
			{
				title: "Mould clean, sealed and secure",
				instruction:
					"Check the mould surface, joints, supports and release agent before placing reinforcement.",
			},
			{
				title: "Dimensions and diagonals",
				instruction:
					"Compare the mould to the drawing. Record any differences from nominal. For diagonals use S1 minus S2.",
				...geometry,
			},
			{
				title: "Openings and recesses",
				instruction:
					"Check dimensions and positions from the drawing datum. Identify the affected opening or recess in the note.",
				measure: "Position or size",
				example:
					"Façade recess position ±8 mm. Window opening position and size ±10 mm.",
			},
			{
				title: "Brick pattern and orientation",
				instruction:
					"Compare the bond, orientation and brick position to the face layout.",
				measure: "Brick position",
				example: "Brick position ±3 mm.",
			},
		],
	},
	{
		title: "Pre-pour",
		measure: "Concrete cover (mm)",
		checks: [
			{
				title: "Reinforcement layout",
				instruction:
					"Compare bar sizes, spacing and critical positions to the reinforcement drawing.",
				measure: "Bar position",
				example: "Critical reinforcement position ±10 mm.",
			},
			{
				title: "Concrete cover and spacers",
				instruction:
					"Check cover and spacer spacing against the reinforcement detail. Identify which measurement changed.",
				measure: "Cover or spacing",
			},
			{
				title: "Cast-ins and threaded rods",
				instruction:
					"Verify each type and location against the insert schedule and record the affected item.",
				measure: "Insert position",
				example: "Threaded rods and cast-in positions ±10 mm.",
			},
			{
				title: "Lifting anchors and inserts",
				instruction:
					"Check type, location and orientation against the lifting detail.",
				measure: "Anchor position",
				example:
					"Lifting loop position ±15 mm. Check the specific anchor detail.",
			},
		],
	},
	{
		title: "Insulation & ties",
		measure: "Insulation (mm)",
		checks: [
			{
				title: "Insulation type and thickness",
				instruction:
					"Verify the specified insulation and compare the thickness to the section drawing.",
				measure: "Thickness",
				example: "Insulation thickness and position ±10 mm.",
			},
			{
				title: "Continuity around openings",
				instruction:
					"Inspect joints, reveals and corners for gaps. Record any gap width.",
				measure: "Gap width",
			},
			{
				title: "Tie count and spacing",
				instruction:
					"Verify the tie count and measure spacing against the tie layout.",
				measure: "Tie spacing",
			},
			{
				title: "Tie orientation and embedment",
				instruction:
					"Check orientation and embedment against the approved tie detail.",
				measure: "Embedment",
			},
		],
	},
	{
		title: "Windows & seals",
		measure: "Opening width (mm)",
		checks: [
			{
				title: "Window ID and position",
				instruction:
					"Compare the frame ID, opening size and installed position with the window schedule.",
				measure: "Size or position",
				example:
					"Opening position and size ±10 mm. This example does not specify frame tolerances.",
			},
			{
				title: "Fixings and packers",
				instruction:
					"Check fixing type, edge distances, spacing and packer locations.",
				measure: "Fixing position",
			},
			{
				title: "EPDM and corner seals",
				instruction:
					"Inspect seal continuity, overlaps and all four corners before covering.",
				measure: "Overlap",
			},
			{
				title: "Drainage and sill details",
				instruction:
					"Check drainage paths, clearances and sill level against the installation detail.",
				measure: "Sill or clearance",
			},
		],
	},
	{
		title: "Final panel",
		measure: "Panel height (mm)",
		checks: [
			{
				title: "Geometry and openings",
				instruction:
					"Check finished dimensions and openings. Record any differences from nominal. For diagonals use S1 minus S2.",
				...geometry,
			},
			{
				title: "Architectural face and edges",
				instruction:
					"Compare the finish, edges and alignment to the approved sample. Identify any surface deviation.",
				measure: "Surface offset",
				example: "Class B sample card, 3 m straightedge, undulation 5 mm.",
			},
			{
				title: "No damage or open repairs",
				instruction:
					"Inspect the panel for damage and confirm all repairs have been closed. Photograph any unresolved defect.",
			},
			{
				title: "Panel ID and lifting points",
				instruction:
					"Match the ID to the drawing and verify lifting points against the lifting detail.",
				measure: "Lifting position",
				example:
					"Lifting loop position ±15 mm. Check the specific anchor detail.",
			},
		],
	},
];
export const axes = ["mm", "height", "width", "diagonal"] as const;
export type Axis = (typeof axes)[number];
export const axisLabel = (check: Check, axis: Axis) =>
	({
		mm: check.measure ?? "Deviation",
		height: "Height",
		width: "Width",
		diagonal: "S1 − S2",
	})[axis];
export const axesFor = (check: Check): readonly Axis[] =>
	check.geometry ? axes : check.measure ? ["mm"] : [];
export function formatDeviations(
	check: Check,
	values: Partial<Record<Axis, number>>,
) {
	return axesFor(check)
		.flatMap((axis) => {
			const v = values[axis];
			return v === undefined
				? []
				: [axisLabel(check, axis) + " " + (v > 0 ? "+" : "") + v + " mm"];
		})
		.join(" · ");
}

export const answerSchema = z.enum(["pass", "fail"]);
const detailSchema = z.object({
	deviations: z.object({
		mm: z.number().optional(),
		height: z.number().optional(),
		width: z.number().optional(),
		diagonal: z.number().optional(),
	}),
	note: z.string(),
	photos: z.array(z.string().url()),
});
export const reportSchema = z.object({
	id: z.string(),
	panel: z.string(),
	stage: z.number().int().min(0).max(4),
	revision: z.string(),
	answers: z.array(answerSchema).length(4),
	mm: z.number().positive().optional(),
	points: z.array(detailSchema).length(4).optional(),
	note: z.string(),
	photos: z.array(z.string().url()),
	inspector: z.string(),
	userId: z.string(),
	at: z.string(),
	sample: z.boolean().optional(),
});
export type Report = z.infer<typeof reportSchema>;
export const panelSchema = z.object({
	id: z.string(),
	drawing: z.string(),
	revision: z.string(),
	windows: z.boolean(),
});
export type Panel = z.infer<typeof panelSchema>;
export type Board = { name: string; panels: Panel[]; reports: Report[] };
export function failed(report: Pick<Report, "answers">) {
	return report.answers.includes("fail");
}
export function progress(panel: Panel, reports: Report[]) {
	const history = reports.filter(
		(r) => r.panel === panel.id && r.revision === panel.revision,
	);
	const steps = stages.map((stage, index) => {
		const latest = history.filter((r) => r.stage === index).at(-1);
		const state =
			index === 3 && !panel.windows
				? "skip"
				: !latest
					? "pending"
					: failed(latest)
						? "hold"
						: "pass";
		return { ...stage, index, state, latest } as const;
	});
	const next =
		steps.find((s) => s.state === "hold") ??
		steps.find((s) => s.state === "pending");
	const status = !next
		? "Passed"
		: next.state === "hold"
			? "Hold"
			: history.length
				? "In progress"
				: "Awaiting";
	return {
		history,
		steps,
		next,
		status,
		completed: steps.filter((s) => s.state === "pass").length,
		total: steps.filter((s) => s.state !== "skip").length,
	};
}
export function sampleBoard(name: string): Board {
	const panels = [31, 32, 33, 34, 35].map((n) => ({
		id: "L08-P0" + n,
		drawing: "ABB-DPR-P0" + n,
		revision: "C03",
		windows: n !== 35,
	}));
	const reports: Report[] = [];
	for (const [i, count] of [5, 2, 2, 0, 0].entries()) {
		for (let stage = 0; stage < count; stage++) {
			const hold = i === 2 && stage === 1;
			reports.push({
				id: "sample-" + i + "-" + stage,
				panel: panels[i].id,
				revision: panels[i].revision,
				stage,
				answers: ["pass", "pass", hold ? "fail" : "pass", "pass"],
				mm: [3150, 35, 180, 1200, 3200][stage],
				note: hold
					? "Threaded rod out of position. Check again after correction."
					: "",
				photos: [],
				inspector: "Demo",
				userId: "sample",
				at: "",
				sample: true,
			});
		}
	}
	return { name, panels, reports };
}
