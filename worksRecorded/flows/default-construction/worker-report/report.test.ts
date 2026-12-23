import {
	camera,
	caption,
	type Floor,
	measure,
	planPoint,
	TEST_GROUP,
	validateFields,
	validateZone,
	viewPoint,
	type Work,
	type WorkEntry,
	workTypes,
	zoneFrame,
} from "./report";

const floor: Floor = {
	label: "2. stāvs",
	width: 720,
	height: 720,
	scale: 100,
	image: "",
};
const triangle = [
	{ x: 0, y: 0 },
	{ x: 1, y: 0 },
	{ x: 0, y: 1 },
];
const square = [
	{ x: 0, y: 0 },
	{ x: 1, y: 0 },
	{ x: 1, y: 1 },
	{ x: 0, y: 1 },
];
const fields = {
	date: "2026-01-21",
	notes: "Darbs pabeigts.",
};
function entry(
	work: Work,
	values: Partial<Omit<WorkEntry, "work">> = {},
): WorkEntry {
	return { work, thickness: "65", material: "48", ...values };
}
const report = (...works: WorkEntry[]) => ({ ...fields, works });
const sample = {
	site: "Projekts",
	worker: "Testa darbinieks",
};
it("measures normalized PDF points with the saved scale, including overlapping zones once", () => {
	expect(measure(floor, [triangle])).toBe(322.58);
	expect(measure(floor, [square, triangle])).toBe(645.16);
	expect(measure({ ...floor, scale: 50 }, [square])).toBe(161.29);
	expect(measure({ ...floor, scale: 0 }, [triangle])).toBeNull();
});
it("clips partial work to the planned area without changing the saved polygon", () => {
	const copy = JSON.stringify(triangle);
	expect(validateZone(floor, square, [triangle])).toMatchObject({
		area: 322.58,
		clipped: true,
	});
	expect(validateZone(floor, square)).toMatchObject({
		area: 645.16,
		clipped: false,
	});
	expect(JSON.stringify(triangle)).toBe(copy);
});
it("blocks an empty, invalid, crossed or out-of-task shape", () => {
	for (const shape of [
		[],
		[triangle[0]],
		[square[0], square[2], square[1], square[3]],
		[{ x: -1, y: 0 }, ...triangle],
	]) {
		expect(validateZone(floor, shape).area).toBeNull();
	}
	expect(
		validateZone(
			floor,
			[
				{ x: 1, y: 1 },
				{ x: 1, y: 0.7 },
				{ x: 0.7, y: 1 },
			],
			[triangle],
		).area,
	).toBeNull();
});
it("keeps pinch and pan in drawing coordinates", () => {
	const initial = zoneFrame(floor, [], 0.93),
		at = { x: 0.4, y: 0.4 },
		to = { x: 0.6, y: 0.48 };
	const view = camera(floor, initial, at, to, 2);
	const p = planPoint(floor, initial, at);
	expect(viewPoint(floor, view, p).x).toBeCloseTo(to.x);
	expect(viewPoint(floor, view, p).y).toBeCloseTo(to.y);
	expect(planPoint(floor, view, to).x).toBeCloseTo(p.x);
});
it("starts the caption with the project and keeps the plan, worker and work details", () => {
	const message = caption(sample, floor, report(entry("ThermoWhite")), 42.01);
	expect(TEST_GROUP).toBe("Limeni API test");
	expect(message.split("\n")).toEqual([
		"*Projekts*",
		"2. stāvs",
		"Testa darbinieks · 21.01.2026",
		"",
		"*ThermoWhite · 42,01 m²*",
		"Biezums 65 mm",
		"Līme · 48 maisi",
		"",
		"Darbs pabeigts.",
	]);
});
it("accepts local decimal input and rejects future reports", () => {
	expect(
		validateFields(
			report(entry("Estrich", { thickness: "63,5", material: "0,5" })),
		),
	).toBe(true);
	expect(
		validateFields({ ...report(entry("Estrich")), date: "2999-12-01" }),
	).toBe(false);
});
it.each(["Estrich", "ThermoWhite", "XPS"] as const)(
	"requires positive thickness and material amounts for %s",
	(work) => {
		expect(validateFields(report(entry(work)))).toBe(true);
		for (const invalid of ["", " ", "0", "0,00", "-2", "a", "1,222"]) {
			expect(validateFields(report(entry(work, { thickness: invalid })))).toBe(
				false,
			);
			expect(validateFields(report(entry(work, { material: invalid })))).toBe(
				false,
			);
		}
	},
);
it("requires thickness alone for Smilts", () => {
	expect(validateFields(report(entry("Smilts", { material: "" })))).toBe(true);
	expect(validateFields(report(entry("Smilts", { thickness: "" })))).toBe(
		false,
	);
	expect(validateFields(report(entry("Smilts", { thickness: "0" })))).toBe(
		false,
	);
	expect(validateFields(report(entry("Smilts", { material: "bad" })))).toBe(
		false,
	);
});
it.each(["Plēve / hidroizolācija", "PEPI Trafo"] as const)(
	"allows optional amounts for %s and validates supplied numbers",
	(work) => {
		const empty = entry(work, { material: "", thickness: "" });
		expect(validateFields(report(empty))).toBe(true);
		expect(caption(sample, floor, report(empty), 56)).not.toContain(
			"Materiāls",
		);
		expect(validateFields(report({ ...empty, material: "-1" }))).toBe(false);
		expect(validateFields(report({ ...empty, thickness: "abc" }))).toBe(false);
	},
);
it("labels XPS bags in the report", () => {
	expect(
		caption(sample, floor, report(entry("XPS", { material: "1" })), 56),
	).toContain("Materiāls · 1 maiss");
});
it("requires a nonblank description for Papilddarbi even if notes are supplied", () => {
	const extra = entry("Papilddarbi", { thickness: "", material: "" });
	expect(validateFields(report(extra))).toBe(false);
	for (const description of ["", "  \n\t", "x".repeat(301)]) {
		expect(validateFields(report({ ...extra, description }))).toBe(false);
	}
	const described = { ...extra, description: "  Aizpildītas plaisas  " };
	expect(validateFields(report(described))).toBe(true);
	const message = caption(sample, floor, report(described), 23);
	expect(message).toContain(
		"*Papilddarbi · 23 m²*\nDarba apraksts · Aizpildītas plaisas\n",
	);
	expect(message).toContain(fields.notes);
	expect(
		caption(sample, floor, report({ ...described, work: "Smilts" }), 23),
	).not.toContain("Aizpildītas plaisas");
});
it("uses the same measured area once per work and reports actual film separately from cement", () => {
	const form = report(
		entry("Estrich", { material: "38" }),
		entry("Plēve / hidroizolācija", { thickness: "", material: "135,5" }),
	);
	expect(validateFields(form)).toBe(true);
	expect(caption(sample, floor, form, 120).split("\n")).toEqual([
		"*Projekts*",
		"2. stāvs",
		"Testa darbinieks · 21.01.2026",
		"",
		"*Estrich · 120 m²*",
		"Biezums 65 mm",
		"Cements · 38 maisi",
		"",
		"*Plēve / hidroizolācija · 120 m²*",
		"Materiāls · 135,5 m²",
		"",
		"Darbs pabeigts.",
	]);
});
it("requires a positive film quantity with Estrich in either order", () => {
	const estrich = entry("Estrich");
	for (const material of ["", "0", "0,00", "-1", "abc"]) {
		const film = entry("Plēve / hidroizolācija", { material });
		expect(validateFields(report(film, estrich))).toBe(false);
		expect(validateFields(report(estrich, entry("XPS"), film))).toBe(false);
	}
	expect(
		validateFields(
			report(entry("Plēve / hidroizolācija", { material: "" }), entry("XPS")),
		),
	).toBe(true);
});
it("accepts each work once and validates every entry in the shared zone", () => {
	expect(validateFields(report())).toBe(false);
	expect(validateFields(report(entry("XPS"), entry("XPS")))).toBe(false);
	expect(validateFields(report(entry("XPS"), entry("Papilddarbi")))).toBe(
		false,
	);
	const all = report(
		...workTypes.map((work) => entry(work, { description: "Papildu darbs" })),
	);
	expect(validateFields(all)).toBe(true);
	const text = caption(sample, floor, all, 20.25);
	expect(text.match(/ · 20,25 m²\*/g)).toHaveLength(workTypes.length);
	expect(text.match(/Darba apraksts/g)).toHaveLength(1);
});
