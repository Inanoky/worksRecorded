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
	thickness: "65",
	bags: "48",
	notes: "Darbs pabeigts.",
};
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
it("labels messages as tests and includes actual area and the selected work material", () => {
	const message = caption(sample, floor, "ThermoWhite", fields, 42.01);
	expect(TEST_GROUP).toBe("Limeni API test");
	for (const value of [
		"TESTS",
		"Testa darbinieks",
		"21.01.2026",
		"Projekts · 2. stāvs",
		"ThermoWhite · 42,01 m²",
		"Līme · 48 maisi",
		"Darbs pabeigts.",
	])
		expect(message).toContain(value);
	expect(message).not.toContain("Cements");
});
it("accepts local decimal input and rejects future reports", () => {
	expect(validateFields({ ...fields, thickness: "63,5", bags: "0,5" })).toBe(
		true,
	);
	expect(validateFields({ ...fields, date: "2999-12-01" })).toBe(false);
});
it.each(["Estrich", "ThermoWhite", "XPS"] as const)(
	"requires positive thickness and material amounts for %s",
	(work) => {
		expect(validateFields(fields, work)).toBe(true);
		for (const invalid of ["", " ", "0", "0,00", "-2", "a", "1,222"]) {
			expect(validateFields({ ...fields, thickness: invalid }, work)).toBe(
				false,
			);
			expect(validateFields({ ...fields, bags: invalid }, work)).toBe(false);
		}
	},
);
it("requires thickness alone for Smilts", () => {
	expect(validateFields({ ...fields, bags: "" }, "Smilts")).toBe(true);
	expect(validateFields({ ...fields, thickness: "" }, "Smilts")).toBe(false);
	expect(validateFields({ ...fields, thickness: "0" }, "Smilts")).toBe(false);
	expect(validateFields({ ...fields, bags: "bad" }, "Smilts")).toBe(false);
});
it.each(["Plēve / hidroizolācija", "PEPI Trafo"] as const)(
	"allows optional amounts for %s and validates supplied numbers",
	(work) => {
		const empty = { ...fields, bags: "", thickness: "" };
		expect(validateFields(empty, work)).toBe(true);
		expect(caption(sample, floor, work, empty, 56)).not.toContain("Materiāls");
		expect(validateFields({ ...empty, bags: "-1" }, work)).toBe(false);
		expect(validateFields({ ...empty, thickness: "abc" }, work)).toBe(false);
	},
);
it("labels XPS bags in the report", () => {
	expect(caption(sample, floor, "XPS", { ...fields, bags: "1" }, 56)).toContain(
		"Materiāls · 1 maiss",
	);
});
it("requires a nonblank description for Papilddarbi even if notes are supplied", () => {
	const extra = { ...fields, thickness: "", bags: "" };
	expect(validateFields(extra, "Papilddarbi")).toBe(false);
	for (const description of ["", "  \n\t", "x".repeat(301)]) {
		expect(validateFields({ ...extra, description }, "Papilddarbi")).toBe(
			false,
		);
	}
	const described = { ...extra, description: "  Aizpildītas plaisas  " };
	expect(validateFields(described, "Papilddarbi")).toBe(true);
	const message = caption(sample, floor, "Papilddarbi", described, 23);
	expect(message).toContain(
		"*Papilddarbi · 23 m²*\nDarba apraksts · Aizpildītas plaisas\n",
	);
	expect(message).toContain(fields.notes);
	expect(caption(sample, floor, "Smilts", described, 23)).not.toContain(
		"Aizpildītas plaisas",
	);
});
