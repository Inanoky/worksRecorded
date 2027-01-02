import { z } from "zod";

export const stages = [
	{
		title: "Mould & face",
		description: "Check the mould before placing reinforcement.",
		checks: [
			"Mould clean, sealed and secure",
			"Dimensions and diagonals",
			"Openings and recesses",
			"Brick pattern and orientation",
		],
		measure: "Mould width (mm)",
		photo: "Show the full mould, openings and brick layout.",
	},
	{
		title: "Pre-pour",
		description:
			"Inspect both reinforcement and embedded components before casting.",
		checks: [
			"Reinforcement layout",
			"Concrete cover and spacers",
			"Cast-ins and threaded rods",
			"Lifting anchors and inserts",
		],
		measure: "Concrete cover (mm)",
		photo: "Show reinforcement, spacers, cast-ins and lifting anchors.",
	},
	{
		title: "Insulation & ties",
		description: "Inspect concealed work before closing the layer.",
		checks: [
			"Insulation type and thickness",
			"Continuity around openings",
			"Tie count and spacing",
			"Tie orientation and embedment",
		],
		measure: "Insulation (mm)",
		photo: "Show insulation joints, ties and critical interfaces.",
	},
	{
		title: "Windows & seals",
		description:
			"Check factory-installed windows before the interfaces are covered.",
		checks: [
			"Window ID and position",
			"Fixings and packers",
			"EPDM and corner seals",
			"Drainage and sill details",
		],
		measure: "Opening width (mm)",
		photo: "Show fixings, seals, corners and drainage.",
	},
	{
		title: "Final panel",
		description: "Check the marked panel after demoulding and finishing.",
		checks: [
			"Geometry and openings",
			"Architectural face and edges",
			"No damage or open repairs",
			"Panel ID and lifting points",
		],
		measure: "Panel height (mm)",
		photo: "Show the full face, identification and critical details.",
	},
];

export const answerSchema = z.enum(["pass", "fail"]);
export const reportSchema = z.object({
	id: z.string(),
	panel: z.string(),
	stage: z.number().int().min(0).max(4),
	revision: z.string(),
	answers: z.array(answerSchema).length(4),
	mm: z.number().positive(),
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
	const next = steps.find((s) => s.state === "pending" || s.state === "hold");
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
export function validateCheck(
	panel: Panel,
	reports: Report[],
	data: Record<string, unknown>,
) {
	const { next, history } = progress(panel, reports);
	if (
		!next ||
		data.version !== String(history.length) ||
		data.revision !== panel.revision ||
		data.stage !== String(next.index)
	)
		return null;
	const parsed = z
		.object({
			answers: z.array(answerSchema).length(4),
			mm: z
				.string()
				.regex(/^\d{1,5}([.,]\d{1,2})?$/)
				.transform((v) => Number(v.replace(",", ".")))
				.pipe(z.number().positive()),
			note: z.string().trim().max(600),
		})
		.safeParse({
			answers: next.checks.map((_, i) => data["q" + i]),
			mm: data.mm,
			note: data.note ?? "",
		});
	if (!parsed.success || (failed(parsed.data) && !parsed.data.note))
		return null;
	return {
		...parsed.data,
		stage: next.index,
		revision: panel.revision,
		panel: panel.id,
	};
}
